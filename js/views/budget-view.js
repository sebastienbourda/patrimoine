// Budget mensuel du foyer : reste à vivre, répartition des revenus, revenus pris dans la page Revenus,
// charges et épargne par rubrique, chacune à son rythme (mois, trimestre, année).

import {
  BUDGET_FREQUENCIES, BUDGET_INCOME_SECTION, BUDGET_INCOME_SOURCES, BUDGET_LEFTOVER_COLOR, BUDGET_SAVINGS_SECTION,
  BUDGET_SECTION_COLORS, BUDGET_SECTIONS, DEFAULT_BUDGET_FREQUENCY, MAX_DEBT_RATIO,
} from "../config.js";
import { monthlyAmount, summarizeBudget } from "../core/budget.js";
import { appState, commitChange } from "../core/store.js";
import { byId, fieldText, setSelectOptions } from "../utils/dom.js";
import { createId } from "../utils/ids.js";
import {
  escapeHtml, formatEuros, formatEurosPrecise, formatSignedEuros, percentOf, pluralize, toNumber,
} from "../utils/format.js";
import { FormPanel } from "../ui/form-panel.js";
import { editAndDeleteButtons, progressBar } from "../ui/icons.js";
import { showScreen } from "../ui/navigation.js";
import { showToast } from "../ui/toast.js";

/** Libellés d'un revenu déjà présent dans la page Revenus (risque de doublon). */
const SALARY_LABEL_PATTERN = /\b(salaire|paie|paye|auto.?entrepr|micro.?entrepr)/i;

let budgetForm;
/** Rubrique choisie lors du dernier ajout de dépense, reproposée au suivant. */
let lastSpendingSection = BUDGET_SECTIONS.find((section) => section !== BUDGET_INCOME_SECTION);

function percentText(ratio) {
  const percent = (ratio ?? 0) * 100;
  return percent > 0 && percent < 1 ? "< 1 %" : `${Math.round(percent)} %`;
}
const sectionColor = (name) => BUDGET_SECTION_COLORS[name] ?? BUDGET_SECTION_COLORS.Autre;

export function initBudget() {
  setSelectOptions(byId("budget-section"), BUDGET_SECTIONS);
  setSelectOptions(byId("budget-frequency"), Object.entries(BUDGET_FREQUENCIES)
    .map(([value, frequency]) => ({ value, label: frequency.label })));

  budgetForm = new FormPanel("budget-form", { onClose: restoreAddButtons });
  budgetForm.form.addEventListener("submit", saveLine);
  budgetForm.form.addEventListener("input", updateFormHint);

  byId("budget-income-source").addEventListener("change", (event) => {
    appState.data.budgetSettings.incomeSource = event.target.value;
    commitChange();
  });

  const screen = document.querySelector('[data-screen="budget"]');
  screen.addEventListener("click", handleClick);
}

/* ---------- Affichage ---------- */

export function renderBudget({ data }) {
  const budget = summarizeBudget(data);
  renderHeader(budget);
  renderInsights(budget, data);
  renderIncome(budget);

  // Le formulaire peut se trouver dans une rubrique : on le met de côté pendant que la liste est redessinée,
  // puis on le remet à sa place s'il est ouvert.
  const form = budgetForm.form;
  const openSlot = form.classList.contains("is-open") ? form.closest("[data-form-slot]")?.dataset.formSlot : null;
  if (byId("budget-sections").contains(form)) form.closest(".screen").append(form);
  renderSections(budget, data);
  if (openSlot != null) placeForm(openSlot);
}

