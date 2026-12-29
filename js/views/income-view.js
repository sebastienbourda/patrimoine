// Revenus : statistiques de l'année, salaires mois par mois (saisis et estimés)
// et auto-entreprise (voir business-view.js).

import { summarizeIncomeYear } from "../core/income-summary.js";
import { appState, commitChange, requestRender } from "../core/store.js";
import { currentMonth, monthLabel, monthShortName, monthsOfYear } from "../utils/dates.js";
import { byId, fieldText, isEditingInside } from "../utils/dom.js";
import { createId } from "../utils/ids.js";
import {
  escapeHtml, formatEuros, formatPercent, formatSignedEuros, percentOf, pluralize, toNumber, trendClass,
} from "../utils/format.js";
import { showToast } from "../ui/toast.js";
import { YearStepper } from "../ui/year-stepper.js";
import { getIncludedStatuses, initBusiness, renderBusiness } from "./business-view.js";
import { initBonuses, renderBonuses } from "./bonuses-view.js";
import { initIncomeImport } from "./income-import-view.js";
import { initTax, renderTax } from "./tax-view.js";

/** Couleurs des parts de l'estimation annuelle. */
const ESTIMATE_PARTS = [
  { key: "salaryActual", label: "Salaires perçus", color: "var(--color-category-stocks)" },
  { key: "salaryForecast", label: "Salaires estimés", color: "var(--color-category-savings)" },
  { key: "bonusActual", label: "Primes perçues", color: "light-dark(#7a5fb0, #a993d6)" },
  { key: "bonusForecast", label: "Primes attendues", color: "light-dark(#c3b5e3, #54457a)" },
  { key: "businessReceived", label: "Auto-entreprise encaissé", color: "var(--color-category-cash)" },
  { key: "businessPlanned", label: "Projets auto-entreprise", color: "var(--color-category-real-estate)" },
];

const form = () => byId("income-form");
const formField = (name) => form().elements.namedItem(name);

let yearStepper;

export function initIncome() {
  formField("month").addEventListener("change", showEntryOfSelectedMonth);
  formField("person").addEventListener("change", showEntryOfSelectedMonth);
  form().addEventListener("submit", saveEntry);
  byId("income-delete-button").addEventListener("click", deleteEntry);
  yearStepper = new YearStepper("income-year", { onChange: showYear });
  initBonuses();
  initBusiness();
  initTax();
  initIncomeImport({
    onImport: (latestMonth) => {
      yearStepper.setYear(latestMonth.slice(0, 4));
      formField("month").value = latestMonth;
      showEntryOfSelectedMonth();
    },
  });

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
  requestRender();
}

export function renderIncome({ data }) {
  if (!formField("month").value) formField("month").value = currentMonth();
  if (!isEditingInside(form())) updateFormButtons();

  const year = yearStepper.year;
  const summary = summarizeIncomeYear(data, year, getIncludedStatuses());
  renderHeader(summary);
  renderInsights(summary);
  renderIncomeTable(data, summary);
  renderBonuses(data, year, summary);
  renderBusiness(data, year, summary);
  renderTax(data, year, getIncludedStatuses());
}

/* ---------- En-tête : estimation de l'année ---------- */

