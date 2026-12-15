// Bourse › Journal : saisie et liste des opérations (achats, ventes, dividendes, versements…).

import {
  BASE_CURRENCY, CURRENCY_SYMBOLS, MAX_TRANSACTIONS_DISPLAYED, REQUIRED_TRANSACTION_FIELDS,
  SECTOR_SUGGESTIONS, TRANSACTION_TYPES,
} from "../config.js";
import { buildModel } from "../core/model.js";
import { cashEffectInEuros, exchangeRateOf } from "../core/portfolio.js";
import { securityKey } from "../core/schema.js";
import { appState, commitChange, requestRender } from "../core/store.js";
import { formatDate, todayIso } from "../utils/dates.js";
import { byId, fieldText, setSelectOptions, setSuggestions } from "../utils/dom.js";
import { createId } from "../utils/ids.js";
import {
  escapeHtml, formatEurosPrecise, formatMoney, formatQuantity, formatRate, formatSignedEuros,
  pluralize, toNumber, trendClass,
} from "../utils/format.js";
import { FormPanel } from "../ui/form-panel.js";
import { editAndDeleteButtons } from "../ui/icons.js";
import { showToast } from "../ui/toast.js";

const ALL_TYPES = "";
/** Tolérance d'arrondi pour comparer des quantités. */
const QUANTITY_TOLERANCE = 1e-9;

let transactionForm;

export function initJournal() {
  transactionForm = new FormPanel("transaction-form", { onOpen: prepareForm });
  const form = transactionForm.form;

  setSelectOptions(byId("transaction-type"), Object.entries(TRANSACTION_TYPES).map(([value, type]) => ({ value, label: type.label })));
  setSelectOptions(byId("transactions-type-filter"), [
    { value: ALL_TYPES, label: "Tous les types" },
    ...Object.entries(TRANSACTION_TYPES).map(([value, type]) => ({ value, label: type.label })),
  ]);
  setSuggestions(byId("sector-suggestions"), SECTOR_SUGGESTIONS);

  transactionForm.field("type").addEventListener("change", updateFormFields);
  transactionForm.field("currency").addEventListener("change", () => {
    prefillExchangeRate();
    updateFormFields();
  });
  transactionForm.field("security").addEventListener("change", useKnownCurrencyOfSecurity);
  form.addEventListener("input", updateAmountHint);
  form.addEventListener("submit", saveTransaction);

  byId("transactions-search").addEventListener("input", requestRender);
  byId("transactions-type-filter").addEventListener("change", requestRender);
  byId("transactions-list").addEventListener("click", handleListClick);
}

export function renderJournal({ data, portfolio }) {
  setSelectOptions(transactionForm.field("account"), data.accounts.map((account) => account.name));
  setSuggestions(byId("security-suggestions"), portfolio.securityNames);

  const search = byId("transactions-search").value.trim().toLowerCase();
  const typeFilter = byId("transactions-type-filter").value;
  const matches = [...portfolio.transactions].reverse().filter((transaction) =>
    (typeFilter === ALL_TYPES || transaction.type === typeFilter)
    && (!search || [transaction.security, transaction.account, transaction.note].join(" ").toLowerCase().includes(search)));

  byId("transactions-count").textContent = data.transactions.length ? pluralize(data.transactions.length, "opération") : "";
  byId("transactions-list").innerHTML = matches.length
    ? matches.slice(0, MAX_TRANSACTIONS_DISPLAYED).map(transactionRow).join("")
      + (matches.length > MAX_TRANSACTIONS_DISPLAYED
        ? `<li class="list-empty">${MAX_TRANSACTIONS_DISPLAYED} opérations affichées : filtre pour voir les autres.</li>`
        : "")
    : '<li class="list-empty">Aucune opération.</li>';
}