function renderHeader(budget) {
  const leftOver = byId("budget-leftover");
  leftOver.textContent = budget.income || budget.hasLines ? formatSignedEuros(budget.leftOver) : "–";
  leftOver.classList.toggle("is-negative", budget.leftOver < 0);

  byId("budget-leftover-details").textContent = budget.income
    ? `${formatSignedEuros(budget.yearlyLeftOver)} par an · ${percentText(budget.leftOver / budget.income)} des revenus, après charges et épargne`
    : "Ajoute des revenus pour calculer le reste à vivre.";

  // Répartition des revenus : rubriques de dépenses, épargne, reste
  const parts = [
    ...budget.sections.filter((section) => !section.isSavings && section.total > 0)
      .sort((a, b) => b.total - a.total)
      .map((section) => ({ label: section.name, amount: section.total, color: sectionColor(section.name) })),
    { label: BUDGET_SAVINGS_SECTION, amount: budget.savings, color: sectionColor(BUDGET_SAVINGS_SECTION) },
    { label: "Reste à vivre", amount: Math.max(0, budget.leftOver), color: BUDGET_LEFTOVER_COLOR },
  ].filter((part) => part.amount > 0);
  const barTotal = Math.max(budget.income, budget.spending + budget.savings);

  byId("budget-bar").innerHTML = parts
    .map((part) => `<span class="stacked-bar__segment" title="${escapeHtml(part.label)}"
      style="width:${percentOf(part.amount, barTotal)}%;background:${part.color}"></span>`)
    .join("");
  byId("budget-legend").innerHTML = parts
    .map((part) => `<li class="legend__item"><span class="legend__swatch" style="background:${part.color}"></span>${escapeHtml(part.label)} ${formatEuros(part.amount)}</li>`)
    .join("");

  const debtTooHigh = budget.debtRatio != null && budget.debtRatio * 100 > MAX_DEBT_RATIO;
  byId("budget-stats").innerHTML = `
    <div class="stat">
      <span class="label">Revenus</span>
      <strong>${formatEuros(budget.income)}</strong>
      <span class="label">par mois · ${escapeHtml(BUDGET_INCOME_SOURCES[budget.incomeSource].label.toLowerCase())}</span>
    </div>
    <div class="stat">
      <span class="label">Charges</span>
      <strong>${formatEuros(budget.spending)}</strong>
      <span class="label">${budget.income ? `${percentText(budget.spendingRate)} des revenus` : "par mois"}</span>
    </div>
    <div class="stat">
      <span class="label">Épargne prévue</span>
      <strong>${formatEuros(budget.savings)}</strong>
      <span class="label">${budget.income ? `taux d'épargne ${percentText(budget.savingsRate)}` : "par mois"}</span>
    </div>
    <div class="stat">
      <span class="label">Endettement</span>
      <strong class="${debtTooHigh ? "is-negative" : ""}">${budget.debtRatio == null ? "–" : percentText(budget.debtRatio)}</strong>
      <span class="label">${budget.loanPayments ? `crédits ${formatEuros(budget.loanPayments)} par mois · limite ${MAX_DEBT_RATIO} %` : "aucun crédit repéré"}</span>
    </div>`;
}

function renderInsights(budget, data) {
  const insights = [];

  if (!budget.income) {
    insights.push(budget.incomeSource === "manual"
      ? "Ajoute tes revenus ci-dessous, ou prends-les dans la page Revenus."
      : "Aucun revenu trouvé : saisis tes salaires dans la page Revenus, ou choisis la saisie manuelle.");
  }

  for (const line of budget.importedIncome.filter((item) => item.usesTaxable)) {
    insights.push(`${line.person} : pas de net versé saisi, le net imposable est utilisé. Saisis le net versé dans la page Revenus pour un budget plus juste.`);
  }

  if (budget.incomeSource !== "manual") {
    const duplicates = [...new Set(budget.manualIncome
      .filter((line) => SALARY_LABEL_PATTERN.test(line.label))
      .map((line) => `« ${line.label} »`))];
    if (duplicates.length === 1) {
      insights.push(`${duplicates[0]} vient peut-être déjà de la page Revenus : retire la ligne pour ne pas la compter deux fois.`);
    } else if (duplicates.length > 1) {
      insights.push(`${duplicates.join(", ")} viennent peut-être déjà de la page Revenus : retire ces lignes pour ne pas les compter deux fois.`);
    }
  }

  if (budget.leftOver < 0 && budget.income) {
    insights.push(`Les charges et l'épargne dépassent les revenus de ${formatEuros(-budget.leftOver)} par mois.`);
  }

  if (budget.largestSection && budget.income) {
    insights.push(`${budget.largestSection.name} est la plus grosse rubrique : ${formatEuros(budget.largestSection.total)} par mois, ${percentText(budget.largestSection.share)} des revenus.`);
  }

  if (budget.debtRatio != null && budget.loanPayments) {
    const ratio = budget.debtRatio * 100;
    insights.push(ratio > MAX_DEBT_RATIO
      ? `Endettement de ${percentText(budget.debtRatio)} : au-dessus des ${MAX_DEBT_RATIO} % retenus par les banques pour un nouveau crédit.`
      : `Endettement de ${percentText(budget.debtRatio)} : une marge de ${formatEuros(budget.income * MAX_DEBT_RATIO / 100 - budget.loanPayments)} par mois avant la limite de ${MAX_DEBT_RATIO} % des banques.`);
  }

  const occasional = data.budget.filter((line) =>
    line.section !== BUDGET_INCOME_SECTION && (line.frequency ?? DEFAULT_BUDGET_FREQUENCY) !== DEFAULT_BUDGET_FREQUENCY);
  if (occasional.length) {
    const perMonth = occasional.reduce((sum, line) => sum + monthlyAmount(line), 0);
    insights.push(`${pluralize(occasional.length, "dépense")} trimestrielle${occasional.length > 1 ? "s" : ""} ou annuelle${occasional.length > 1 ? "s" : ""} : mets de côté ${formatEuros(perMonth)} par mois pour les payer sans à-coup.`);
  }

  if (budget.bonusMonthly > 0) {
    insights.push(`Les primes ne sont pas comptées : environ ${formatEuros(budget.bonusMonthly)} par mois en moyenne, en plus pour l'épargne.`);
  }

  if (budget.investedBonusMonthly > 0) {
    insights.push(`Primes placées en épargne salariale : environ ${formatEuros(budget.investedBonusMonthly)} par mois, en plus de l'épargne prévue.`);
  }

  byId("budget-insights").innerHTML = insights
    .map((text) => `<li class="insights__item">${escapeHtml(text)}</li>`)
    .join("");
}

