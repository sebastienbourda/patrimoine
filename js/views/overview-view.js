// Synthèse : patrimoine net, répartition, chiffres clés, aperçu des rubriques, historique.

import {
  CATEGORY_COLORS, HOUSEHOLD_VIEW, STOCKS_CATEGORY,
} from "../config.js";
import { summarizeBudget } from "../core/budget.js";
import { simulateIncomeTax } from "../core/tax.js";
import { summarizeIncomeYear } from "../core/income-summary.js";
import { appState, commitChange } from "../core/store.js";
import { currentMonth, currentYear, formatDate, monthLabel } from "../utils/dates.js";
import { byId } from "../utils/dom.js";
import {
  escapeHtml, formatEuros, formatEurosPrecise, formatPercent, formatSignedEuros, percentOf, pluralize, toNumber, trendClass,
} from "../utils/format.js";
import { actionButton, progressBar } from "../ui/icons.js";
import { showScreen } from "../ui/navigation.js";
import { showToast } from "../ui/toast.js";
import { repaidAmount } from "./family-debts-view.js";
import { openStatementForMonth } from "./statements-view.js";

export function initOverview() {
  byId("go-to-statement-button").addEventListener("click", () => {
    showScreen("statements");
    openStatementForMonth(currentMonth());
  });

  // Cartes d'aperçu et lignes de répartition : mènent à la rubrique concernée.
  for (const containerId of ["summary-cards", "allocation-list"]) {
    byId(containerId).addEventListener("click", (event) => {
      const target = event.target.closest("[data-screen]");
      if (!target) return;
      showScreen(target.dataset.screen);
      window.scrollTo(0, 0);
    });
  }

  byId("history-chart").addEventListener("click", (event) => {
    const button = event.target.closest("[data-action=delete]");
    if (button) deleteLegacySnapshot(button.closest("[data-snapshot-date]").dataset.snapshotDate);
  });
}

export function renderOverview(model) {
  renderNetWorth(model);
  renderKeyFigures(model);
  renderAllocation(model);
  renderSummaryCards(model);
  renderHistory(model);
}

function renderNetWorth({ viewer, wealth }) {
  const isHousehold = viewer === HOUSEHOLD_VIEW;
  byId("net-worth-label").textContent = isHousehold ? "Patrimoine net du foyer" : `Patrimoine net · ${viewer}`;
  byId("net-worth").textContent = formatEuros(wealth.netWorth);
  byId("net-worth-details").textContent =
    `${formatEuros(wealth.grossAssets)} d'actifs − ${formatEuros(wealth.totalDebts)} de crédits`
    + (isHousehold ? "" : " · biens communs comptés pour moitié");

  byId("allocation-bar").innerHTML = wealth.categories
    .filter((category) => category.value > 0)
    .map((category) => `<span class="stacked-bar__segment" title="${escapeHtml(category.name)}"
      style="width:${percentOf(category.value, wealth.grossAssets)}%;background:${CATEGORY_COLORS[category.name]}"></span>`)
    .join("");
}

function renderKeyFigures({ portfolio }) {
  const visiblePositions = portfolio.positions.filter((position) => position.share > 0);
  const hasPositions = visiblePositions.length > 0;

  byId("stat-stocks").textContent = formatEuros(portfolio.stocksValue);
  byId("stat-stocks-detail").textContent = hasPositions
    ? `${pluralize(visiblePositions.length, "ligne")} · ${formatEuros(portfolio.investedAmount)} investis`
    : "Aucune ligne";

  setTrendText(byId("stat-unrealized"), hasPositions ? portfolio.unrealizedGain : null);
  byId("stat-unrealized-detail").textContent = portfolio.investedAmount
    ? formatPercent((portfolio.unrealizedGain / portfolio.investedAmount) * 100)
    : "";

  setTrendText(byId("stat-realized"), portfolio.realizedGain);

  byId("stat-dividends").textContent = formatEurosPrecise(portfolio.dividends);
  byId("stat-dividends-detail").textContent = `dont ${formatEurosPrecise(portfolio.dividendsThisYear)} en ${currentYear()}`;
}

function setTrendText(element, value) {
  element.textContent = value == null ? "–" : formatSignedEuros(value);
  element.className = value == null ? "" : trendClass(value);
}

