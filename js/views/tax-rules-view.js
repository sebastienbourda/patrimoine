// Revenus › Impôt › Paramètres fiscaux : barème, quotient familial, décote, déduction de 10 %,
// repas, barème kilométrique, dons, auto-entreprise. Tout est modifiable, par année de revenus ;
// les valeurs modifiées sont enregistrées dans le coffre et remplacent les valeurs officielles.

import { appState, commitChange } from "../core/store.js";
import { byId } from "../utils/dom.js";
import { escapeHtml, toNumber } from "../utils/format.js";
import { showToast } from "../ui/toast.js";

/** Année dont les paramètres sont affichés, et ses règles actuelles. */
let shown = { year: null, rules: null };

export function initTaxRules() {
  const editor = byId("tax-rules-editor");
  editor.addEventListener("change", (event) => {
    const path = event.target.dataset.rulePath;
    if (path) saveValue(path, event.target.value);
  });
  editor.addEventListener("click", (event) => {
    const action = event.target.closest("[data-rule-action]")?.dataset.ruleAction;
    if (action === "add-bracket") changeBrackets((brackets) => {
      const last = brackets.at(-1);
      const previousLimit = toNumber(brackets.at(-2)?.upTo ?? 0);
      brackets.splice(brackets.length - 1, 0, { upTo: previousLimit + 10_000, rate: toNumber(last.rate) });
    });
    if (action === "remove-bracket") changeBrackets((brackets) => {
      if (brackets.length > 1) brackets.splice(brackets.length - 2, 1);
    });
  });
  byId("tax-rules-reset").addEventListener("click", resetRules);
}

/* ---------- Enregistrement ---------- */

function customRules() {
  return appState.data.taxSettings?.customRules ?? {};
}

function saveRules(rules) {
  const settings = appState.data.taxSettings ?? {};
  appState.data.taxSettings = { ...settings, customRules: { ...customRules(), [shown.year]: rules } };
  commitChange();
}

function saveValue(path, rawValue) {
  const rules = structuredClone(shown.rules);
  const keys = path.split(".");
  const last = keys.pop();
  const target = keys.reduce((object, key) => object[key], rules);
  const isLimit = last === "upTo";
  target[last] = isLimit && String(rawValue).trim() === "" ? null : toNumber(rawValue);
  saveRules(rules);
}

function changeBrackets(change) {
  const rules = structuredClone(shown.rules);
  change(rules.brackets);
  rules.brackets.at(-1).upTo = null;
  saveRules(rules);
}

function resetRules() {
  const previous = customRules()[shown.year];
  if (!previous) return;
  const year = shown.year;
  const { [year]: removed, ...others } = customRules();
  appState.data.taxSettings = { ...appState.data.taxSettings, customRules: others };
  commitChange();
  showToast(`Paramètres des revenus ${year} : valeurs officielles`, {
    onUndo: () => {
      appState.data.taxSettings = { ...appState.data.taxSettings, customRules: { ...others, [year]: removed } };
      commitChange();
    },
  });
}

/* ---------- Affichage ---------- */

export function renderTaxRules(year, result) {
  const { rules } = result;
  const structureKey = `${year}|${rules.brackets.length}`;
  shown = { year: Number(year), rules };

  byId("tax-rules-status").textContent = result.isCustomRules ? "· modifiés" : "";
  byId("tax-rules-intro").textContent = result.isCustomRules
    ? `Tes valeurs pour les revenus ${year}. Elles restent dans ton coffre et remplacent les valeurs officielles.`
    : result.isOfficialYear
      ? `Valeurs officielles pour les revenus ${year}. Modifie-les pour tester une hypothèse ou suivre une nouvelle loi de finances.`
      : `Les règles des revenus ${year} ne sont pas encore publiées : ce sont celles des revenus ${result.rulesSourceYear}. Mets-les à jour quand la loi de finances paraît.`;
  byId("tax-rules-reset").hidden = !result.isCustomRules;

  const editor = byId("tax-rules-editor");
  if (editor.dataset.structure !== structureKey) {
    editor.dataset.structure = structureKey;
    editor.innerHTML = editorMarkup(rules);
  }
  fillValues(editor, rules);
}

function fillValues(editor, rules) {
  for (const input of editor.querySelectorAll("[data-rule-path]")) {
    if (document.activeElement === input) continue;
    const value = input.dataset.rulePath.split(".").reduce((object, key) => object?.[key], rules);
    input.value = value ?? "";
  }
}

const numberInput = (path, { label = "", unit = "", placeholder = "" } = {}) => `<label class="field">${escapeHtml(label)}${unit ? ` (${unit})` : ""}
  <input data-rule-path="${path}" type="number" step="any" inputmode="decimal" placeholder="${escapeHtml(placeholder)}"></label>`;

