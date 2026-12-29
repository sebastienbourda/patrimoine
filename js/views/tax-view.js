// Revenus › Impôt sur le revenu : solde estimé, chiffres clés, détail du calcul,
// situation du foyer et hypothèses (10 % ou frais réels, primes placées, régime de l'auto-entreprise).

import { compareTaxScenarios, expensesOf } from "../core/tax.js";
import { appState, commitChange } from "../core/store.js";
import { byId } from "../utils/dom.js";
import { escapeHtml, formatEuros, formatSignedEuros, toNumber } from "../utils/format.js";
import { initTaxRules, renderTaxRules } from "./tax-rules-view.js";

const NUMBER_FIELDS = new Set(["children", "retirementSavings", "donations", "taxCredits", "advancePayments"]);
const EXPENSE_NUMBER_FIELDS = new Set([
  "vehiclePower", "commuteDistance", "workDays", "otherKilometers", "mealCount", "employerMealShare", "otherExpenses",
]);

/** Barèmes kilométriques de l'année affichée (ils peuvent être modifiés). */
let mileageScales = {};

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const percent = (ratio) => `${(ratio * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;

export function initTax() {
  initTaxRules();
  byId("tax-household").addEventListener("change", (event) => {
    const name = event.target.dataset.taxSetting;
    if (!name) return;
    const value = NUMBER_FIELDS.has(name) ? toNumber(event.target.value) : event.target.value;
    appState.data.taxSettings = { ...appState.data.taxSettings, [name]: value };
    commitChange();
  });

  byId("tax-expenses").addEventListener("change", (event) => {
    const card = event.target.closest("[data-person]");
    const name = event.target.dataset.expense;
    if (!card || !name) return;
    updatePersonExpenses(card.dataset.person, name, event.target);
  });

  // Une fois ouvert ou fermé à la main, le volet « Hypothèse frais réels » garde son état
  byId("tax-expenses").addEventListener("toggle", (event) => {
    if (event.target.matches?.(".tax-person__actual")) event.target.dataset.touched = "true";
  }, true);
}

function updatePersonExpenses(person, name, input) {
  const settings = appState.data.taxSettings;
  const current = settings.expenses?.[person] ?? {};
  let value;
  if (input.type === "checkbox") value = input.checked;
  else if (name === "mealCost") value = input.value.trim() === "" ? null : toNumber(input.value);
  else if (EXPENSE_NUMBER_FIELDS.has(name)) value = toNumber(input.value);
  else value = input.value;

  const next = { ...current, [name]: value };
  // Puissance proposée par défaut quand on change de type de véhicule
  if (name === "vehicleType") next.vehiclePower = Number(Object.keys(mileageScales[value].powers)[0]);
  appState.data.taxSettings = { ...settings, expenses: { ...settings.expenses, [person]: next } };
  commitChange();
}

/* ---------- Affichage ---------- */

export function renderTax(data, year, includedStatuses) {
  const comparison = compareTaxScenarios(data, year, { includedStatuses });
  const { base } = comparison;
  mileageScales = base.rules.mileage.scales;

  byId("tax-year-label").textContent = `revenus ${year}`;
  renderBalance(base);
  renderStats(base);
  renderInsights(comparison);
  renderSteps(base);
  renderHousehold(base.settings);
  renderExpenseCards(data, comparison);
  renderTaxRules(year, base);
}

function renderBalance(result) {
  const nextYear = Number(result.year) + 1;
  const balance = byId("tax-balance");
  const toPay = result.balance > 0.5;
  const refund = result.balance < -0.5;

  byId("tax-balance-label").textContent = toPay
    ? `À payer à partir de septembre ${nextYear}`
    : refund ? `Remboursement attendu l'été ${nextYear}` : `Solde en septembre ${nextYear}`;
  balance.textContent = formatEuros(Math.abs(result.balance));
  balance.classList.toggle("is-negative", toPay);
  balance.classList.toggle("is-positive", refund);

  const prepaid = result.withholding.estimatedTotal + result.advancePayments + result.microEnterprise.flatTax;
  byId("tax-balance-details").textContent = result.withholding.isComplete || result.advancePayments
    ? `Impôt estimé ${formatEuros(result.totalTax)} − déjà prélevé ou prévu ${formatEuros(prepaid)}`
    : `Impôt estimé ${formatEuros(result.totalTax)} : saisis l'impôt prélevé sur tes bulletins pour calculer le solde.`;
}