function renderHeader(summary) {
  const { year, business, bonuses } = summary;
  const parts = {
    salaryActual: summary.salaryActual,
    salaryForecast: summary.salaryForecast,
    bonusActual: bonuses.actual.total,
    bonusForecast: bonuses.forecast.total,
    businessReceived: business.received.profit,
    businessPlanned: business.planned.profit,
  };

  byId("income-estimate-label").textContent = `Revenus estimés du foyer en ${year}`;
  byId("income-estimate").textContent = formatEuros(summary.estimate);
  byId("income-estimate-details").textContent = summary.hasData
    ? `${formatEuros(summary.received)} déjà perçus · ${formatEuros(summary.remaining)} estimés à venir · ${formatEuros(summary.monthlyAverage)} par mois en moyenne`
    : `Saisis des salaires de ${year} ou de ${Number(year) - 1} pour obtenir une estimation.`;

  const visibleParts = ESTIMATE_PARTS.filter((part) => parts[part.key] > 0);
  byId("income-estimate-bar").innerHTML = visibleParts
    .map((part) => `<span class="stacked-bar__segment" title="${escapeHtml(part.label)}"
      style="width:${percentOf(parts[part.key], summary.estimate)}%;background:${part.color}"></span>`)
    .join("");
  byId("income-estimate-legend").innerHTML = visibleParts
    .map((part) => `<li class="legend__item"><span class="legend__swatch" style="background:${part.color}"></span>${escapeHtml(part.label)} ${formatEuros(parts[part.key])}</li>`)
    .join("");

  const previousYear = Number(year) - 1;
  let previousDetail = `rien de saisi en ${previousYear}`;
  if (summary.previousTotal && summary.previousMonthCount === 0) previousDetail = `aucun salaire saisi en ${previousYear}`;
  else if (summary.previousTotal) {
    const partial = summary.previousMonthCount < 12 ? ` (${pluralize(summary.previousMonthCount, "mois", "mois")} saisis)` : "";
    previousDetail = `${formatEuros(summary.previousTotal)} en ${previousYear}${partial}`;
  }

  byId("income-stats").innerHTML = `
    <div class="stat">
      <span class="label">Salaires</span>
      <strong>${formatEuros(summary.salaryActual + summary.salaryForecast)}</strong>
      <span class="label">dont ${formatEuros(summary.salaryForecast)} estimés</span>
    </div>
    <div class="stat">
      <span class="label">Auto-entreprise</span>
      <strong>${formatEuros(business.received.profit + business.planned.profit)}</strong>
      <span class="label">bénéfice${business.planned.profit ? `, dont ${formatEuros(business.planned.profit)} de projets` : " encaissé"}</span>
    </div>
    <div class="stat">
      <span class="label">Primes et intéressement</span>
      <strong>${formatEuros(bonuses.actual.total + bonuses.forecast.total)}</strong>
      <span class="label">${bonuses.forecast.total ? `dont ${formatEuros(bonuses.forecast.total)} attendus` : "hors bulletin de paie"}</span>
    </div>
    <div class="stat">
      <span class="label">Par rapport à ${previousYear}</span>
      <strong class="${summary.changeVsPrevious == null ? "" : trendClass(summary.changeVsPrevious)}">${summary.changeVsPrevious == null ? "–" : formatPercent(summary.changeVsPrevious * 100)}</strong>
      <span class="label">${escapeHtml(previousDetail)}</span>
    </div>`;
}

/** Ce que la prévision a repéré : primes, augmentation, données manquantes. */
function renderInsights(summary) {
  const previousYear = Number(summary.year) - 1;
  const insights = [];

  for (const person of summary.salaries) {
    if (person.usualSalary == null) continue;

    if (person.bonusPattern) {
      const months = person.bonusMonths.map(monthShortName).join(", ");
      const averageBonus = person.bonusAmounts.reduce((sum, amount) => sum + amount, 0) / person.bonusAmounts.length;
      const isSingle = person.bonusMonths.length === 1;
      const rhythm = person.bonusPattern === "irrégulière" ? "des primes irrégulières" : `une prime ${person.bonusPattern}`;
      const amount = `environ ${formatSignedEuros(averageBonus)}${isSingle ? "" : " chacune"}`;
      const reuse = isSingle ? "Elle est reprise au même mois" : "Elles sont reprises aux mêmes mois";
      insights.push(`${person.person} : ${rhythm} détectée en ${previousYear} (${months}), ${amount}. ${reuse} dans l'estimation.`);
    }

    const change = person.salaryChange == null || Math.abs(person.salaryChange) < 0.005
      ? ""
      : ` (${formatPercent(person.salaryChange * 100)} par rapport à ${previousYear})`;
    insights.push(`${person.person} : salaire habituel de ${formatEuros(person.usualSalary)} par mois${change}.`);
  }

  byId("income-insights").innerHTML = insights
    .map((text) => `<li class="insights__item">${escapeHtml(text)}</li>`)
    .join("");
}

/* ---------- Formulaire des salaires ---------- */

function selectedEntry() {
  return appState.data.income.find((entry) =>
    entry.month === formField("month").value && entry.person === formField("person").value);
}

