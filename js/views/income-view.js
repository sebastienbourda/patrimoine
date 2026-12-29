// Revenus : net imposable et net versé, par mois et par personne.

import { appState, commitChange } from "../core/store.js";
import { currentMonth, monthLabel, monthShortName, monthsOfYear } from "../utils/dates.js";
import { byId, fieldText, isEditingInside } from "../utils/dom.js";
import { createId } from "../utils/ids.js";
import { escapeHtml, formatEuros, formatSignedEuros, pluralize, toNumber, trendClass } from "../utils/format.js";
import { showToast } from "../ui/toast.js";
import { YearStepper } from "../ui/year-stepper.js";

const form = () => byId("income-form");
const formField = (name) => form().elements.namedItem(name);

let yearStepper;

export function initIncome() {
  formField("month").addEventListener("change", showEntryOfSelectedMonth);
  formField("person").addEventListener("change", showEntryOfSelectedMonth);
  form().addEventListener("submit", saveEntry);
  byId("income-delete-button").addEventListener("click", deleteEntry);
  yearStepper = new YearStepper("income-year", { onChange: showYear });

  byId("income-table").addEventListener("click", (event) => {
    const cell = event.target.closest("[data-month]");
    if (!cell) return;
    formField("month").value = cell.dataset.month;
    formField("person").value = cell.dataset.person;
    showEntryOfSelectedMonth();
    form().scrollIntoView({ block: "center", behavior: "smooth" });
  });
}

/** À l'ouverture d'un coffre : année en cours. */
export function resetIncomeYear() {
  yearStepper.setYear(currentMonth().slice(0, 4));
  formField("month").value = currentMonth();
}

/** Changer d'année : le formulaire passe au même mois de cette année, pour saisir directement. */
function showYear(year) {
  const month = formField("month").value || currentMonth();
  if (!month.startsWith(year)) {
    formField("month").value = `${year}-${month.slice(5, 7)}`;
    showEntryOfSelectedMonth();
  }
  renderIncomeTable(appState.data);
}

export function renderIncome({ data }) {
  if (!formField("month").value) formField("month").value = currentMonth();
  if (!isEditingInside(form())) updateFormButtons();
  renderIncomeTable(data);
}

function selectedEntry() {
  return appState.data.income.find((entry) =>
    entry.month === formField("month").value && entry.person === formField("person").value);
}

/** Si le mois est déjà saisi pour cette personne, on affiche ses montants pour les modifier. */
function showEntryOfSelectedMonth() {
  const entry = selectedEntry();
  formField("taxable").value = entry?.taxable ?? "";
  formField("net").value = entry?.net ?? "";
  formField("note").value = entry?.note ?? "";
  updateFormButtons();
}

function updateFormButtons() {
  const entry = selectedEntry();
  byId("income-delete-button").hidden = !entry;
  byId("income-save-button").textContent = entry ? "Mettre à jour" : "Enregistrer";
}

function saveEntry(event) {
  event.preventDefault();
  const existing = selectedEntry();
  const netValue = formField("net").value.trim();
  const entry = {
    id: existing?.id ?? createId(),
    month: formField("month").value,
    person: formField("person").value,
    taxable: toNumber(formField("taxable").value),
    net: netValue === "" ? null : toNumber(netValue),
    note: fieldText(form(), "note"),
  };

  if (existing) Object.assign(existing, entry);
  else appState.data.income.push(entry);

  yearStepper.setYear(entry.month.slice(0, 4));
  commitChange();
  updateFormButtons();
  showToast(`Revenus de ${monthLabel(entry.month)} (${entry.person}) enregistrés`);
}

function deleteEntry() {
  const entry = selectedEntry();
  if (!entry) return;
  const entries = appState.data.income;
  const index = entries.indexOf(entry);
  entries.splice(index, 1);
  commitChange();
  showEntryOfSelectedMonth();
  showToast("Mois supprimé", {
    onUndo: () => {
      entries.splice(index, 0, entry);
      commitChange();
      showEntryOfSelectedMonth();
    },
  });
}

/* ---------- Tableau de l'année ---------- */

