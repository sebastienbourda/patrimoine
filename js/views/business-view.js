// Revenus › Auto-entreprise : chiffre d'affaires, bénéfice après URSSAF, projets à venir
// et simulation de leur effet sur les revenus de l'année.

import {
  BUSINESS_RECEIVED_STATUS, BUSINESS_STATUSES, CONTRIBUTION_RATE_PRESETS, MICRO_ENTERPRISE_REVENUE_CAP,
} from "../config.js";
import { contributionRateOf, defaultIncludedStatuses, estimatedProfit, profitOf } from "../core/business.js";
import { appState, commitChange, requestRender } from "../core/store.js";
import { currentMonth, monthLabel } from "../utils/dates.js";
import { byId, fieldText, isEditingInside, setSelectOptions } from "../utils/dom.js";
import { createId } from "../utils/ids.js";
import {
  escapeHtml, formatEuros, formatEurosPrecise, formatPercent, formatSignedEuros, percentOf, pluralize, toNumber,
} from "../utils/format.js";
import { FormPanel } from "../ui/form-panel.js";
import { editAndDeleteButtons } from "../ui/icons.js";
import { showToast } from "../ui/toast.js";

const CUSTOM_RATE = "custom";
const PENDING_STATUSES = Object.keys(BUSINESS_STATUSES).filter((status) => status !== BUSINESS_RECEIVED_STATUS);

/** Statuts non encaissés comptés dans l'estimation : un choix d'affichage, pas une donnée du coffre. */
const includedStatuses = new Set(defaultIncludedStatuses());
let businessForm;

export function getIncludedStatuses() {
  return [...includedStatuses];
}

export function initBusiness() {
  setSelectOptions(byId("business-status"), Object.entries(BUSINESS_STATUSES).map(([value, status]) => ({ value, label: status.label })));
  setSelectOptions(byId("contribution-rate-preset"), [
    ...CONTRIBUTION_RATE_PRESETS.map((preset) => ({ value: String(preset.rate), label: preset.label })),
    { value: CUSTOM_RATE, label: "Autre taux…" },
  ]);

  byId("contribution-rate-preset").addEventListener("change", (event) => {
    const isCustom = event.target.value === CUSTOM_RATE;
    byId("custom-rate-field").hidden = !isCustom;
    if (isCustom) byId("custom-contribution-rate").focus();
    else saveContributionRate(event.target.value);
  });
  byId("custom-contribution-rate").addEventListener("change", (event) => saveContributionRate(event.target.value));

  byId("business-scenario").addEventListener("change", (event) => {
    const status = event.target.dataset.status;
    if (!status) return;
    if (event.target.checked) includedStatuses.add(status);
    else includedStatuses.delete(status);
    requestRender();
  });

  businessForm = new FormPanel("business-form", { onOpen: prepareForm });
  businessForm.form.addEventListener("input", updateProfitHint);
  businessForm.form.addEventListener("submit", saveEntry);
  byId("business-list").addEventListener("click", handleListClick);
}

/**
 * @param data     données du coffre
 * @param year     année affichée
 * @param summary  synthèse de l'année (voir core/income-summary.js)
 */
export function renderBusiness(data, year, summary) {
  const { business } = summary;
  renderContributionRate(business.rate);
  renderStats(business);
  renderScenario(business, summary, year);
  renderList(business.entries, business.rate);
  byId("business-summary").textContent = business.entries.length
    ? `${pluralize(business.entries.length, "entrée")} en ${year}`
    : "";
  updateProfitHint();
}

/* ---------- Taux de cotisations ---------- */

function renderContributionRate(rate) {
  const preset = byId("contribution-rate-preset");
  const customField = byId("custom-rate-field");
  if (isEditingInside(preset.parentElement) || isEditingInside(customField)) return;

  const matchingPreset = CONTRIBUTION_RATE_PRESETS.find((item) => item.rate === rate);
  preset.value = matchingPreset ? String(rate) : CUSTOM_RATE;
  customField.hidden = Boolean(matchingPreset);
  byId("custom-contribution-rate").value = rate;
}