function renderIncome(budget) {
  byId("budget-income-total").textContent = budget.income ? `${formatEuros(budget.income)} par mois` : "";

  byId("budget-income-source").innerHTML = Object.entries(BUDGET_INCOME_SOURCES)
    .map(([value, source]) => `<label class="choice${value === budget.incomeSource ? " is-selected" : ""}">
      <input type="radio" name="budget-income-source" value="${value}"${value === budget.incomeSource ? " checked" : ""}>
      ${escapeHtml(value === "average" ? `${source.label} ${budget.year}` : source.label)}
    </label>`)
    .join("");
  const source = BUDGET_INCOME_SOURCES[budget.incomeSource];
  byId("budget-income-hint").textContent = budget.incomeSource === "manual"
    ? "Seules les lignes saisies ici comptent : salaires, allocations, loyers perçus…"
    : `Pris dans la page Revenus : ${source.hint}. Les autres revenus (allocations, loyers perçus…) s'ajoutent en dessous.`;

  const importedRows = budget.importedIncome.map((line) => `<li class="list-row">
      <div class="list-row__main">
        <span class="tag">Revenus</span>
        <span class="list-row__title">${escapeHtml(line.label)}</span>
        <span class="list-row__meta">${escapeHtml(line.usesTaxable ? `${line.detail} · net imposable` : line.detail)}</span>
      </div>
      <div class="list-row__value">${formatEurosPrecise(line.amount)}</div>
      <div class="list-row__actions"><button class="text-button" type="button" data-action="open-income">Voir</button></div>
    </li>`);
  const manualRows = budget.manualIncome.map(lineRow);

  byId("budget-income-list").innerHTML = [...importedRows, ...manualRows].join("")
    || '<li class="list-empty">Aucun revenu pour l\'instant.</li>';
}

function renderSections(budget, data) {
  const spendingLines = data.budget.filter((line) => line.section !== BUDGET_INCOME_SECTION).length;
  byId("budget-count").textContent = spendingLines ? pluralize(spendingLines, "ligne") : "";

  byId("budget-sections").innerHTML = budget.sections
    .filter((section) => section.lines.length > 0)
    .map((section) => sectionCard(section, budget.income))
    .join("") || '<p class="list-empty">Ajoute tes charges : loyer ou prêt, énergie, assurances, abonnements…</p>';
}

function sectionCard(section, income) {
  const color = sectionColor(section.name);
  const share = income ? `${percentText(section.share)} des revenus` : "";
  return `<div class="budget-section">
    <div class="budget-section__header">
      <span class="budget-section__name"><span class="legend__swatch" style="background:${color}"></span>${escapeHtml(section.name)}</span>
      <span class="budget-section__total">${formatEuros(section.total)}<small> /mois</small></span>
      ${income ? progressBar(Math.min(100, percentOf(section.total, income)), { color }) : ""}
      <span class="budget-section__share muted">${escapeHtml(share)}</span>
    </div>
    <ul class="list">${section.lines.map(lineRow).join("")}</ul>
    <div data-form-slot="${escapeHtml(section.name)}"></div>
    <button class="text-button budget-section__add" type="button" data-add-section="${escapeHtml(section.name)}">+ Ajouter dans ${escapeHtml(section.name)}</button>
  </div>`;
}

