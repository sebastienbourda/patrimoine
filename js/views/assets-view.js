// Relevés › Épargne et autres actifs, crédits, membres du foyer.

import { ASSET_CATEGORIES, HOUSEHOLD_VIEW, SHARED_OWNER } from "../config.js";
import { appState, commitChange } from "../core/store.js";
import { formatDate, todayIso } from "../utils/dates.js";
import { byId, fieldText, isEditingInside, setSelectOptions } from "../utils/dom.js";
import { createId } from "../utils/ids.js";
import { escapeHtml, formatEuros, formatEurosPrecise, toNumber } from "../utils/format.js";
import { FormPanel } from "../ui/form-panel.js";
import { editAndDeleteButtons } from "../ui/icons.js";
import { showToast } from "../ui/toast.js";

/**
 * Les actifs et les crédits se gèrent de la même façon ; seule la propriété
 * qui porte le montant change (`value` pour un actif, `balance` pour un crédit).
 */
const COLLECTIONS = {
  assets: { formId: "asset-form", listId: "assets-list", totalId: "assets-total", amountField: "value", isLiability: false },
  debts: { formId: "debt-form", listId: "debts-list", totalId: "debts-total", amountField: "balance", isLiability: true },
};

const formPanels = {};

export function initAssets() {
  setSelectOptions(byId("asset-category"), ASSET_CATEGORIES);

  for (const [collectionName, collection] of Object.entries(COLLECTIONS)) {
    const panel = new FormPanel(collection.formId);
    formPanels[collectionName] = panel;
    panel.form.addEventListener("submit", (event) => saveItem(event, collectionName));
    byId(collection.listId).addEventListener("click", (event) => handleListClick(event, collectionName));
  }

  byId("household-form").addEventListener("submit", saveHousehold);
}

export function renderAssets(model) {
  const { data, portfolio, shareOfOwner } = model;

  // Les espèces des comptes-titres apparaissent avec l'épargne, en lecture seule.
  const cashRows = portfolio.trackedCash.map((cash) => `<li class="list-row">
    <div class="list-row__main">
      <span class="list-row__title">Espèces ${escapeHtml(cash.account)}</span>
      <span class="list-row__meta">Liquidités · calculé depuis le journal</span>
    </div>
    <div class="list-row__value">${formatEurosPrecise(cash.value)}</div>
  </li>`);
  const cashTotal = portfolio.trackedCash.reduce((sum, cash) => sum + cash.value, 0);

  renderCollection("assets", data.assets, shareOfOwner, { extraRows: cashRows, extraTotal: cashTotal });
  renderCollection("debts", data.debts, shareOfOwner);

  const householdInput = byId("household-form").elements.namedItem("people");
  if (!isEditingInside(byId("household-form"))) householdInput.value = data.people.join(", ");
}

function renderCollection(collectionName, items, shareOfOwner, { extraRows = [], extraTotal = 0 } = {}) {
  const { listId, totalId, amountField, isLiability } = COLLECTIONS[collectionName];
  const visibleItems = items
    .filter((item) => shareOfOwner(item.owner) > 0)
    .sort((a, b) => toNumber(b[amountField]) - toNumber(a[amountField]));
  const total = extraTotal + visibleItems.reduce((sum, item) => sum + toNumber(item[amountField]) * shareOfOwner(item.owner), 0);
  const sign = isLiability ? "−" : "";

  byId(totalId).textContent = visibleItems.length || extraRows.length ? `${sign}${formatEuros(total)}` : "";
  byId(listId).innerHTML = [
    ...extraRows,
    ...visibleItems.map((item) => {
      const meta = [item.owner, item.institution, item.category, item.note, item.updatedOn ? `maj ${formatDate(item.updatedOn)}` : ""]
        .filter(Boolean).join(" · ");
      return `<li class="list-row" data-id="${escapeHtml(item.id)}">
        <div class="list-row__main">
          <span class="list-row__title">${escapeHtml(item.name)}</span>
          <span class="list-row__meta">${escapeHtml(meta)}</span>
        </div>
        <div class="list-row__value">${sign}${formatEuros(toNumber(item[amountField]))}</div>
        <div class="list-row__actions">${editAndDeleteButtons(item.name)}</div>
      </li>`;
    }),
  ].join("") || '<li class="list-empty">Rien pour l\'instant.</li>';
}

function saveItem(event, collectionName) {
  event.preventDefault();
  const { amountField } = COLLECTIONS[collectionName];
  const panel = formPanels[collectionName];
  const form = panel.form;
  const items = appState.data[collectionName];
  const existing = items.find((item) => item.id === panel.editingId);

  const item = {
    ...existing,
    id: panel.editingId ?? createId(),
    name: fieldText(form, "name"),
    owner: panel.field("owner").value,
    institution: fieldText(form, "institution"),
    [amountField]: toNumber(panel.field(amountField).value),
    note: fieldText(form, "note"),
    updatedOn: todayIso(),
  };
  if (panel.field("category")) item.category = panel.field("category").value;

  if (existing) items[items.indexOf(existing)] = item;
  else items.push(item);

  showToast(`${existing ? "Modifié" : "Ajouté"} : ${item.name}`);
  panel.close();
  commitChange();
}

function handleListClick(event, collectionName) {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const items = appState.data[collectionName];
  const index = items.findIndex((item) => item.id === button.closest("[data-id]").dataset.id);
  const item = items[index];
  if (!item) return;

  if (button.dataset.action === "edit") formPanels[collectionName].openForEdit(item.id, item);

  if (button.dataset.action === "delete") {
    items.splice(index, 1);
    commitChange();
    showToast(`Supprimé : ${item.name}`, {
      onUndo: () => {
        items.splice(index, 0, item);
        commitChange();
      },
    });
  }
}

/* ---------- Foyer ---------- */

function saveHousehold(event) {
  event.preventDefault();
  const typedNames = event.target.elements.namedItem("people").value.split(",").map((name) => name.trim());
  const people = [...new Set(typedNames)].filter((name) => name && name !== SHARED_OWNER && name !== HOUSEHOLD_VIEW);
  if (people.length === 0) {
    showToast("Indique au moins une personne");
    return;
  }

  // Même nombre de personnes : on considère que ce sont des renommages, dans l'ordre.
  if (people.length === appState.data.people.length) renamePeople(appState.data.people, people);

  appState.data.people = people;
  if (appState.viewer !== HOUSEHOLD_VIEW && !people.includes(appState.viewer)) appState.viewer = HOUSEHOLD_VIEW;
  commitChange();
  showToast("Foyer enregistré");
}

function renamePeople(oldNames, newNames) {
  const newNameOf = Object.fromEntries(oldNames.map((name, index) => [name, newNames[index]]));
  const rename = (name) => newNameOf[name] ?? name;
  const { data } = appState;

  for (const item of [...data.accounts, ...data.assets, ...data.debts]) item.owner = rename(item.owner);
  for (const entry of data.income) entry.person = rename(entry.person);
  for (const debt of data.familyDebts) {
    debt.debtor = rename(debt.debtor);
    debt.creditor = rename(debt.creditor);
  }
  appState.viewer = rename(appState.viewer);
}
