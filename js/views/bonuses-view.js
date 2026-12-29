// Revenus › Primes et intéressement : versements hors bulletin de paie,
// versés sur le compte ou placés, et ceux attendus d'après l'an passé.

import { BONUS_DESTINATIONS, BONUS_TYPES } from "../config.js";
import { appState, commitChange } from "../core/store.js";
import { currentMonth, monthLabel } from "../utils/dates.js";
import { byId, fieldText, setSelectOptions } from "../utils/dom.js";
import { createId } from "../utils/ids.js";
import { escapeHtml, formatEuros, formatEurosPrecise, pluralize, toNumber } from "../utils/format.js";
import { FormPanel } from "../ui/form-panel.js";
import { editAndDeleteButtons } from "../ui/icons.js";
import { showToast } from "../ui/toast.js";

const DEFAULT_TYPE = "quarterly";
const DEFAULT_DESTINATION = "paid";

let bonusForm;
/** Derniers choix, reproposés à l'ajout suivant. */
let lastChoice = { type: DEFAULT_TYPE, destination: DEFAULT_DESTINATION };

const typeLabel = (type) => BONUS_TYPES[type]?.label ?? BONUS_TYPES.other.label;
const destinationLabel = (destination) => BONUS_DESTINATIONS[destination]?.shortLabel ?? BONUS_DESTINATIONS.paid.shortLabel;

export function initBonuses() {
  setSelectOptions(byId("bonus-type"), Object.entries(BONUS_TYPES).map(([value, type]) => ({ value, label: type.label })));
  setSelectOptions(byId("bonus-destination"), Object.entries(BONUS_DESTINATIONS)
    .map(([value, destination]) => ({ value, label: destination.label })));

  bonusForm = new FormPanel("bonus-form", { editLabel: "Enregistrer la prime", onOpen: prepareForm });
  bonusForm.form.addEventListener("submit", saveBonus);
  byId("bonus-list").addEventListener("click", handleListClick);
}

/**
 * @param summary  synthèse de l'année (voir core/income-summary.js)
 */
export function renderBonuses(data, year, summary) {
  const { bonuses } = summary;
  byId("bonus-summary").textContent = bonuses.entries.length
    ? `${pluralize(bonuses.entries.length, "versement")} en ${year}`
    : "";

  byId("bonus-stats").innerHTML = `
    <div class="stat"><span class="label">Perçu en ${year}</span><strong>${formatEuros(bonuses.actual.total)}</strong><span class="label">${pluralize(bonuses.actual.count, "versement")}</span></div>
    <div class="stat"><span class="label">Versé sur le compte</span><strong>${formatEuros(bonuses.actual.paid)}</strong><span class="label">disponible, imposable</span></div>
    <div class="stat"><span class="label">Placé</span><strong class="is-positive">${formatEuros(bonuses.actual.invested)}</strong><span class="label">PEE, PER…</span></div>
    <div class="stat"><span class="label">Attendu d'ici la fin de l'année</span><strong>${formatEuros(bonuses.forecast.total)}</strong><span class="label">d'après ${Number(year) - 1}</span></div>`;

  const rows = [...bonuses.entries, ...bonuses.forecasts]
    .sort((a, b) => b.month.localeCompare(a.month) || Number(a.isForecast) - Number(b.isForecast));
  byId("bonus-list").innerHTML = rows.map(bonusRow).join("")
    || '<li class="list-empty">Aucune prime saisie cette année ni l\'an passé.</li>';
}

function bonusRow(bonus) {
  const meta = [monthLabel(bonus.month), bonus.person, bonus.isForecast ? "à venir, d'après l'an passé" : bonus.note]
    .filter(Boolean).join(" · ");
  const isInvested = bonus.destination === "invested";
  const actions = bonus.isForecast
    ? `<button class="text-button" type="button" data-action="confirm">Saisir</button>`
    : editAndDeleteButtons(typeLabel(bonus.type));

  return `<li class="list-row${bonus.isForecast ? " is-forecast" : ""}" data-id="${escapeHtml(bonus.id)}">
    <div class="list-row__main">
      <span class="tag${isInvested ? " tag--paid" : ""}">${escapeHtml(destinationLabel(bonus.destination))}</span>
      <span class="list-row__title">${escapeHtml(typeLabel(bonus.type))}</span>
      <span class="list-row__meta">${escapeHtml(meta)}</span>
    </div>
    <div class="list-row__value${bonus.isForecast ? " is-estimated" : ""}">${bonus.isForecast ? "≈ " : ""}${formatEurosPrecise(bonus.amount)}</div>
    <div class="list-row__actions">${actions}</div>
  </li>`;
}

/* ---------- Formulaire ---------- */

function prepareForm() {
  if (bonusForm.isEditing) return;
  bonusForm.field("type").value = lastChoice.type;
  bonusForm.field("destination").value = lastChoice.destination;
  bonusForm.field("month").value ||= currentMonth();
  bonusForm.field("person").value ||= appState.data.people[0] ?? "";
}

function saveBonus(event) {
  event.preventDefault();
  const form = bonusForm.form;
  const bonus = {
    id: bonusForm.editingId ?? createId(),
    type: bonusForm.field("type").value,
    month: bonusForm.field("month").value,
    person: bonusForm.field("person").value,
    amount: toNumber(bonusForm.field("amount").value),
    destination: bonusForm.field("destination").value,
    note: fieldText(form, "note"),
  };

  const bonuses = appState.data.bonuses;
  const index = bonuses.findIndex((item) => item.id === bonus.id);
  if (index >= 0) bonuses[index] = bonus;
  else bonuses.push(bonus);

  lastChoice = { type: bonus.type, destination: bonus.destination };
  showToast(`${typeLabel(bonus.type)} de ${monthLabel(bonus.month)} : ${index >= 0 ? "modifiée" : "ajoutée"}`);
  bonusForm.close();
  commitChange();
}

function handleListClick(event) {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const id = button.closest("[data-id]").dataset.id;

  // Prime attendue : le formulaire s'ouvre prérempli, à confirmer avec le vrai montant
  if (button.dataset.action === "confirm") {
    const expected = appState.data.bonuses.find((bonus) => `forecast-${bonus.id}` === id);
    if (!expected) return;
    bonusForm.openForCreate();
    bonusForm.field("type").value = expected.type;
    bonusForm.field("month").value = `${Number(expected.month.slice(0, 4)) + 1}${expected.month.slice(4)}`;
    bonusForm.field("person").value = expected.person;
    bonusForm.field("amount").value = expected.amount;
    bonusForm.field("destination").value = expected.destination;
    bonusForm.form.scrollIntoView({ block: "center", behavior: "smooth" });
    return;
  }

  const bonuses = appState.data.bonuses;
  const index = bonuses.findIndex((bonus) => bonus.id === id);
  const bonus = bonuses[index];
  if (!bonus) return;

  if (button.dataset.action === "edit") bonusForm.openForEdit(bonus.id, bonus);

  if (button.dataset.action === "delete") {
    bonuses.splice(index, 1);
    commitChange();
    showToast(`Supprimé : ${typeLabel(bonus.type)} de ${monthLabel(bonus.month)}`, {
      onUndo: () => {
        bonuses.splice(index, 0, bonus);
        commitChange();
      },
    });
  }
}