function lineRow(line) {
  const frequency = BUDGET_FREQUENCIES[line.frequency] ?? BUDGET_FREQUENCIES[DEFAULT_BUDGET_FREQUENCY];
  const isMonthly = frequency === BUDGET_FREQUENCIES[DEFAULT_BUDGET_FREQUENCY];
  const meta = [
    isMonthly ? "" : `${formatEurosPrecise(toNumber(line.amount))} ${frequency.label}`,
    line.note,
  ].filter(Boolean).join(" · ");
  return `<li class="list-row" data-id="${escapeHtml(line.id)}">
    <div class="list-row__main">
      ${line.isLoan ? '<span class="tag">Crédit</span>' : ""}
      <span class="list-row__title">${escapeHtml(line.label)}</span>
      ${meta ? `<span class="list-row__meta">${escapeHtml(meta)}</span>` : ""}
    </div>
    <div class="list-row__value">${formatEurosPrecise(line.monthly)}</div>
    <div class="list-row__actions">${editAndDeleteButtons(line.label)}</div>
  </li>`;
}

/* ---------- Formulaire, placé sous la rubrique concernée ---------- */

/** Place le formulaire dans un emplacement : une rubrique, « Revenus », ou "" pour le bas de la page. */
function placeForm(slotName) {
  const slot = document.querySelector(`[data-screen="budget"] [data-form-slot="${CSS.escape(slotName)}"]`)
    ?? document.querySelector(`[data-screen="budget"] .budget-anchor[data-section="${CSS.escape(slotName)}"]`);
  if (!slot) return;
  slot.dataset.formSlot ??= slotName;
  slot.append(budgetForm.form);
  restoreAddButtons();
  document.querySelector(`[data-screen="budget"] [data-add-section="${CSS.escape(slotName)}"]`)?.classList.add("is-hidden");
}

function restoreAddButtons() {
  for (const button of document.querySelectorAll('[data-screen="budget"] [data-add-section]')) {
    button.classList.remove("is-hidden");
  }
}

function openFormFor(section) {
  const isIncome = section === BUDGET_INCOME_SECTION;
  budgetForm.openForCreate();
  budgetForm.field("section").value = section || lastSpendingSection;
  budgetForm.field("frequency").value = DEFAULT_BUDGET_FREQUENCY;
  budgetForm.field("label").placeholder = isIncome ? "ex. Allocations familiales" : "ex. Assurance habitation";
  placeForm(section);
  updateFormHint();
  budgetForm.form.scrollIntoView({ block: "center", behavior: "smooth" });
}

function updateFormHint() {
  const frequency = budgetForm.field("frequency").value;
  const amount = toNumber(budgetForm.field("amount").value);
  byId("budget-form-hint").textContent = frequency !== DEFAULT_BUDGET_FREQUENCY && amount
    ? `Soit ${formatEurosPrecise(monthlyAmount({ amount, frequency }))} par mois dans le budget.`
    : "";
}

function saveLine(event) {
  event.preventDefault();
  const form = budgetForm.form;
  const line = {
    id: budgetForm.editingId ?? createId(),
    section: budgetForm.field("section").value,
    label: fieldText(form, "label"),
    amount: toNumber(budgetForm.field("amount").value),
    frequency: budgetForm.field("frequency").value,
    note: fieldText(form, "note"),
  };
  const lines = appState.data.budget;
  const index = lines.findIndex((item) => item.id === line.id);
  if (index >= 0) lines[index] = line;
  else lines.push(line);

  if (line.section !== BUDGET_INCOME_SECTION) lastSpendingSection = line.section;
  showToast(`${index >= 0 ? "Modifié" : "Ajouté"} : ${line.label}`);
  budgetForm.close();
  commitChange();
}

function handleClick(event) {
  const addButton = event.target.closest("[data-add-section]");
  if (addButton) {
    openFormFor(addButton.dataset.addSection);
    return;
  }

  const button = event.target.closest("[data-action]");
  if (!button || button.closest("#budget-form")) return;
  if (button.dataset.action === "open-income") {
    showScreen("income");
    return;
  }

  const lines = appState.data.budget;
  const index = lines.findIndex((line) => line.id === button.closest("[data-id]")?.dataset.id);
  const line = lines[index];
  if (!line) return;

  if (button.dataset.action === "edit") {
    budgetForm.openForEdit(line.id, { ...line, frequency: line.frequency ?? DEFAULT_BUDGET_FREQUENCY });
    placeForm(line.section);
    updateFormHint();
    budgetForm.form.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  if (button.dataset.action === "delete") {
    lines.splice(index, 1);
    commitChange();
    showToast(`Supprimé : ${line.label}`, {
      onUndo: () => {
        lines.splice(index, 0, line);
        commitChange();
      },
    });
  }
}