function transactionRow(transaction) {
  const currency = transaction.currency || BASE_CURRENCY;
  const isForeign = currency !== BASE_CURRENCY;
  const quantity = toNumber(transaction.quantity);
  const unitPrice = toNumber(transaction.unitPrice);
  const fees = toNumber(transaction.fees);
  const amount = toNumber(transaction.amount);
  const cashEffect = cashEffectInEuros(transaction);

  let details = "";
  if (transaction.type === "buy" || transaction.type === "sell") {
    details = `${formatQuantity(quantity)} × ${formatMoney(unitPrice, currency)}${fees ? ` + ${formatMoney(fees, currency)} de frais` : ""}`;
  } else if (isForeign && amount) {
    details = formatMoney(amount, currency);
  }
  if (isForeign) details += ` · 1 € = ${formatRate(exchangeRateOf(transaction))} ${currency}`;

  const meta = [
    formatDate(transaction.date),
    transaction.account,
    details,
    transaction.security ? transaction.note : "",
  ].filter(Boolean).join(" · ");

  return `<li class="list-row" data-id="${escapeHtml(transaction.id)}">
    <div class="list-row__main">
      <span class="tag tag--${transaction.type}">${escapeHtml(TRANSACTION_TYPES[transaction.type]?.label ?? transaction.type)}</span>
      <span class="list-row__title">${escapeHtml(transaction.security || transaction.note || "")}</span>
      <span class="list-row__meta">${escapeHtml(meta)}</span>
    </div>
    <div class="list-row__value ${trendClass(cashEffect)}">${formatSignedEuros(cashEffect, { precise: true })}</div>
    <div class="list-row__actions">${editAndDeleteButtons("l'opération")}</div>
  </li>`;
}

/* ---------- Formulaire ---------- */

/** À l'ouverture : valeurs par défaut pour une nouvelle opération, champs adaptés au type. */
function prepareForm() {
  if (!transactionForm.isEditing) {
    transactionForm.field("date").value = todayIso();
    transactionForm.field("account").value = appState.data.accounts[0]?.name ?? "";
  }
  updateFormFields();
}

function selectedType() {
  return TRANSACTION_TYPES[transactionForm.field("type").value];
}

function selectedCurrency() {
  return selectedType().fields.includes("currency") ? transactionForm.field("currency").value : BASE_CURRENCY;
}

/** Affiche les champs utiles pour le type d'opération et la devise choisis. */
function updateFormFields() {
  const visibleFields = selectedType().fields;
  const currency = selectedCurrency();

  for (const label of transactionForm.form.querySelectorAll("[data-transaction-field]")) {
    const name = label.dataset.transactionField;
    const isVisible = visibleFields.includes(name) && !(name === "exchangeRate" && currency === BASE_CURRENCY);
    label.hidden = !isVisible;
    label.querySelector("input, select").required = isVisible && REQUIRED_TRANSACTION_FIELDS.includes(name);
  }
  for (const symbol of transactionForm.form.querySelectorAll("[data-currency-symbol]")) {
    symbol.textContent = CURRENCY_SYMBOLS[currency] || currency;
  }
  updateAmountHint();
}

/** Montant débité ou crédité, affiché pendant la saisie d'un achat ou d'une vente. */
function updateAmountHint() {
  const type = transactionForm.field("type").value;
  const quantity = toNumber(transactionForm.field("quantity").value);
  const unitPrice = toNumber(transactionForm.field("unitPrice").value);
  const fees = toNumber(transactionForm.field("fees").value);
  const currency = selectedCurrency();
  const rate = currency === BASE_CURRENCY ? 1 : toNumber(transactionForm.field("exchangeRate").value);
  const hint = byId("transaction-hint");

  if (!(type === "buy" || type === "sell") || !quantity || !unitPrice) {
    hint.textContent = "";
    return;
  }
  const total = type === "buy" ? quantity * unitPrice + fees : quantity * unitPrice - fees;
  const inEuros = currency !== BASE_CURRENCY && rate ? ` ≈ ${formatEurosPrecise(total / rate)}` : "";
  hint.textContent = `Montant ${type === "buy" ? "débité" : "crédité"} : ${formatMoney(total, currency)}${inEuros}`;
}

/** Propose le taux du jour connu pour la devise choisie. */
function prefillExchangeRate() {
  const currency = transactionForm.field("currency").value;
  const rateInput = transactionForm.field("exchangeRate");
  if (currency === BASE_CURRENCY || rateInput.value) return;
  const rate = buildModel().portfolio.rateOf(currency);
  if (rate !== 1) rateInput.value = Number(rate.toFixed(4));
}

