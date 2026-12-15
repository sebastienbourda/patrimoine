// Icônes et boutons d'action des lignes de liste.

import { escapeHtml } from "../utils/format.js";

const ICON_PATHS = {
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  delete: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
};

export function icon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICON_PATHS[name]}</svg>`;
}

/**
 * Bouton icône d'une ligne. `action` est lu par le gestionnaire de clics de la liste
 * (data-action="edit" ou "delete").
 */
export function actionButton(action, label) {
  const iconName = action === "delete" ? "delete" : "edit";
  return `<button class="icon-button" type="button" data-action="${action}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${icon(iconName)}</button>`;
}

/** Boutons « Modifier » et « Supprimer » d'une ligne. */
export function editAndDeleteButtons(itemName) {
  return actionButton("edit", `Modifier ${itemName}`) + actionButton("delete", `Supprimer ${itemName}`);
}

/** Barre de progression (largeur en %). */
export function progressBar(percent, { variant = "", color = "" } = {}) {
  const variantClass = variant ? ` progress--${variant}` : "";
  const colorStyle = color ? `background:${color};` : "";
  return `<div class="progress${variantClass}"><span class="progress__fill" style="width:${percent}%;${colorStyle}"></span></div>`;
}