function saveContributionRate(value) {
  const rate = toNumber(value);
  if (rate < 0 || rate >= 100) {
    showToast("Le taux doit être compris entre 0 et 100 %");
    return;
  }
  appState.data.business = { ...appState.data.business, contributionRate: rate };
  commitChange();
  showToast(`Taux de cotisations : ${rate.toLocaleString("fr-FR")} %`);
}

/* ---------- Chiffres de l'année ---------- */

function renderStats(business) {
  const pending = PENDING_STATUSES.reduce((sum, status) => sum + (business.byStatus[status]?.profit ?? 0), 0);
  const capShare = percentOf(business.received.revenue, MICRO_ENTERPRISE_REVENUE_CAP);

  byId("business-stats").innerHTML = `
    <div class="stat"><span class="label">Chiffre d'affaires encaissé</span><strong>${formatEuros(business.received.revenue)}</strong><span class="label">${Math.round(capShare)} % du plafond micro (${formatEuros(MICRO_ENTERPRISE_REVENUE_CAP)})</span></div>
    <div class="stat"><span class="label">Cotisations URSSAF</span><strong>${formatEuros(business.received.contributions)}</strong><span class="label">au taux de ${business.rate.toLocaleString("fr-FR")} %</span></div>
    <div class="stat"><span class="label">Bénéfice encaissé</span><strong class="is-positive">${formatEuros(business.received.profit)}</strong><span class="label">après URSSAF</span></div>
    <div class="stat"><span class="label">À venir</span><strong>${formatEuros(pending)}</strong><span class="label">factures, projets et devis</span></div>`;
}

function renderScenario(business, summary, year) {
  byId("business-scenario").innerHTML = PENDING_STATUSES.map((status) => {
    const totals = business.byStatus[status];
    return `<label class="scenario__option">
      <input type="checkbox" data-status="${status}" ${includedStatuses.has(status) ? "checked" : ""}>
      ${escapeHtml(BUSINESS_STATUSES[status].shortLabel)} · ${formatEuros(totals.profit)}
      <span class="muted">(${pluralize(totals.count, "entrée")})</span>
    </label>`;
  }).join("");

  const pendingCount = PENDING_STATUSES.reduce((count, status) => count + business.byStatus[status].count, 0);
  const impact = byId("business-impact");
  if (pendingCount === 0) {
    impact.textContent = "Ajoute une facture en attente, un projet en cours ou un devis pour voir son effet sur l'année.";
  } else if (business.planned.profit === 0) {
    impact.textContent = "Coche une catégorie pour voir son effet sur l'année.";
  } else {
    const withoutProjects = summary.estimate - business.planned.profit;
    const change = withoutProjects ? (business.planned.profit / withoutProjects) * 100 : 0;
    impact.innerHTML = `Ces projets ajoutent <strong class="is-positive">${formatSignedEuros(business.planned.profit)}</strong> de bénéfice :
      revenus ${year} estimés à <strong>${formatEuros(summary.estimate)}</strong> au lieu de ${formatEuros(withoutProjects)}
      (${formatPercent(change)}).`;
  }
}

function renderList(entries, rate) {
  const sorted = [...entries].sort((a, b) => b.month.localeCompare(a.month));
  byId("business-list").innerHTML = sorted.map((entry) => businessRow(entry, rate)).join("")
    || '<li class="list-empty">Rien cette année.</li>';
}