function renderStats(result) {
  const { withholding } = result;
  byId("tax-stats").innerHTML = `
    <div class="stat">
      <span class="label">Impôt estimé</span>
      <strong>${formatEuros(result.totalTax)}</strong>
      <span class="label">${result.microEnterprise.flatTax ? `dont ${formatEuros(result.microEnterprise.flatTax)} de versement libératoire` : `${formatEuros(result.totalTax / 12)} par mois`}</span>
    </div>
    <div class="stat">
      <span class="label">Tranche marginale</span>
      <strong>${result.bareme.marginalRate} %</strong>
      <span class="label">${result.bareme.shares.toLocaleString("fr-FR")} parts · ${formatEuros(result.bareme.quotient)} par part</span>
    </div>
    <div class="stat">
      <span class="label">Taux moyen</span>
      <strong>${percent(result.averageRate)}</strong>
      <span class="label">du revenu net imposable (${formatEuros(result.taxableIncome)})</span>
    </div>
    <div class="stat">
      <span class="label">Prélevé à la source</span>
      <strong>${formatEuros(withholding.withheld)}</strong>
      <span class="label">${withholding.isComplete
        ? `taux ${percent(withholding.rate)} · ${formatEuros(withholding.estimatedTotal)} sur l'année`
        : "aucun montant saisi"}</span>
    </div>`;
}

function renderInsights({ base, deductions, bonuses, microEnterprise }) {
  const insights = [];

  if (base.isCustomRules) {
    insights.push(`Calcul avec tes paramètres fiscaux pour les revenus ${base.year} (voir « Paramètres fiscaux »).`);
  } else if (!base.isOfficialYear) {
    insights.push(`Les règles des revenus ${base.year} ne sont pas encore publiées : calcul avec celles des revenus ${base.rulesSourceYear}. Tu peux les modifier dans « Paramètres fiscaux ».`);
  }
  if (!base.withholding.isComplete) {
    insights.push("Aucun impôt prélevé saisi : importe tes bulletins ou renseigne « Impôt prélevé » dans les salaires pour obtenir le solde.");
  }

  for (const item of deductions) {
    if (item.actualExpenses <= 0) continue;
    const current = base.people.find((person) => person.person === item.person).mode;
    const bestLabel = item.best === "actual" ? "les frais réels" : "la déduction de 10 %";
    if (item.saving < 1) {
      insights.push(`${item.person} : frais réels (${formatEuros(item.actualExpenses)}) et déduction de 10 % (${formatEuros(item.flatDeduction)}) reviennent au même.`);
    } else if (current !== item.best) {
      insights.push(`${item.person} : ${bestLabel} ferai${item.best === "actual" ? "ent" : "t"} économiser ${formatEuros(item.saving)} d'impôt (frais réels ${formatEuros(item.actualExpenses)}, 10 % : ${formatEuros(item.flatDeduction)}).`);
    } else {
      insights.push(`${item.person} : ton choix est le bon, ${bestLabel} fai${item.best === "actual" ? "sont" : "t"} économiser ${formatEuros(item.saving)} d'impôt par rapport à l'autre option.`);
    }
  }

  if (bonuses) {
    const extraIfPaid = bonuses.allPaid - base.totalTax;
    const savedIfInvested = base.totalTax - bonuses.allInvested;
    if (savedIfInvested >= 1) insights.push(`Placer toutes les primes versées éviterait ${formatEuros(savedIfInvested)} d'impôt.`);
    if (extraIfPaid >= 1) insights.push(`Toucher les primes placées coûterait ${formatEuros(extraIfPaid)} d'impôt en plus.`);
  }

  if (microEnterprise.perThousand > 0) {
    insights.push(`Auto-entreprise : chaque 1 000 € de chiffre d'affaires en plus ajoute environ ${formatEuros(microEnterprise.perThousand)} d'impôt.`);
  }
  if (microEnterprise.standard != null && Math.abs(microEnterprise.standard - microEnterprise.flatTax) >= 1) {
    const better = microEnterprise.flatTax < microEnterprise.standard ? "Le versement libératoire" : "L'abattement forfaitaire";
    insights.push(`${better} serait plus avantageux : ${formatEuros(Math.min(microEnterprise.standard, microEnterprise.flatTax))} au lieu de ${formatEuros(Math.max(microEnterprise.standard, microEnterprise.flatTax))} (versement libératoire possible si le revenu fiscal de référence d'il y a deux ans le permet).`);
  }

  byId("tax-insights").innerHTML = insights
    .map((text) => `<li class="insights__item">${escapeHtml(text)}</li>`)
    .join("");
}