/** Si le mois est déjà saisi pour cette personne, on affiche ses montants pour les modifier. */
function showEntryOfSelectedMonth() {
  const entry = selectedEntry();
  formField("taxable").value = entry?.taxable ?? "";
  formField("net").value = entry?.net ?? "";
  formField("withholding").value = entry?.withholding ?? "";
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
  const withholdingValue = formField("withholding").value.trim();
  const entry = {
    id: existing?.id ?? createId(),
    month: formField("month").value,
    person: formField("person").value,
    taxable: toNumber(formField("taxable").value),
    net: netValue === "" ? null : toNumber(netValue),
    withholding: withholdingValue === "" ? null : toNumber(withholdingValue),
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

function renderIncomeTable(data, summary) {
  const { year, salaries, business, bonuses } = summary;
  const months = monthsOfYear(year);
  const entryFor = (month, person) => data.income.find((entry) => entry.month === month && entry.person === person);

  const entryCount = data.income.filter((entry) => entry.month.startsWith(year)).length;
  byId("income-summary").textContent = entryCount ? `${pluralize(entryCount, "saisie")} en ${year}` : "";

  let previousActualTotal = null;
  const bodyRows = months.map((month, index) => {
    const salaryMonths = salaries.map((person) => person.months[index]);
    const businessMonth = business.monthly[index];
    const bonusMonth = bonuses.monthly[index];
    const actualTotal = salaryMonths.reduce((sum, item) => sum + (item.actual ?? 0), 0)
      + bonusMonth.actual + businessMonth.received;
    const estimatedPart = salaryMonths.reduce((sum, item) => sum + (item.forecast ?? 0), 0)
      + bonusMonth.forecast + businessMonth.planned;
    const isFullyActual = estimatedPart === 0 && salaryMonths.some((item) => item.actual != null);

    const difference = isFullyActual && previousActualTotal != null ? actualTotal - previousActualTotal : null;
    if (isFullyActual) previousActualTotal = actualTotal;

    const personCells = salaries.map((person, personIndex) =>
      salaryCell(month, person, salaryMonths[personIndex], entryFor(month, person.person))).join("");

    return `<tr>
      <td>${monthShortName(index)}</td>
      ${personCells}
      ${bonusCell(bonusMonth)}
      ${businessCell(businessMonth)}
      <td>${householdCell(actualTotal, estimatedPart)}</td>
      <td class="${difference == null ? "" : trendClass(difference)}">${difference == null ? "" : formatSignedEuros(difference)}</td>
    </tr>`;
  }).join("");

  const receivedCells = salaries.map((person) => `<td>${formatEuros(person.actualTotal)}</td>`).join("");
  const estimateCells = salaries.map((person) => `<td>${formatEuros(person.actualTotal + person.forecastTotal)}</td>`).join("");

  byId("income-table").innerHTML = `
    <thead><tr>
      <th>Mois</th>
      ${salaries.map((person) => `<th>${escapeHtml(person.person)}</th>`).join("")}
      <th>Primes</th><th>Auto-entreprise</th><th>Foyer</th><th>Écart</th>
    </tr></thead>
    <tbody>
      ${bodyRows}
      <tr class="row--total"><td>Perçu</td>${receivedCells}<td>${formatEuros(bonuses.actual.total)}</td><td>${formatEuros(business.received.profit)}</td><td>${formatEuros(summary.received)}</td><td></td></tr>
      <tr class="row--net-worth"><td>Estimation annuelle</td>${estimateCells}<td>${formatEuros(bonuses.actual.total + bonuses.forecast.total)}</td><td>${formatEuros(business.received.profit + business.planned.profit)}</td><td>${formatEuros(summary.estimate)}</td><td></td></tr>
    </tbody>`;
}

function salaryCell(month, person, salaryMonth, entry) {
  let label;
  let title = "Saisir";
  if (salaryMonth.actual != null) {
    label = formatEuros(salaryMonth.actual);
    title = entry?.note || "Modifier";
  } else if (salaryMonth.forecast != null) {
    label = `<span class="is-estimated">≈ ${formatEuros(salaryMonth.forecast)}</span>`;
    title = salaryMonth.bonus
      ? `Estimation : salaire habituel ${formatEuros(person.usualSalary)} + prime ${formatEuros(salaryMonth.bonus)}`
      : `Estimation : salaire habituel ${formatEuros(person.usualSalary)}`;
  } else {
    label = '<span class="muted">+</span>';
  }
  const netPaid = entry && entry.net != null ? `<br><small class="muted">versé ${formatEuros(toNumber(entry.net))}</small>` : "";
  return `<td>
    <button class="cell-button" type="button" data-month="${month}" data-person="${escapeHtml(person.person)}" title="${escapeHtml(title)}">${label}</button>${netPaid}
  </td>`;
}

function bonusCell({ actual, forecast }) {
  const actualText = actual ? formatEuros(actual) : "";
  const forecastText = forecast ? `<span class="is-estimated">≈ ${formatEuros(forecast)}</span>` : "";
  return `<td>${actualText}${actual && forecast ? "<br>" : ""}${forecastText}</td>`;
}

function businessCell({ received, planned }) {
  const receivedText = received ? formatEuros(received) : "";
  const plannedText = planned ? `<small class="is-planned">+ ${formatEuros(planned)} prévu</small>` : "";
  return `<td>${receivedText}${plannedText}</td>`;
}

function householdCell(actualTotal, estimatedPart) {
  if (estimatedPart > 0) return `<span class="is-estimated">≈ ${formatEuros(actualTotal + estimatedPart)}</span>`;
  return actualTotal ? formatEuros(actualTotal) : "";
}
