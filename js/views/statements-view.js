// Relevés › Relevé du mois et tableau d'évolution sur l'année.

import { HOUSEHOLD_VIEW } from "../config.js";
import { accountOwner, listOwners } from "../core/household.js";
import { buildModel } from "../core/model.js";
import { appState, commitChange } from "../core/store.js";
import {
  currentMonth, formatDate, monthLabel, monthShortName, monthsOfYear, previousMonth, todayIso, yearsFrom,
} from "../utils/dates.js";
import { byId, isEditingInside, setSelectOptions } from "../utils/dom.js";
import { escapeHtml, formatEuros, formatPercent, formatSignedEuros, pluralize, toNumber, trendClass } from "../utils/format.js";
import { getActiveScreen } from "../ui/navigation.js";
import { showToast } from "../ui/toast.js";

export function initStatements() {
  byId("statement-month").addEventListener("change", renderStatementForm);
  byId("statement-rows").addEventListener("input", renderStatementTotal);
  byId("statement-form").addEventListener("submit", saveStatement);
  byId("statement-delete-button").addEventListener("click", deleteStatement);
  byId("evolution-year").addEventListener("change", () => renderEvolution(buildModel()));
}

/** Ouvre le relevé d'un mois (utilisé depuis la Synthèse). */
export function openStatementForMonth(month) {
  byId("statement-month").value = month;
  renderStatementForm();
  byId("statement-form").scrollIntoView({ behavior: "smooth" });
}

/** À l'ouverture d'un coffre : relevé du mois en cours. */
export function resetStatementMonth() {
  byId("statement-month").value = currentMonth();
}

export function renderStatements(model) {
  // On ne redessine pas le formulaire pendant une saisie.
  if (getActiveScreen() === "statements" && !isEditingInside(byId("statement-form"))) {
    renderStatementForm();
  }
  renderEvolution(model);
}

/* ---------- Relevé du mois ---------- */

function selectedMonth() {
  return byId("statement-month").value || currentMonth();
}

/** Montants proposés : ceux du relevé s'il existe, sinon les valeurs actuelles. */
function renderStatementForm() {
  const { data, portfolio } = buildModel();
  const month = selectedMonth();
  const statement = data.statements[month];

  byId("statement-date").value = statement?.date || (month === currentMonth() ? todayIso() : `${month}-28`);
  byId("statement-delete-button").hidden = !statement;
  byId("statement-save-button").textContent = statement
    ? `Mettre à jour le relevé de ${monthLabel(month)}`
    : `Enregistrer le relevé de ${monthLabel(month)}`;

  const groups = listOwners(data)
    .map((owner) => statementGroup(owner, data, portfolio, statement))
    .filter(Boolean);

  byId("statement-rows").innerHTML = groups.join("")
    || '<p class="list-empty">Ajoute d\'abord tes comptes d\'épargne et tes crédits plus bas, ou des comptes-titres dans la Bourse.</p>';
  renderStatementTotal();
}

function statementGroup(owner, data, portfolio, statement) {
  const accounts = data.accounts.filter((account) =>
    accountOwner(data, account.name) === owner
    && (portfolio.accountValues[account.name] != null || statement?.portfolios?.[account.name] != null));
  const assets = data.assets.filter((asset) => asset.owner === owner);
  const debts = data.debts.filter((debt) => debt.owner === owner);
  if (!accounts.length && !assets.length && !debts.length) return "";

  let html = `<p class="statement-group">${escapeHtml(owner)}</p>`;

  if (accounts.length) {
    html += '<p class="statement-subgroup">Comptes-titres (calculés)</p>';
    html += accounts.map((account) => {
      const value = statement?.portfolios?.[account.name] ?? portfolio.accountValues[account.name] ?? 0;
      const withCash = portfolio.accounts[account.name]?.isCashTracked ? " + espèces" : "";
      return `<div class="statement-row">
        <span>${escapeHtml(account.name)}<small>${escapeHtml(account.type)} · positions${withCash}</small></span>
        <span class="statement-row__computed">${escapeHtml(formatEuros(value))}</span>
      </div>`;
    }).join("");
  }

  const categories = [...new Set(assets.map((asset) => asset.category || "Autre"))];
  for (const category of categories) {
    html += `<p class="statement-subgroup">${escapeHtml(category)}</p>`;
    html += assets.filter((asset) => (asset.category || "Autre") === category)
      .map((asset) => statementInputRow(asset, toNumber(asset.value), statement, false)).join("");
  }

  if (debts.length) {
    html += '<p class="statement-subgroup">Passifs (restant dû)</p>';
    html += debts.map((debt) => statementInputRow(debt, toNumber(debt.balance), statement, true)).join("");
  }
  return html;
}

