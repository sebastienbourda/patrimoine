// Remboursements entre proches : dettes, journal des virements et avancement.

import { appState, commitChange } from "../core/store.js";
import { formatDate, todayIso } from "../utils/dates.js";
import { byId, fieldText, setSelectOptions, setSuggestions } from "../utils/dom.js";
import { createId } from "../utils/ids.js";
import { escapeHtml, formatEurosPrecise, percentOf, toNumber } from "../utils/format.js";
import { FormPanel } from "../ui/form-panel.js";
import { editAndDeleteButtons, progressBar } from "../ui/icons.js";
import { showToast } from "../ui/toast.js";

let debtForm;
let repaymentForm;

/** Total déjà remboursé sur une dette. */
export function repaidAmount(data, debtId) {
  return data.repayments
    .filter((repayment) => repayment.debtId === debtId)
    .reduce((sum, repayment) => sum + toNumber(repayment.amount), 0);
}

export function initFamilyDebts() {
  debtForm = new FormPanel("family-debt-form", {
    onOpen: () => {
      if (debtForm.isEditing) return;
      const [firstPerson = "", secondPerson = ""] = appState.data.people;
      debtForm.field("debtor").value = firstPerson;
      debtForm.field("creditor").value = secondPerson;
    },
  });
  repaymentForm = new FormPanel("repayment-form", {
    onOpen: () => {
      if (!repaymentForm.isEditing) repaymentForm.field("date").value = todayIso();
    },
  });

  debtForm.form.addEventListener("submit", saveDebt);
  repaymentForm.form.addEventListener("submit", saveRepayment);
  byId("family-debts-list").addEventListener("click", handleDebtClick);
  byId("repayments-list").addEventListener("click", handleRepaymentClick);
}

export function renderFamilyDebts({ data }) {
  const totalDue = data.familyDebts.reduce((sum, debt) => sum + toNumber(debt.amount), 0);
  const totalRepaid = data.familyDebts.reduce((sum, debt) => sum + Math.min(toNumber(debt.amount), repaidAmount(data, debt.id)), 0);

  byId("family-debt-stats").innerHTML = `
    <div class="stat"><span class="label">Total dû</span><strong>${formatEurosPrecise(totalDue)}</strong></div>
    <div class="stat"><span class="label">Remboursé</span><strong class="is-positive">${formatEurosPrecise(totalRepaid)}</strong></div>
    <div class="stat"><span class="label">Reste à rembourser</span><strong>${formatEurosPrecise(totalDue - totalRepaid)}</strong></div>
    <div class="stat"><span class="label">Avancement</span><strong>${Math.round(percentOf(totalRepaid, totalDue))} %</strong></div>`;

  byId("family-debts-list").innerHTML = data.familyDebts.map((debt) => debtRow(debt, data)).join("")
    || '<li class="list-empty">Aucune dette enregistrée.</li>';

  setSelectOptions(repaymentForm.field("debtId"), data.familyDebts.map((debt) => ({
    value: debt.id,
    label: `${debt.label} (${debt.debtor} → ${debt.creditor})`,
  })));
  setSuggestions(byId("people-suggestions"), data.people);

  const repayments = [...data.repayments].sort((a, b) => b.date.localeCompare(a.date));
  byId("repayments-list").innerHTML = repayments.map((repayment) => repaymentRow(repayment, data)).join("")
    || '<li class="list-empty">Aucun virement.</li>';
}

function debtRow(debt, data) {
  const amount = toNumber(debt.amount);
  const repaid = repaidAmount(data, debt.id);
  const remaining = amount - repaid;
  const isSettled = remaining <= 0.004;
  const meta = `${debt.debtor} doit à ${debt.creditor}${debt.note ? ` · ${debt.note}` : ""}`;

  return `<li class="list-row" data-id="${escapeHtml(debt.id)}">
    <div class="list-row__main">
      <span class="list-row__title">${escapeHtml(debt.label)}</span>
      <span class="list-row__meta">${escapeHtml(meta)}</span>
    </div>
    <div class="list-row__value">
      ${isSettled ? '<span class="is-positive">soldé</span>' : `reste ${formatEurosPrecise(remaining)}`}
      <span class="list-row__value-detail muted">${formatEurosPrecise(repaid)} / ${formatEurosPrecise(amount)}</span>
    </div>
    <div class="list-row__actions">${editAndDeleteButtons(debt.label)}</div>
    <div class="list-row__bar">${progressBar(percentOf(repaid, amount), { variant: "positive" })}</div>
  </li>`;
}