function renderSteps(result) {
  const rows = [];
  // Le signe est porté par le montant : « − » ou « + » en tête de libellé est retiré
  const add = (label, amount, { kind = "", signed = false } = {}) => rows.push(`<tr class="${kind}">
    <td>${escapeHtml(signed ? capitalize(label.replace(/^[−+]\s*/, "")) : label)}</td>
    <td>${signed ? formatSignedEuros(amount) : formatEuros(amount)}</td></tr>`);

  for (const person of result.people) {
    add(`Salaires de ${person.person}${person.paidBonuses ? " (primes versées comprises)" : ""}`, person.salaryIncome);
    add(person.mode === "actual" ? "− frais réels" : "− déduction de 10 %", -person.deduction, { kind: "row--secondary", signed: true });
    if (person.exemptBonuses) add(`Primes placées de ${person.person}, exonérées`, person.exemptBonuses, { kind: "row--secondary" });
  }
  const me = result.microEnterprise;
  if (me.revenue > 0 && me.regime === "standard") {
    add(`Auto-entreprise : chiffre d'affaires (${me.activity.label})`, me.revenue);
    add(`− abattement de ${me.activity.allowance} %`, -me.allowance, { kind: "row--secondary", signed: true });
  }
  if (result.retirementSavings) add("− versements PER", -result.retirementSavings, { kind: "row--secondary", signed: true });
  add("Revenu net imposable", result.taxableIncome, { kind: "row--total" });
  add(`Impôt au barème (${result.bareme.shares.toLocaleString("fr-FR")} parts)`, result.bareme.taxWithAllShares);
  if (result.bareme.familyQuotientCap) add("+ plafonnement du quotient familial", result.bareme.familyQuotientCap, { kind: "row--secondary", signed: true });
  if (result.bareme.discount) add("− décote", -result.bareme.discount, { kind: "row--secondary", signed: true });
  if (result.donationReduction) add("− réduction pour dons", -result.donationReduction, { kind: "row--secondary", signed: true });
  if (result.taxCredits) add("− crédits d'impôt", -result.taxCredits, { kind: "row--secondary", signed: true });
  add("Impôt sur le revenu", result.incomeTax, { kind: "row--total" });
  if (me.flatTax) add(`+ versement libératoire (${me.activity.flatTax} % de ${formatEuros(me.revenue)})`, me.flatTax, { kind: "row--secondary", signed: true });
  if (result.withholding.estimatedTotal > 0) {
    add("− prélèvement à la source (estimé sur l'année)", -result.withholding.estimatedTotal, { kind: "row--secondary", signed: true });
  }
  if (result.advancePayments) add("− acomptes", -result.advancePayments, { kind: "row--secondary", signed: true });
  if (me.flatTax) add("− versement libératoire payé avec l'URSSAF", -me.flatTax, { kind: "row--secondary", signed: true });
  add(result.balance >= 0 ? "Reste à payer" : "À rembourser", Math.abs(result.balance), { kind: "row--net-worth" });

  byId("tax-steps").innerHTML = `<tbody>${rows.join("")}</tbody>`;
}

function renderHousehold(settings) {
  for (const input of byId("tax-household").querySelectorAll("[data-tax-setting]")) {
    if (document.activeElement === input) continue;
    const value = settings[input.dataset.taxSetting];
    input.value = NUMBER_FIELDS.has(input.dataset.taxSetting) && !value && input.dataset.taxSetting !== "children" ? "" : value;
  }
}

/* ---------- Frais professionnels, une carte par personne ---------- */