function businessRow(entry, rate) {
  const profit = profitOf(entry, rate);
  const revenue = toNumber(entry.revenue);
  const isReceived = entry.status === BUSINESS_RECEIVED_STATUS;
  const meta = [
    monthLabel(entry.month),
    entry.person,
    `CA ${formatEurosPrecise(revenue)}`,
    entry.note,
  ].filter(Boolean).join(" · ");
  const markAsPaid = isReceived
    ? ""
    : '<div class="list-row__extra"><button class="text-button" type="button" data-action="mark-paid">Marquer encaissé</button></div>';

  return `<li class="list-row" data-id="${escapeHtml(entry.id)}">
    <div class="list-row__main">
      <span class="tag tag--${escapeHtml(entry.status)}">${escapeHtml(BUSINESS_STATUSES[entry.status]?.shortLabel ?? entry.status)}</span>
      <span class="list-row__title">${escapeHtml(entry.label)}</span>
      <span class="list-row__meta">${escapeHtml(meta)}</span>
    </div>
    ${markAsPaid}
    <div class="list-row__value${isReceived ? " is-positive" : ""}">
      ${formatEurosPrecise(profit)}
      <span class="list-row__value-detail muted">cotisations ${formatEurosPrecise(revenue - profit)}</span>
    </div>
    <div class="list-row__actions">${editAndDeleteButtons(entry.label)}</div>
  </li>`;
}

/* ---------- Formulaire ---------- */

function prepareForm() {
  if (businessForm.isEditing) {
    updateProfitHint();
    return;
  }
  businessForm.field("month").value = currentMonth();
  businessForm.field("status").value = BUSINESS_RECEIVED_STATUS;
  businessForm.field("person").value = appState.data.people[0] ?? "";
  updateProfitHint();
}

/** Bénéfice calculé avec le taux, affiché tant que l'utilisateur n'en saisit pas un lui-même. */
function updateProfitHint() {
  if (!businessForm) return;
  const rate = contributionRateOf(appState.data);
  const revenue = toNumber(businessForm.field("revenue").value);
  const profitInput = businessForm.field("profit");
  const computedProfit = estimatedProfit(revenue, rate);

  profitInput.placeholder = revenue ? `calculé : ${formatEurosPrecise(computedProfit)}` : "calculé";
  byId("business-hint").textContent = revenue
    ? `Cotisations à ${rate.toLocaleString("fr-FR")} % : ${formatEurosPrecise(revenue - (profitInput.value ? toNumber(profitInput.value) : computedProfit))}`
    : "";
}

function saveEntry(event) {
  event.preventDefault();
  const form = businessForm.form;
  const profitText = fieldText(form, "profit");
  const entry = {
    id: businessForm.editingId ?? createId(),
    label: fieldText(form, "label"),
    status: businessForm.field("status").value,
    month: businessForm.field("month").value,
    revenue: toNumber(businessForm.field("revenue").value),
    profit: profitText === "" ? null : toNumber(profitText),
    person: businessForm.field("person").value,
    note: fieldText(form, "note"),
  };

  const entries = appState.data.businessIncome;
  const index = entries.findIndex((item) => item.id === entry.id);
  if (index >= 0) entries[index] = entry;
  else entries.push(entry);

  showToast(`${index >= 0 ? "Modifié" : "Ajouté"} : ${entry.label}`);
  businessForm.close();
  commitChange();
}

function handleListClick(event) {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const entries = appState.data.businessIncome;
  const index = entries.findIndex((entry) => entry.id === button.closest("[data-id]").dataset.id);
  const entry = entries[index];
  if (!entry) return;

  if (button.dataset.action === "edit") {
    businessForm.openForEdit(entry.id, { ...entry, profit: entry.profit ?? "" });
  }

  if (button.dataset.action === "mark-paid") {
    const previousStatus = entry.status;
    entry.status = BUSINESS_RECEIVED_STATUS;
    commitChange();
    showToast(`${entry.label} : encaissé`, {
      onUndo: () => {
        entry.status = previousStatus;
        commitChange();
      },
    });
  }

  if (button.dataset.action === "delete") {
    entries.splice(index, 1);
    commitChange();
    showToast(`Supprimé : ${entry.label}`, {
      onUndo: () => {
        entries.splice(index, 0, entry);
        commitChange();
      },
    });
  }
}
