// Bourse › Comptes : PEA, comptes-titres… avec leur valeur et leurs espèces.

import { appState, commitChange } from "../core/store.js";
import { byId, fieldText } from "../utils/dom.js";
import { createId } from "../utils/ids.js";
import {
  escapeHtml, formatEuros, formatEurosPrecise, formatPercent, formatSignedEuros, pluralize, trendClass,
} from "../utils/format.js";
import { FormPanel } from "../ui/form-panel.js";
import { editAndDeleteButtons } from "../ui/icons.js";
import { showToast } from "../ui/toast.js";

let accountForm;

export function initAccounts() {
  accountForm = new FormPanel("account-form");
  accountForm.form.addEventListener("submit", saveAccount);

  byId("accounts-list").addEventListener("click", (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const account = appState.data.accounts.find((item) => item.id === button.closest("[data-id]").dataset.id);
    if (!account) return;
    if (button.dataset.action === "edit") accountForm.openForEdit(account.id, account);
    if (button.dataset.action === "delete") deleteAccount(account);
  });
}

export function renderAccounts({ data, portfolio, shareOfOwner }) {
  byId("accounts-count").textContent = pluralize(data.accounts.length, "compte");
  byId("accounts-list").innerHTML = data.accounts
    .filter((account) => shareOfOwner(account.owner) > 0)
    .map((account) => accountRow(account, data, portfolio))
    .join("");
}

function accountRow(account, data, portfolio) {
  const positions = portfolio.positions.filter((position) => position.account === account.name);
  const positionsValue = positions.reduce((sum, position) => sum + position.value, 0);
  const cost = positions.reduce((sum, position) => sum + position.cost, 0);
  const gain = positionsValue - cost;
  const cash = portfolio.accounts[account.name];
  const hasTrackedCash = Boolean(cash?.isCashTracked);
  const transactionCount = data.transactions.filter((transaction) => transaction.account === account.name).length;

  const meta = [
    account.type,
    account.owner,
    positions.length ? pluralize(positions.length, "ligne") : "aucune ligne",
    hasTrackedCash ? `espèces ${formatEurosPrecise(cash.cash)}` : "",
    pluralize(transactionCount, "opération"),
  ].filter(Boolean).join(" · ");

  const gainDetail = positions.length
    ? `<span class="list-row__value-detail ${trendClass(gain)}">${formatSignedEuros(gain)}${cost ? ` · ${formatPercent((gain / cost) * 100)}` : ""}</span>`
    : "";

  return `<li class="list-row" data-id="${escapeHtml(account.id)}">
    <div class="list-row__main">
      <span class="list-row__title">${escapeHtml(account.name)}</span>
      <span class="list-row__meta">${escapeHtml(meta)}</span>
    </div>
    <div class="list-row__value">${formatEuros(positionsValue + (hasTrackedCash ? cash.cash : 0))}${gainDetail}</div>
    <div class="list-row__actions">${editAndDeleteButtons(account.name)}</div>
  </li>`;
}

function saveAccount(event) {
  event.preventDefault();
  const { data } = appState;
  const form = accountForm.form;
  const name = fieldText(form, "name");
  const type = accountForm.field("type").value;
  const owner = accountForm.field("owner").value;
  const account = data.accounts.find((item) => item.id === accountForm.editingId);

  const nameTaken = data.accounts.some((item) => item !== account && item.name.toLowerCase() === name.toLowerCase());
  if (nameTaken) {
    showToast("Un compte porte déjà ce nom");
    return;
  }

  if (account) {
    renameAccountInTransactions(account.name, name);
    Object.assign(account, { name, type, owner });
    showToast(`Compte modifié : ${name}`);
  } else {
    data.accounts.push({ id: createId(), name, type, owner });
    showToast(`Compte ajouté : ${name}`);
  }
  accountForm.close();
  commitChange();
}

function renameAccountInTransactions(oldName, newName) {
  if (oldName === newName) return;
  for (const transaction of appState.data.transactions) {
    if (transaction.account === oldName) transaction.account = newName;
  }
}

function deleteAccount(account) {
  const { data } = appState;
  const transactionCount = data.transactions.filter((transaction) => transaction.account === account.name).length;
  if (transactionCount > 0) {
    showToast(`Impossible : ${pluralize(transactionCount, "opération")} sur ${account.name}`);
    return;
  }
  if (data.accounts.length < 2) {
    showToast("Garde au moins un compte");
    return;
  }

  const index = data.accounts.indexOf(account);
  data.accounts.splice(index, 1);
  commitChange();
  showToast(`Compte supprimé : ${account.name}`, {
    onUndo: () => {
      data.accounts.splice(index, 0, account);
      commitChange();
    },
  });
}