function renderAllocation({ wealth }) {
  const items = wealth.categories.map((category) => allocationItem({
    name: category.name,
    amount: `${formatEuros(category.value)} · ${Math.round(percentOf(category.value, wealth.grossAssets))} %`,
    percent: percentOf(category.value, wealth.grossAssets),
    color: CATEGORY_COLORS[category.name],
    screen: category.name === STOCKS_CATEGORY ? "stocks" : "statements",
  }));

  if (wealth.totalDebts) {
    items.push(allocationItem({
      name: "Crédits",
      amount: `−${formatEuros(wealth.totalDebts)}`,
      percent: percentOf(wealth.totalDebts, wealth.grossAssets),
      color: "var(--color-negative)",
      screen: "statements",
      isMuted: true,
    }));
  }

  byId("allocation-list").innerHTML = items.join("")
    || '<p class="label">Commence par ajouter tes comptes dans « Relevés » ou tes opérations dans « Bourse ».</p>';
}

function allocationItem({ name, amount, percent, color, screen, isMuted = false }) {
  return `<button class="allocation-item" type="button" data-screen="${screen}">
    <span class="allocation-item__swatch" style="background:${color}"></span>
    <span class="allocation-item__name${isMuted ? " muted" : ""}">${escapeHtml(name)}</span>
    <span class="allocation-item__amount">${escapeHtml(amount)}</span>
    ${progressBar(percent, { color })}
  </button>`;
}

/* ---------- Cartes d'aperçu des autres rubriques ---------- */

function renderSummaryCards(model) {
  byId("summary-cards").innerHTML = [
    statementCard(model),
    budgetCard(model.data),
    familyDebtsCard(model.data),
    incomeCard(model.data),
    taxCard(model.data),
  ].join("");
}

function summaryCard({ screen, title, value, detail, link }) {
  return `<button class="summary-card" type="button" data-screen="${screen}">
    <span class="label">${escapeHtml(title)}</span>
    <span class="summary-card__value">${value}</span>
    <span class="label">${escapeHtml(detail)}</span>
    <span class="summary-card__link">${escapeHtml(link)} →</span>
  </button>`;
}

function statementCard({ data, netWorthOfStatement }) {
  const months = Object.keys(data.statements).sort();
  const lastMonth = months.at(-1);
  if (!lastMonth) {
    return summaryCard({
      screen: "statements", title: "Relevé mensuel", value: "–",
      detail: "Aucun relevé pour l'instant", link: "Faire le premier relevé",
    });
  }
  const lastNetWorth = netWorthOfStatement(data.statements[lastMonth]);
  const previousMonth = months.at(-2);
  const change = previousMonth ? ` · ${formatSignedEuros(lastNetWorth - netWorthOfStatement(data.statements[previousMonth]))} sur le mois` : "";
  return summaryCard({
    screen: "statements",
    title: "Dernier relevé",
    value: escapeHtml(formatEuros(lastNetWorth)),
    detail: monthLabel(lastMonth) + change,
    link: lastMonth === currentMonth() ? "Voir l'évolution" : `Faire le relevé de ${monthLabel(currentMonth())}`,
  });
}

function taxCard(data) {
  const year = currentYear();
  const result = simulateIncomeTax(data, year);
  if (!result.taxableIncome) {
    return summaryCard({ screen: "income", title: "Impôt", value: "–", detail: `Rien à estimer pour ${year}`, link: "Voir les revenus" });
  }
  const balance = result.withholding.isComplete
    ? result.balance > 0.5 ? `${formatEuros(result.balance)} à payer en ${Number(year) + 1}`
      : result.balance < -0.5 ? `${formatEuros(-result.balance)} remboursés en ${Number(year) + 1}` : "rien à régulariser"
    : `tranche à ${result.bareme.marginalRate} %`;
  return summaryCard({
    screen: "income",
    title: `Impôt estimé ${year}`,
    value: escapeHtml(formatEuros(result.totalTax)),
    detail: escapeHtml(balance),
    link: "Voir le détail",
  });
}

function budgetCard(data) {
  const budget = summarizeBudget(data);
  if (!budget.hasLines && !budget.income) {
    return summaryCard({ screen: "budget", title: "Budget", value: "–", detail: "Pas encore de budget", link: "Créer le budget" });
  }
  return summaryCard({
    screen: "budget",
    title: "Reste à vivre",
    value: `<span class="${trendClass(budget.leftOver)}">${escapeHtml(formatSignedEuros(budget.leftOver))}</span>`,
    detail: budget.income ? `par mois, épargne déduite · charges ${Math.round(budget.spendingRate * 100)} % des revenus` : "par mois, épargne déduite",
    link: "Voir le budget",
  });
}

