// Conversion des saisies et mise en forme des montants pour l'affichage.

const LOCALE = "fr-FR";

const euroFormatter = new Intl.NumberFormat(LOCALE, {
  style: "currency", currency: "EUR", maximumFractionDigits: 0,
});
const preciseEuroFormatter = new Intl.NumberFormat(LOCALE, {
  style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2,
});
const currencyFormatters = new Map();

/** Petit écart en dessous duquel un montant est considéré comme nul. */
const NEUTRAL_THRESHOLD = 0.004;

/** Convertit une saisie (« 57,50 », 12, null…) en nombre ; 0 si invalide. */
export function toNumber(value) {
  const number = parseFloat(String(value ?? "").replace(",", "."));
  return Number.isFinite(number) ? number : 0;
}

/** Montant en euros, arrondi à l'euro : « 1 234 € ». */
export function formatEuros(value) {
  return euroFormatter.format(value);
}

/** Montant en euros au centime : « 1 234,56 € ». */
export function formatEurosPrecise(value) {
  return preciseEuroFormatter.format(value);
}

/** Montant dans une devise quelconque : « 200,00 $US ». */
export function formatMoney(value, currency = "EUR") {
  if (!currencyFormatters.has(currency)) {
    currencyFormatters.set(currency, new Intl.NumberFormat(LOCALE, { style: "currency", currency }));
  }
  return currencyFormatters.get(currency).format(value);
}

/** Montant en euros précédé de « + » s'il est positif. */
export function formatSignedEuros(value, { precise = false } = {}) {
  const text = precise ? formatEurosPrecise(value) : formatEuros(value);
  return value > 0 ? `+${text}` : text;
}

/** Pourcentage signé : « +13,7 % ». */
export function formatPercent(value) {
  const text = value.toLocaleString(LOCALE, { maximumFractionDigits: 1 });
  return `${value > 0 ? "+" : ""}${text} %`;
}

/** Quantité avec séparateurs français. */
export function formatQuantity(value) {
  return value.toLocaleString(LOCALE);
}

/** Taux de change lisible : « 1,0850 ». */
export function formatRate(value) {
  return value.toLocaleString(LOCALE, { maximumFractionDigits: 4 });
}

/** Classe CSS de couleur selon le signe d'une variation. */
export function trendClass(value) {
  if (value > NEUTRAL_THRESHOLD) return "is-positive";
  if (value < -NEUTRAL_THRESHOLD) return "is-negative";
  return "";
}

/** « 1 ligne », « 4 lignes ». */
export function pluralize(count, singular, plural = `${singular}s`) {
  return `${count} ${count > 1 ? plural : singular}`;
}

/** Échappe un texte avant de l'insérer dans du HTML. */
export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}

/** Largeur en % d'une barre, bornée entre 0 et 100. */
export function percentOf(part, total) {
  if (!(total > 0)) return 0;
  return Math.min(100, Math.max(0, (part / total) * 100));
}