function editorMarkup(rules) {
  const lastIndex = rules.brackets.length - 1;
  const bracketRows = rules.brackets.map((bracket, index) => `<div class="rules-row">
      <span class="rules-row__label">Tranche ${index + 1}</span>
      ${index === lastIndex
        ? '<span class="rules-row__fixed muted">au-delà</span>'
        : numberInput(`brackets.${index}.upTo`, { label: "Jusqu'à", unit: "€" })}
      ${numberInput(`brackets.${index}.rate`, { label: "Taux", unit: "%" })}
    </div>`).join("");

  const mileage = Object.entries(rules.mileage.scales).map(([type, scale]) => `<details class="rules-group">
      <summary>Barème kilométrique · ${escapeHtml(scale.label)}</summary>
      ${Object.entries(scale.powers).map(([power, item]) => `<div class="rules-subgroup">
          <p class="rules-subgroup__title">${escapeHtml(item.label)}</p>
          ${item.bands.map((band, index) => `<div class="rules-row">
              ${index === item.bands.length - 1
                ? '<span class="rules-row__fixed muted">au-delà</span>'
                : numberInput(`mileage.scales.${type}.powers.${power}.bands.${index}.upTo`, { label: "Jusqu'à", unit: "km" })}
              ${numberInput(`mileage.scales.${type}.powers.${power}.bands.${index}.rate`, { label: "€ par km" })}
              ${numberInput(`mileage.scales.${type}.powers.${power}.bands.${index}.fixed`, { label: "+ fixe", unit: "€" })}
            </div>`).join("")}
        </div>`).join("")}
    </details>`).join("");

  const activities = Object.entries(rules.microEnterprise.activities).map(([key, activity]) => `<div class="rules-row">
      <span class="rules-row__label">${escapeHtml(activity.label)}</span>
      ${numberInput(`microEnterprise.activities.${key}.allowance`, { label: "Abattement", unit: "%" })}
      ${numberInput(`microEnterprise.activities.${key}.flatTax`, { label: "Versement libératoire", unit: "%" })}
    </div>`).join("");

  return `
    <details class="rules-group" open>
      <summary>Barème de l'impôt (par part)</summary>
      ${bracketRows}
      <div class="rules-actions">
        <button class="text-button" type="button" data-rule-action="add-bracket">+ Ajouter une tranche</button>
        ${rules.brackets.length > 1 ? '<button class="text-button" type="button" data-rule-action="remove-bracket">Retirer une tranche</button>' : ""}
      </div>
    </details>

    <details class="rules-group">
      <summary>Quotient familial et décote</summary>
      <div class="rules-fields">
        ${numberInput("familyQuotientCapPerHalfShare", { label: "Plafond par demi-part", unit: "€" })}
        ${numberInput("discount.single.amount", { label: "Décote personne seule", unit: "€" })}
        ${numberInput("discount.single.threshold", { label: "Seuil personne seule", unit: "€" })}
        ${numberInput("discount.couple.amount", { label: "Décote couple", unit: "€" })}
        ${numberInput("discount.couple.threshold", { label: "Seuil couple", unit: "€" })}
        ${numberInput("discount.rate", { label: "Coefficient de la décote", unit: "%" })}
      </div>
    </details>

    <details class="rules-group">
      <summary>Frais professionnels</summary>
      <div class="rules-fields">
        ${numberInput("flatDeduction.rate", { label: "Déduction forfaitaire", unit: "%" })}
        ${numberInput("flatDeduction.minimum", { label: "Minimum", unit: "€" })}
        ${numberInput("flatDeduction.maximum", { label: "Plafond", unit: "€" })}
        ${numberInput("meals.homeMealValue", { label: "Valeur d'un repas au foyer", unit: "€" })}
        ${numberInput("meals.maximumMealCost", { label: "Prix de repas maximal retenu", unit: "€" })}
        ${numberInput("maxCommuteDistance", { label: "Trajet retenu sans justification", unit: "km aller" })}
        ${numberInput("mileage.electricBonus", { label: "Majoration véhicule électrique", unit: "%" })}
      </div>
    </details>

    ${mileage}

    <details class="rules-group">
      <summary>Dons et auto-entreprise</summary>
      <div class="rules-fields">
        ${numberInput("donations.rate", { label: "Réduction pour dons", unit: "%" })}
        ${numberInput("donations.incomeLimit", { label: "Dans la limite du revenu imposable", unit: "%" })}
        ${numberInput("microEnterprise.minAllowance", { label: "Abattement minimal micro-entreprise", unit: "€" })}
      </div>
      ${activities}
    </details>`;
}
