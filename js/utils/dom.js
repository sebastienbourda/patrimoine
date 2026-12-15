// Petits raccourcis pour manipuler la page.

import { escapeHtml } from "./format.js";

/** Élément de la page par son identifiant. */
export function byId(id) {
  return document.getElementById(id);
}

/** Champ d'un formulaire par son attribut name. */
export function field(form, name) {
  return form.elements.namedItem(name);
}

/** Valeur texte d'un champ, sans espaces autour. */
export function fieldText(form, name) {
  return field(form, name).value.trim();
}

/** Remplit les champs d'un formulaire à partir d'un objet { name: valeur }. */
export function fillForm(form, values) {
  for (const [name, value] of Object.entries(values)) {
    const input = field(form, name);
    if (input) input.value = value ?? "";
  }
}

/**
 * Remplace les options d'une liste déroulante en conservant la sélection si elle existe encore.
 * `options` : tableau de chaînes ou d'objets { value, label }.
 */
export function setSelectOptions(select, options, { fallback } = {}) {
  const previousValue = select.value;
  const normalized = options.map((option) => (typeof option === "string" ? { value: option, label: option } : option));
  select.innerHTML = normalized
    .map(({ value, label }) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`)
    .join("");
  const values = normalized.map((option) => option.value);
  select.value = values.includes(previousValue) ? previousValue : (fallback ?? values[0] ?? "");
}

/** Remplit une liste de suggestions (<datalist>). */
export function setSuggestions(datalist, values) {
  datalist.innerHTML = values.map((value) => `<option value="${escapeHtml(value)}">`).join("");
}

/** Vrai si l'utilisateur est en train de saisir dans un champ de cet élément. */
export function isEditingInside(element) {
  const focused = document.activeElement;
  return element.contains(focused) && focused.matches("input, select, textarea");
}