function renderIncomeTable(data) {
  const year = yearStepper.year;
  const people = data.people;
  const entryFor = (month, person) => data.income.find((entry) => entry.month === month && entry.person === person);

  const rows = monthsOfYear(year).map((month) => {
    const entries = people.map((person) => entryFor(month, person));
    const householdTotal = entries.some(Boolean)
      ? entries.reduce((sum, entry) => sum + (entry ? toNumber(entry.taxable) : 0), 0)
      : null;
    return { month, entries, householdTotal };
  });

  const personTotals = people.map((_, index) => rows.reduce((sum, row) => sum + (row.entries[index] ? toNumber(row.entries[index].taxable) : 0), 0));
  const personMonthCounts = people.map((_, index) => rows.filter((row) => row.entries[index]).length);
  const householdTotal = rows.reduce((sum, row) => sum + (row.householdTotal ?? 0), 0);
  const householdMonthCount = rows.filter((row) => row.householdTotal != null).length;
  const averageOf = (total, count) => (count ? formatEuros(total / count) : "–");

  const entryCount = data.income.filter((entry) => entry.month.startsWith(year)).length;
  byId("income-summary").textContent = entryCount ? `${pluralize(entryCount, "saisie")} en ${year}` : "";

  byId("income-stats").innerHTML = `
    <div class="stat"><span class="label">Net imposable du foyer en ${year}</span><strong>${formatEuros(householdTotal)}</strong><span class="label">${pluralize(householdMonthCount, "mois", "mois")} saisis</span></div>
    <div class="stat"><span class="label">Moyenne mensuelle du foyer</span><strong>${averageOf(householdTotal, householdMonthCount)}</strong></div>
    ${people.map((person, index) => `<div class="stat">
      <span class="label">${escapeHtml(person)} · moyenne</span>
      <strong>${averageOf(personTotals[index], personMonthCounts[index])}</strong>
      <span class="label">${formatEuros(personTotals[index])} sur ${pluralize(personMonthCounts[index], "mois", "mois")}</span>
    </div>`).join("")}`;

  let previousTotal = null;
  const bodyRows = rows.map((row, monthIndex) => {
    const difference = row.householdTotal != null && previousTotal != null ? row.householdTotal - previousTotal : null;
    if (row.householdTotal != null) previousTotal = row.householdTotal;
    const personCells = people.map((person, index) => incomeCell(row.month, person, row.entries[index])).join("");
    return `<tr>
      <td>${monthShortName(monthIndex)}</td>
      ${personCells}
      <td>${row.householdTotal != null ? formatEuros(row.householdTotal) : ""}</td>
      <td class="${difference == null ? "" : trendClass(difference)}">${difference == null ? "" : formatSignedEuros(difference)}</td>
    </tr>`;
  }).join("");

  byId("income-table").innerHTML = `
    <thead><tr><th>Mois</th>${people.map((person) => `<th>${escapeHtml(person)}</th>`).join("")}<th>Foyer</th><th>Différence</th></tr></thead>
    <tbody>
      ${bodyRows}
      <tr class="row--total"><td>Moyenne</td>${people.map((_, index) => `<td>${averageOf(personTotals[index], personMonthCounts[index])}</td>`).join("")}<td>${averageOf(householdTotal, householdMonthCount)}</td><td></td></tr>
      <tr class="row--net-worth"><td>Total</td>${personTotals.map((total) => `<td>${formatEuros(total)}</td>`).join("")}<td>${formatEuros(householdTotal)}</td><td></td></tr>
    </tbody>`;
}

function incomeCell(month, person, entry) {
  const label = entry ? formatEuros(toNumber(entry.taxable)) : '<span class="muted">+</span>';
  const netPaid = entry && entry.net != null ? `<br><small class="muted">versé ${formatEuros(toNumber(entry.net))}</small>` : "";
  return `<td>
    <button class="cell-button" type="button" data-month="${month}" data-person="${escapeHtml(person)}" title="${escapeHtml(entry?.note || "Saisir")}">${label}</button>${netPaid}
  </td>`;
}