function familyDebtsCard(data) {
  if (data.familyDebts.length === 0) {
    return summaryCard({ screen: "family-debts", title: "Remboursements", value: "–", detail: "Aucune dette suivie", link: "Ajouter une dette" });
  }
  const totalDue = data.familyDebts.reduce((sum, debt) => sum + toNumber(debt.amount), 0);
  const totalRepaid = data.familyDebts.reduce((sum, debt) => sum + Math.min(toNumber(debt.amount), repaidAmount(data, debt.id)), 0);
  return summaryCard({
    screen: "family-debts",
    title: "Reste à rembourser",
    value: escapeHtml(formatEuros(totalDue - totalRepaid)),
    detail: `${totalDue ? Math.round((totalRepaid / totalDue) * 100) : 0} % remboursé`,
    link: "Voir les remboursements",
  });
}

function incomeCard(data) {
  const year = currentYear();
  const summary = summarizeIncomeYear(data, year);
  if (!summary.hasData) {
    return summaryCard({ screen: "income", title: "Revenus", value: "–", detail: `Rien de saisi en ${year}`, link: "Saisir un mois" });
  }
  return summaryCard({
    screen: "income",
    title: `Revenus estimés ${year}`,
    value: escapeHtml(formatEuros(summary.estimate)),
    detail: `${formatEuros(summary.received)} déjà perçus · ${formatEuros(summary.monthlyAverage)} par mois`,
    link: "Voir les revenus",
  });
}

/* ---------- Historique ---------- */

const MAX_HISTORY_POINTS = 36;

function renderHistory({ data, netWorthOfStatement }) {
  const points = historyPoints(data, netWorthOfStatement);
  const lowest = Math.min(...points.map((point) => point.netWorth));
  const highest = Math.max(...points.map((point) => point.netWorth));
  // Les barres vont de 20 % (plus bas) à 100 % (plus haut) pour rendre visibles les écarts.
  const barWidth = (value) => (highest > lowest ? 20 + (80 * (value - lowest)) / (highest - lowest) : 100);

  byId("history-chart").innerHTML = points.length
    ? points.slice(0, MAX_HISTORY_POINTS).map((point, index) => {
      const previous = points[index + 1];
      const change = previous ? point.netWorth - previous.netWorth : null;
      return `<div class="history-bar${point.netWorth < 0 ? " is-negative" : ""}" ${point.legacyDate ? `data-snapshot-date="${point.legacyDate}"` : ""}>
        <span>${escapeHtml(point.label)}</span>
        ${progressBar(barWidth(point.netWorth))}
        <span class="history-bar__amount">${formatEuros(point.netWorth)}${change !== null ? `<small class="${trendClass(change)}">${formatSignedEuros(change)}</small>` : ""}</span>
        ${point.legacyDate ? actionButton("delete", `Supprimer le point du ${point.label}`) : "<span></span>"}
      </div>`;
    }).join("")
    : '<p class="list-empty">Aucun relevé pour l\'instant.</p>';

  byId("history-trend").textContent = yearOverYearText(points);
}

/** Relevés mensuels, plus les anciens points d'historique des mois sans relevé. */
function historyPoints(data, netWorthOfStatement) {
  const points = Object.entries(data.statements).map(([month, statement]) => ({
    sortKey: month, label: monthLabel(month), netWorth: netWorthOfStatement(statement), isStatement: true,
  }));
  const monthsWithStatement = new Set(Object.keys(data.statements));
  for (const snapshot of data.legacySnapshots) {
    if (monthsWithStatement.has(snapshot.date.slice(0, 7))) continue;
    points.push({ sortKey: snapshot.date, label: formatDate(snapshot.date), netWorth: toNumber(snapshot.net), legacyDate: snapshot.date });
  }
  return points.sort((a, b) => b.sortKey.localeCompare(a.sortKey));
}

function yearOverYearText(points) {
  const latest = points.find((point) => point.isStatement);
  if (!latest) return "";
  const sameMonthLastYear = `${Number(latest.sortKey.slice(0, 4)) - 1}${latest.sortKey.slice(4)}`;
  const yearAgo = points.find((point) => point.isStatement && point.sortKey <= sameMonthLastYear);
  if (!yearAgo?.netWorth) return "";
  const change = latest.netWorth - yearAgo.netWorth;
  return `Sur un an : ${formatSignedEuros(change)} (${formatPercent((change / Math.abs(yearAgo.netWorth)) * 100)}).`;
}

function deleteLegacySnapshot(date) {
  const snapshots = appState.data.legacySnapshots;
  const index = snapshots.findIndex((snapshot) => snapshot.date === date);
  if (index === -1) return;
  const [removed] = snapshots.splice(index, 1);
  commitChange();
  showToast("Point supprimé", {
    onUndo: () => {
      snapshots.splice(index, 0, removed);
      commitChange();
    },
  });
}