/** Un titre déjà connu reprend sa devise. */
function useKnownCurrencyOfSecurity() {
  if (transactionForm.isEditing) return;
  const knownCurrency = appState.data.securities[securityKey(transactionForm.field("security").value)]?.currency;
  if (!knownCurrency || knownCurrency === transactionForm.field("currency").value) return;
  transactionForm.field("currency").value = knownCurrency;
  transactionForm.field("exchangeRate").value = "";
  prefillExchangeRate();
  updateFormFields();
}

function saveTransaction(event) {
  event.preventDefault();
  const transaction = readTransactionFromForm();
  if (!transaction) return;

  const { data } = appState;
  const key = securityKey(transaction.security);
  if (transaction.type === "buy") {
    const sector = fieldText(transactionForm.form, "sector");
    data.securities[key] = {
      ...data.securities[key],
      currency: transaction.currency || BASE_CURRENCY,
      ...(sector ? { sector } : {}),
    };
    // Premier achat d'un titre : son prix sert de cours en attendant la mise à jour.
    if (transaction.unitPrice && !data.prices[key]) {
      data.prices[key] = { price: transaction.unitPrice, date: transaction.date };
    }
  }

  const index = data.transactions.findIndex((item) => item.id === transaction.id);
  if (index >= 0) data.transactions[index] = transaction;
  else data.transactions.push(transaction);

  const label = TRANSACTION_TYPES[transaction.type].label;
  showToast(`${index >= 0 ? "Modifié" : "Ajouté"} : ${label}${transaction.security ? ` ${transaction.security}` : ""}`);
  transactionForm.close();
  commitChange();
}

/** Lit le formulaire ; renvoie null (avec un message) si la saisie est incohérente. */
function readTransactionFromForm() {
  const form = transactionForm.form;
  const type = transactionForm.field("type").value;
  const transaction = {
    id: transactionForm.editingId ?? createId(),
    type,
    date: transactionForm.field("date").value,
    account: transactionForm.field("account").value,
    note: fieldText(form, "note"),
  };

  for (const name of TRANSACTION_TYPES[type].fields) {
    if (name === "sector") continue;
    if (name === "security" || name === "currency") transaction[name] = fieldText(form, name);
    else transaction[name] = toNumber(transactionForm.field(name).value);
  }

  if (!transaction.currency || transaction.currency === BASE_CURRENCY) {
    delete transaction.currency;
    delete transaction.exchangeRate;
  } else if (!(transaction.exchangeRate > 0)) {
    showToast("Indique le taux de change du jour de l'opération");
    return null;
  }

  if (type === "sell" && !hasEnoughToSell(transaction)) return null;
  return transaction;
}

/** Une vente ne peut pas dépasser la quantité détenue sur le compte. */
function hasEnoughToSell(sale) {
  const held = buildModel().portfolio.positions
    .find((position) => position.account === sale.account && position.securityKey === securityKey(sale.security));
  // En modification, la quantité de la vente d'origine redevient disponible.
  const original = appState.data.transactions.find((item) => item.id === transactionForm.editingId);
  const releasedByEdit = original?.type === "sell" && securityKey(original.security) === securityKey(sale.security)
    ? toNumber(original.quantity)
    : 0;
  const available = (held?.quantity ?? 0) + releasedByEdit;

  if (available <= 0 || sale.quantity > available + QUANTITY_TOLERANCE) {
    showToast(`Tu ne détiens que ${formatQuantity(available)} ${sale.security} sur ${sale.account}`);
    return false;
  }
  return true;
}

/* ---------- Liste ---------- */

function handleListClick(event) {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const { data } = appState;
  const id = button.closest("[data-id]").dataset.id;
  const index = data.transactions.findIndex((transaction) => transaction.id === id);
  const transaction = data.transactions[index];
  if (!transaction) return;

  if (button.dataset.action === "edit") {
    transactionForm.openForEdit(id, {
      ...transaction,
      currency: transaction.currency || BASE_CURRENCY,
      sector: data.securities[securityKey(transaction.security)]?.sector ?? "",
    });
  }

  if (button.dataset.action === "delete") {
    data.transactions.splice(index, 1);
    commitChange();
    showToast("Opération supprimée", {
      onUndo: () => {
        data.transactions.splice(index, 0, transaction);
        commitChange();
      },
    });
  }
}