function repaymentRow(repayment, data) {
  const debt = data.familyDebts.find((item) => item.id === repayment.debtId);
  const meta = [formatDate(repayment.date), repayment.note].filter(Boolean).join(" · ");
  return `<li class="list-row" data-id="${escapeHtml(repayment.id)}">
    <div class="list-row__main">
      <span class="list-row__title">${escapeHtml(debt ? debt.label : "Dette supprimée")}</span>
      <span class="list-row__meta">${escapeHtml(meta)}</span>
    </div>
    <div class="list-row__value is-positive">${formatEurosPrecise(toNumber(repayment.amount))}</div>
    <div class="list-row__actions">${editAndDeleteButtons("le virement")}</div>
  </li>`;
}

function saveDebt(event) {
  event.preventDefault();
  const form = debtForm.form;
  const debt = {
    id: debtForm.editingId ?? createId(),
    label: fieldText(form, "label"),
    debtor: fieldText(form, "debtor"),
    creditor: fieldText(form, "creditor"),
    amount: toNumber(debtForm.field("amount").value),
    note: fieldText(form, "note"),
  };
  const debts = appState.data.familyDebts;
  const index = debts.findIndex((item) => item.id === debt.id);
  if (index >= 0) debts[index] = debt;
  else debts.push(debt);

  showToast(`${index >= 0 ? "Modifié" : "Ajouté"} : ${debt.label}`);
  debtForm.close();
  commitChange();
}

function saveRepayment(event) {
  event.preventDefault();
  const debtId = repaymentForm.field("debtId").value;
  if (!debtId) {
    showToast("Ajoute d'abord une dette");
    return;
  }
  const repayment = {
    id: repaymentForm.editingId ?? createId(),
    debtId,
    date: repaymentForm.field("date").value,
    amount: toNumber(repaymentForm.field("amount").value),
    note: fieldText(repaymentForm.form, "note"),
  };
  const repayments = appState.data.repayments;
  const index = repayments.findIndex((item) => item.id === repayment.id);
  if (index >= 0) repayments[index] = repayment;
  else repayments.push(repayment);

  showToast(index >= 0 ? "Virement modifié" : `Virement de ${formatEurosPrecise(repayment.amount)} ajouté`);
  repaymentForm.close();
  commitChange();
}

function handleDebtClick(event) {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const { data } = appState;
  const index = data.familyDebts.findIndex((debt) => debt.id === button.closest("[data-id]").dataset.id);
  const debt = data.familyDebts[index];
  if (!debt) return;

  if (button.dataset.action === "edit") debtForm.openForEdit(debt.id, debt);

  if (button.dataset.action === "delete") {
    const linkedRepayments = data.repayments.filter((repayment) => repayment.debtId === debt.id);
    if (linkedRepayments.length && !confirm(`Supprimer « ${debt.label} » et ses ${linkedRepayments.length} virement(s) ?`)) return;

    data.familyDebts.splice(index, 1);
    data.repayments = data.repayments.filter((repayment) => repayment.debtId !== debt.id);
    commitChange();
    showToast(`Supprimé : ${debt.label}`, {
      onUndo: () => {
        data.familyDebts.splice(index, 0, debt);
        data.repayments.push(...linkedRepayments);
        commitChange();
      },
    });
  }
}

function handleRepaymentClick(event) {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const repayments = appState.data.repayments;
  const index = repayments.findIndex((repayment) => repayment.id === button.closest("[data-id]").dataset.id);
  const repayment = repayments[index];
  if (!repayment) return;

  if (button.dataset.action === "edit") repaymentForm.openForEdit(repayment.id, repayment);

  if (button.dataset.action === "delete") {
    repayments.splice(index, 1);
    commitChange();
    showToast("Virement supprimé", {
      onUndo: () => {
        repayments.splice(index, 0, repayment);
        commitChange();
      },
    });
  }
}