function renderExpenseCards(data, { base, deductions }) {
  const container = byId("tax-expenses");
  const peopleKey = base.people.map((item) => item.person).join("|");
  if (container.dataset.people !== peopleKey) {
    container.dataset.people = peopleKey;
    container.innerHTML = base.people.map((item) => expenseCard(item.person)).join("");
  }

  for (const item of base.people) {
    const card = container.querySelector(`[data-person="${CSS.escape(item.person)}"]`);
    const expenses = expensesOf(base.settings, item.person);
    fillExpenseFields(card, expenses);

    const comparison = deductions.find((entry) => entry.person === item.person);
    const actual = item.actualExpenses;
    card.querySelector("[data-output=summary]").innerHTML = `
      <span>10 % : <strong>${formatEuros(item.flatDeduction)}</strong></span>
      <span>Frais réels : <strong>${formatEuros(actual.total)}</strong></span>
      <span class="${comparison.best === "actual" ? "is-positive" : ""}">Le plus avantageux : <strong>${comparison.best === "actual" ? "frais réels" : "10 %"}</strong>${comparison.saving >= 1 ? ` (${formatEuros(comparison.saving)} d'impôt en moins)` : ""}</span>`;
    card.querySelector("[data-output=details]").textContent = [
      `${Math.round(actual.kilometers).toLocaleString("fr-FR")} km : ${formatEuros(actual.mileage)}`,
      `repas : ${formatEuros(actual.meals)}${actual.perMeal ? ` (${actual.perMeal.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} € par repas)` : ""}`,
      `autres : ${formatEuros(actual.other)}`,
      actual.isDistanceCapped ? "trajet limité à 40 km aller" : "",
    ].filter(Boolean).join(" · ");
  }
}

function expenseCard(person) {
  const vehicleTypes = Object.entries(mileageScales)
    .map(([value, scale]) => `<option value="${value}">${escapeHtml(scale.label)}</option>`).join("");
  const field = (label, name, attributes = "") => `<label class="field">${label}
    <input data-expense="${name}" type="number" min="0" step="any" inputmode="decimal" ${attributes}></label>`;

  return `<div class="tax-person" data-person="${escapeHtml(person)}">
    <div class="tax-person__header">
      <h4 class="tax-person__name">${escapeHtml(person)}</h4>
      <div class="choice-group" role="radiogroup" aria-label="Frais professionnels de ${escapeHtml(person)}">
        <label class="choice"><input type="radio" name="tax-mode-${escapeHtml(person)}" value="flat" data-expense="mode">Déduction de 10 %</label>
        <label class="choice"><input type="radio" name="tax-mode-${escapeHtml(person)}" value="actual" data-expense="mode">Frais réels</label>
      </div>
    </div>
    <p class="tax-person__summary" data-output="summary"></p>
    <details class="tax-person__actual">
      <summary>Hypothèse frais réels</summary>
      <div class="tax-person__fields">
        <label class="field">Véhicule<select data-expense="vehicleType">${vehicleTypes}</select></label>
        <label class="field">Puissance<select data-expense="vehiclePower"></select></label>
        ${field("Trajet domicile-travail (km, aller)", "commuteDistance")}
        ${field("Jours travaillés par an", "workDays", 'step="1" placeholder="ex. 218"')}
        ${field("Autres km professionnels par an", "otherKilometers")}
        ${field("Repas pris au travail par an", "mealCount", 'step="1"')}
        ${field("Prix moyen d'un repas (€)", "mealCost", 'placeholder="sans justificatif : forfait"')}
        ${field("Part employeur par titre-restaurant (€)", "employerMealShare")}
        ${field("Autres frais par an (€)", "otherExpenses", 'placeholder="formation, vêtements…"')}
        <label class="checkbox-field"><input type="checkbox" data-expense="electric"> Véhicule 100 % électrique (+20 %)</label>
        <label class="checkbox-field"><input type="checkbox" data-expense="distanceJustified"> Trajet de plus de 40 km justifié</label>
      </div>
      <p class="muted tax-person__details" data-output="details"></p>
    </details>
  </div>`;
}

function fillExpenseFields(card, expenses) {
  for (const radio of card.querySelectorAll('[data-expense="mode"]')) {
    radio.checked = radio.value === expenses.mode;
    radio.closest(".choice").classList.toggle("is-selected", radio.checked);
  }

  const powerSelect = card.querySelector('[data-expense="vehiclePower"]');
  const scale = mileageScales[expenses.vehicleType] ?? mileageScales.car;
  const scaleKey = `${expenses.vehicleType}|${Object.values(scale.powers).map((power) => power.label).join()}`;
  if (powerSelect.dataset.scale !== scaleKey) {
    powerSelect.dataset.scale = scaleKey;
    powerSelect.innerHTML = Object.entries(scale.powers)
      .map(([value, power]) => `<option value="${value}">${escapeHtml(power.label)}</option>`).join("");
  }

  for (const input of card.querySelectorAll("[data-expense]")) {
    const name = input.dataset.expense;
    if (name === "mode" || document.activeElement === input) continue;
    if (input.type === "checkbox") input.checked = Boolean(expenses[name]);
    else if (input.tagName === "SELECT") input.value = String(expenses[name]);
    else input.value = expenses[name] == null || expenses[name] === 0 ? "" : expenses[name];
  }

  // Les champs restent ouverts quand les frais réels sont choisis
  const details = card.querySelector(".tax-person__actual");
  if (expenses.mode === "actual" && !details.dataset.touched && !details.open) {
    details.open = true;
    details.dataset.touched = "true";
  }
}