function statementInputRow(item, currentValue, statement, isLiability) {
  const value = statement?.balances?.[item.id] ?? currentValue;
  const details = [item.institution, item.note].filter(Boolean).join(" · ");
  return `<label class="statement-row${isLiability ? " statement-row--liability" : ""}">
    <span>${escapeHtml(item.name)}<small>${escapeHtml(details)}</small></span>
    <input type="number" step="any" inputmode="decimal" data-item-id="${escapeHtml(item.id)}"
      value="${Number(toNumber(value).toFixed(2))}" aria-label="${escapeHtml(item.name)}">
  </label>`;
}

/** Total du foyer d'après les montants saisis. */
function renderStatementTotal() {
  const { data, portfolio } = buildModel();
  const statement = data.statements[selectedMonth()];
  let total = 0;

  for (const input of byId("statement-rows").querySelectorAll("[data-item-id]")) {
    const id = input.dataset.itemId;
    if (data.assets.some((asset) => asset.id === id)) total += toNumber(input.value);
    if (data.debts.some((debt) => debt.id === id)) total -= toNumber(input.value);
  }
  const portfolios = statement?.portfolios || portfolio.accountValues;
  for (const value of Object.values(portfolios)) total += toNumber(value);

  byId("statement-total").textContent = `Patrimoine net du foyer : ${formatEuros(total)}`;
}

function saveStatement(event) {
  event.preventDefault();
  const { data } = appState;
  const { portfolio } = buildModel();
  const month = byId("statement-month").value;
  if (!month) {
    showToast("Choisis un mois");
    return;
  }

  const previous = data.statements[month];
  const statement = { date: byId("statement-date").value || todayIso(), balances: {}, portfolios: {} };

  for (const input of byId("statement-rows").querySelectorAll("[data-item-id]")) {
    if (input.value.trim() !== "") statement.balances[input.dataset.itemId] = toNumber(input.value);
  }

  // Comptes-titres : valeur actuelle pour le mois en cours ; pour un mois passé déjà relevé, on garde l'ancienne valeur.
  const keepPreviousValues = previous?.portfolios && month < currentMonth();
  for (const [accountName, value] of Object.entries(portfolio.accountValues)) {
    const kept = keepPreviousValues ? previous.portfolios[accountName] : undefined;
    statement.portfolios[accountName] = Math.round((kept ?? value) * 100) / 100;
  }
  if (keepPreviousValues) {
    for (const [accountName, value] of Object.entries(previous.portfolios)) {
      statement.portfolios[accountName] ??= value;
    }
  }

  data.statements[month] = statement;
  if (isLatestStatement(month)) updateCurrentValues(statement);

  byId("evolution-year").value = month.slice(0, 4);
  commitChange();
  renderStatementForm();
  showToast(`Relevé de ${monthLabel(month)} enregistré`);
}

function isLatestStatement(month) {
  return Object.keys(appState.data.statements).sort().at(-1) === month;
}

/** Le dernier relevé devient la valeur actuelle des comptes et des crédits. */
function updateCurrentValues(statement) {
  const { data } = appState;
  for (const [id, amount] of Object.entries(statement.balances)) {
    const asset = data.assets.find((item) => item.id === id);
    if (asset) Object.assign(asset, { value: amount, updatedOn: statement.date });
    const debt = data.debts.find((item) => item.id === id);
    if (debt) Object.assign(debt, { balance: amount, updatedOn: statement.date });
  }
}

function deleteStatement() {
  const month = byId("statement-month").value;
  const statements = appState.data.statements;
  const removed = statements[month];
  if (!removed) return;

  delete statements[month];
  commitChange();
  renderStatementForm();
  showToast(`Relevé de ${monthLabel(month)} supprimé`, {
    onUndo: () => {
      statements[month] = removed;
      commitChange();
      renderStatementForm();
    },
  });
}

/* ---------- Tableau d'évolution ---------- */

