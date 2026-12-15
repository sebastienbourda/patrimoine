// Budget mensuel prévisionnel du foyer, par rubrique.

import { BUDGET_INCOME_SECTION, BUDGET_SAVINGS_SECTION, BUDGET_SECTIONS } from "../config.js";
import { appState, commitChange } from "../core/store.js";
import { byId, fieldText, setSelectOptions } from "../utils/dom.js";
import { createId } from "../utils/ids.js";
import { escapeHtml, formatEuros, formatEurosPrecise, formatSignedEuros, percentOf, pluralize, toNumber, trendClass } from "../utils/format.js";
import { FormPanel } from "../ui/form-panel.js";
import { editAndDeleteButtons, progressBar } from "../ui/icons.js";
import { showToast } from "../ui/toast.js";

let budgetForm;
/** Rubrique choisie lors du dernier ajout, reproposée au suivant. */
let lastSection = BUDGET_SECTIONS[0];

export function initBudget() {
  setSelectOptions(byId("budget-section"), BUDGET_SECTIONS);
  budgetForm = new FormPanel("budget-form", {
    onOpen: () => {
      if (!budgetForm.isEditing) budgetForm.field("section").value = lastSection;
    },
  });
  budgetForm.form.addEventListener("submit", saveLine);
  byId("budget-sections").addEventListener("click", handleListClick);
}

export function renderBudget({ data }) {
  const totalOf = (section) => data.budget
    .filter((line) => line.section === section)
    .reduce((sum, line) => sum + toNumber(line.amount), 0);

  const income = totalOf(BUDGET_INCOME_SECTION);
  const savings = totalOf(BUDGET_SAVINGS_SECTION);
  const spending = data.budget
    .filter((line) => line.section !== BUDGET_INCOME_SECTION && line.section !== BUDGET_SAVINGS_SECTION)
    .reduce((sum, line) => sum + toNumber(line.amount), 0);
  const leftOver = income - spending - savings;
  const shareOfIncome = (amount) => (income ? `${Math.round((amount / income) * 100)} % des revenus` : "");

  byId("budget-count").textContent = data.budget.length ? pluralize(data.budget.length, "ligne") : "";
  byId("budget-stats").innerHTML = `
    <div class="stat"><span class="label">Revenus</span><strong>${formatEuros(income)}</strong></div>
    <div class="stat"><span class="label">Charges</span><strong>${formatEuros(spending)}</strong><span class="label">${shareOfIncome(spending)}</span></div>
    <div class="stat"><span class="label">Épargne prévue</span><strong>${formatEuros(savings)}</strong><span class="label">${shareOfIncome(savings)}</span></div>
    <div class="stat"><span class="label">Reste à vivre</span><strong class="${trendClass(leftOver)}">${formatSignedEuros(leftOver)}</strong><span class="label">par mois</span></div>`;

  byId("budget-sections").innerHTML = BUDGET_SECTIONS
    .filter((section) => data.budget.some((line) => line.section === section))
    .map((section) => budgetSection(section, data.budget, totalOf(section), income))
    .join("") || '<p class="list-empty">Ajoute tes revenus et tes charges mensuelles.</p>';
}

function budgetSection(section, lines, total, income) {
  const isIncome = section === BUDGET_INCOME_SECTION;
  const rows = lines
    .filter((line) => line.section === section)
    .sort((a, b) => toNumber(b.amount) - toNumber(a.amount))
    .map((line) => `<li class="list-row" data-id="${escapeHtml(line.id)}">
      <div class="list-row__main">
        <span class="list-row__title">${escapeHtml(line.label)}</span>
        ${line.note ? `<span class="list-row__meta">${escapeHtml(line.note)}</span>` : ""}
      </div>
      <div class="list-row__value">${formatEurosPrecise(toNumber(line.amount))}</div>
      <div class="list-row__actions">${editAndDeleteButtons(line.label)}</div>
    </li>`).join("");

  return `<div class="budget-section">
    <div class="budget-section__header">
      <span class="budget-section__name">${escapeHtml(section)}</span>
      <span class="budget-section__total">${formatEuros(total)}</span>
      ${!isIncome && income ? progressBar(percentOf(total, income)) : ""}
    </div>
    <ul class="list">${rows}</ul>
  </div>`;
}

function saveLine(event) {
  event.preventDefault();
  const form = budgetForm.form;
  const line = {
    id: budgetForm.editingId ?? createId(),
    section: budgetForm.field("section").value,
    label: fieldText(form, "label"),
    amount: toNumber(budgetForm.field("amount").value),
    note: fieldText(form, "note"),
  };
  const lines = appState.data.budget;
  const index = lines.findIndex((item) => item.id === line.id);
  if (index >= 0) lines[index] = line;
  else lines.push(line);

  lastSection = line.section;
  showToast(`${index >= 0 ? "Modifié" : "Ajouté"} : ${line.label}`);
  budgetForm.close();
  commitChange();
}

function handleListClick(event) {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const lines = appState.data.budget;
  const index = lines.findIndex((line) => line.id === button.closest("[data-id]").dataset.id);
  const line = lines[index];
  if (!line) return;

  if (button.dataset.action === "edit") budgetForm.openForEdit(line.id, line);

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