function renderEvolution({ data, viewer, shareOfOwner, netWorthOfStatement }) {
  const yearSelect = byId("evolution-year");
  setSelectOptions(yearSelect, yearsFrom(Object.keys(data.statements)));
  const year = yearSelect.value;
  const months = monthsOfYear(year);
  const statements = months.map((month) => data.statements[month]);
  const hasStatement = statements.map(Boolean);
  const statementCount = hasStatement.filter(Boolean).length;

  byId("evolution-summary").textContent = statementCount ? `${pluralize(statementCount, "relevé")} en ${year}` : "";
  if (!statementCount) {
    byId("evolution-table").innerHTML = `<tbody><tr><td class="list-empty">Aucun relevé en ${escapeHtml(year)}. Fais ton premier relevé ci-dessus.</td></tr></tbody>`;
    return;
  }

  const totals = { assets: months.map(() => 0), liabilities: months.map(() => 0) };
  const rows = [];

  for (const owner of listOwners(data)) {
    const share = shareOfOwner(owner);
    if (!share) continue;
    const ownerRows = evolutionRowsForOwner(owner, share, data, statements, totals);
    if (ownerRows.length) {
      rows.push(`<tr class="row--group"><td colspan="${months.length + 2}">${escapeHtml(owner)}${share < 1 ? " (pour moitié)" : ""}</td></tr>`);
      rows.push(...ownerRows);
    }
  }

  const keepRelevant = (values) => values.map((value, index) => (hasStatement[index] ? value : null));
  const netWorth = months.map((_, index) => (hasStatement[index] ? totals.assets[index] - totals.liabilities[index] : null));
  const monthlyChange = months.map((month, index) => {
    const previousStatement = data.statements[previousMonth(month)];
    return hasStatement[index] && previousStatement ? netWorth[index] - netWorthOfStatement(previousStatement) : null;
  });
  const monthlyChangePercent = months.map((month, index) => {
    const previousStatement = data.statements[previousMonth(month)];
    const previousNetWorth = previousStatement ? netWorthOfStatement(previousStatement) : null;
    return monthlyChange[index] != null && previousNetWorth ? (monthlyChange[index] / Math.abs(previousNetWorth)) * 100 : null;
  });

  const header = `<thead><tr><th>Mois</th>${months.map((month, index) => {
    const date = statements[index]?.date;
    return `<th>${monthShortName(index)}${date ? `<br><small>${formatDate(date).slice(0, 5)}</small>` : ""}</th>`;
  }).join("")}<th class="column--average">Moyenne</th></tr></thead>`;

  const changeCells = (values, format) => values
    .map((value) => `<td class="${value == null ? "" : trendClass(value)}">${value == null ? "" : format(value)}</td>`).join("");
  const averageChange = average(monthlyChange);

  byId("evolution-table").innerHTML = `${header}<tbody>
    ${rows.join("")}
    ${evolutionRow("Total actifs", "", keepRelevant(totals.assets), hasStatement, "row--total")}
    ${evolutionRow("Total passifs", "", keepRelevant(totals.liabilities), hasStatement, "row--liability")}
    ${evolutionRow("Patrimoine net", viewer === HOUSEHOLD_VIEW ? "foyer" : viewer, netWorth, hasStatement, "row--net-worth")}
    <tr class="row--secondary"><td>Variation sur un mois</td>${changeCells(monthlyChange, formatSignedEuros)}<td class="column--average">${averageChange == null ? "–" : formatSignedEuros(averageChange)}</td></tr>
    <tr class="row--secondary"><td>Progression</td>${changeCells(monthlyChangePercent, formatPercent)}<td class="column--average"></td></tr>
  </tbody>`;
}

function evolutionRowsForOwner(owner, share, data, statements, totals) {
  const rows = [];
  const valuesFor = (readValue) => statements.map((statement) => {
    const value = statement ? readValue(statement) : null;
    return value == null ? null : toNumber(value) * share;
  });
  const addToTotals = (values, totalList) => values.forEach((value, index) => { if (value != null) totalList[index] += value; });
  const hasValue = (values) => values.some((value) => value != null);
  const hasStatement = statements.map(Boolean);

  for (const account of data.accounts.filter((item) => accountOwner(data, item.name) === owner)) {
    const values = valuesFor((statement) => statement.portfolios?.[account.name]);
    if (!hasValue(values)) continue;
    addToTotals(values, totals.assets);
    rows.push(evolutionRow(account.name, account.type, values, hasStatement));
  }
  for (const asset of data.assets.filter((item) => item.owner === owner)) {
    const values = valuesFor((statement) => statement.balances?.[asset.id]);
    if (!hasValue(values)) continue;
    addToTotals(values, totals.assets);
    rows.push(evolutionRow(asset.name, [asset.institution, asset.category].filter(Boolean).join(" · "), values, hasStatement));
  }
  for (const debt of data.debts.filter((item) => item.owner === owner)) {
    const values = valuesFor((statement) => statement.balances?.[debt.id]);
    if (!hasValue(values)) continue;
    addToTotals(values, totals.liabilities);
    rows.push(evolutionRow(debt.name, [debt.institution, "passif"].filter(Boolean).join(" · "), values, hasStatement, "row--liability"));
  }
  return rows;
}

function evolutionRow(label, detail, values, hasStatement, rowClass = "") {
  const cells = values.map((value, index) => `<td>${hasStatement[index] ? formatAmountOrDash(value) : ""}</td>`).join("");
  const averageValue = average(values.filter((_, index) => hasStatement[index]));
  return `<tr class="${rowClass}">
    <td>${escapeHtml(label)}${detail ? `<small>${escapeHtml(detail)}</small>` : ""}</td>
    ${cells}
    <td class="column--average">${formatAmountOrDash(averageValue)}</td>
  </tr>`;
}

function formatAmountOrDash(value) {
  return value == null ? "–" : formatEuros(value);
}

function average(values) {
  const known = values.filter((value) => value != null);
  return known.length ? known.reduce((sum, value) => sum + value, 0) / known.length : null;
}
