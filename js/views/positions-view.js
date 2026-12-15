// Bourse › Positions : lignes ouvertes, cours à saisir, taux de change, répartition par secteur.

import { BASE_CURRENCY, CURRENCY_SYMBOLS, STALE_AFTER_DAYS } from "../config.js";
import { appState, commitChange, requestRender } from "../core/store.js";
import { daysSince, formatDate, todayIso } from "../utils/dates.js";
import { byId, isEditingInside, setSelectOptions } from "../utils/dom.js";
import {
  escapeHtml, formatEuros, formatEurosPrecise, formatMoney, formatPercent, formatQuantity, formatSignedEuros,
  percentOf, toNumber, trendClass,
} from "../utils/format.js";
import { actionButton, progressBar } from "../ui/icons.js";

const ALL_ACCOUNTS = "";
const UNCLASSIFIED_SECTOR = "Non classé";

export function initPositions() {
  const list = byId("positions-list");

  byId("positions-account-filter").addEventListener("change", requestRender);

  list.addEventListener("change", (event) => {
    if (event.target.matches("[data-price-input]")) savePrice(event.target);
  });
  list.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && event.target.matches("[data-price-input]")) event.target.blur();
  });
  // La liste n'est pas redessinée pendant la saisie d'un cours : on la met à jour en sortant du champ.
  list.addEventListener("focusout", () => setTimeout(requestRender, 0));
  list.addEventListener("click", (event) => {
    const button = event.target.closest("[data-action=edit]");
    if (button) editSector(button.closest("[data-security-key]").dataset.securityKey);
  });

  const rates = byId("exchange-rates");
  rates.addEventListener("change", (event) => {
    if (event.target.matches("[data-currency]")) saveExchangeRate(event.target);
  });
  rates.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && event.target.matches("[data-currency]")) event.target.blur();
  });
}

export function renderPositions(model) {
  const { data, portfolio } = model;
  const filter = byId("positions-account-filter");

  setSelectOptions(filter, [
    { value: ALL_ACCOUNTS, label: "Tous les comptes" },
    ...data.accounts.map((account) => ({ value: account.name, label: account.name })),
  ], { fallback: ALL_ACCOUNTS });

  const accountsWithPositions = new Set(portfolio.positions.map((position) => position.account));
  byId("positions-filter").hidden = accountsWithPositions.size < 2 && filter.value === ALL_ACCOUNTS;

  const visiblePositions = portfolio.positions
    .filter((position) => position.share > 0)
    .filter((position) => filter.value === ALL_ACCOUNTS || position.account === filter.value)
    .sort((a, b) => b.value - a.value);
  const visibleTotal = visiblePositions.reduce((sum, position) => sum + position.value, 0);

  byId("positions-total").textContent = visiblePositions.length
    ? formatEuros(visibleTotal) + (filter.value ? ` sur ${filter.value}` : "")
    : "";

  renderExchangeRates(model);

  const list = byId("positions-list");
  if (!isEditingInside(list)) {
    list.innerHTML = visiblePositions.length
      ? visiblePositions.map((position) => positionRow(position, portfolio.stocksValue)).join("")
      : '<li class="list-empty">Aucune position ouverte.</li>';
  }

  renderSectorBreakdown(visiblePositions, visibleTotal);
}

function positionRow(position, portfolioValue) {
  const isForeign = position.currency !== BASE_CURRENCY;
  const hasPrice = position.price != null;
  const isStale = !hasPrice || daysSince(position.priceDate) > STALE_AFTER_DAYS;
  const gainPercent = (position.unrealizedGain / position.cost) * 100;

  const averageCost = isForeign
    ? `${formatMoney(position.averageCostInCurrency, position.currency)} (${formatEurosPrecise(position.averageCost)})`
    : formatEurosPrecise(position.averageCost);
  const meta = [
    position.account,
    `${formatQuantity(position.quantity)} × PRU ${averageCost}`,
    position.sector,
    position.dividends ? `div. ${formatEurosPrecise(position.dividends)}` : "",
  ].filter(Boolean).join(" · ");

  const currencyPerformance = isForeign
    ? `<span class="list-row__value-detail muted" title="Performance dans la devise du titre, hors effet de change">
        ${escapeHtml(formatMoney(position.valueInCurrency, position.currency))} ·
        ${formatPercent(position.costInCurrency ? ((position.valueInCurrency - position.costInCurrency) / position.costInCurrency) * 100 : 0)} en ${escapeHtml(position.currency)}
      </span>`
    : "";

  return `<li class="list-row" data-security-key="${escapeHtml(position.securityKey)}">
    <div class="list-row__main">
      <span class="list-row__title">${escapeHtml(position.security)}</span>
      <span class="list-row__meta">${escapeHtml(meta)}</span>
    </div>
    <label class="list-row__extra price-field">
      Cours${isForeign ? ` ${escapeHtml(CURRENCY_SYMBOLS[position.currency] || position.currency)}` : ""}
      <input type="number" step="any" min="0" inputmode="decimal" data-price-input
        class="${isStale ? "is-stale" : ""}" value="${hasPrice ? escapeHtml(position.price) : ""}" placeholder="à saisir"
        aria-label="Cours de ${escapeHtml(position.security)}"
        title="${position.priceDate ? `Mis à jour le ${formatDate(position.priceDate)}` : "Cours jamais saisi"}">
    </label>
    <div class="list-row__value">
      ${formatEuros(position.value)}
      <span class="list-row__value-detail ${trendClass(position.unrealizedGain)}">${formatSignedEuros(position.unrealizedGain)} · ${formatPercent(gainPercent)}</span>
      ${currencyPerformance}
    </div>
    <div class="list-row__actions">${actionButton("edit", `Changer le secteur de ${position.security}`)}</div>
    <div class="list-row__bar">${progressBar(percentOf(position.value, portfolioValue))}</div>
  </li>`;
}

function renderExchangeRates({ data, portfolio }) {
  const container = byId("exchange-rates");
  container.hidden = portfolio.currenciesInUse.length === 0;
  if (isEditingInside(container)) return;

  container.innerHTML = portfolio.currenciesInUse.map((currency) => {
    const savedRate = data.exchangeRates[currency];
    const isStale = !savedRate || daysSince(savedRate.date) > STALE_AFTER_DAYS;
    const title = savedRate?.date ? `Taux du ${formatDate(savedRate.date)}` : "Taux repris de ta dernière opération";
    return `<label class="price-field" title="${escapeHtml(title)}">
      Taux de change : 1 € =
      <input type="number" step="any" min="0" inputmode="decimal" data-currency="${escapeHtml(currency)}"
        class="${isStale ? "is-stale" : ""}" value="${Number(portfolio.rateOf(currency).toFixed(4))}"
        aria-label="Taux euro ${escapeHtml(currency)}">
      ${escapeHtml(currency)}
    </label>`;
  }).join("");
}

function renderSectorBreakdown(positions, total) {
  const totalsBySector = {};
  for (const position of positions) {
    const sector = position.sector || UNCLASSIFIED_SECTOR;
    totalsBySector[sector] = (totalsBySector[sector] || 0) + position.value;
  }
  const sectors = Object.entries(totalsBySector).sort((a, b) => b[1] - a[1]);
  const onlyUnclassified = sectors.length === 1 && sectors[0][0] === UNCLASSIFIED_SECTOR;

  byId("sector-breakdown").innerHTML = sectors.length && !onlyUnclassified
    ? '<p class="label">Par secteur</p>' + sectors.map(([sector, value]) => {
      const share = percentOf(value, total);
      return `<div class="breakdown-row">
        <span>${escapeHtml(sector)}</span>
        ${progressBar(share)}
        <span class="breakdown-row__share">${Math.round(share)} %</span>
      </div>`;
    }).join("")
    : "";
}

/* ---------- Modifications ---------- */

function savePrice(input) {
  const key = input.closest("[data-security-key]").dataset.securityKey;
  const price = input.value.trim() === "" ? null : toNumber(input.value);
  if (price === (appState.data.prices[key]?.price ?? null)) return;

  appState.data.prices[key] = { price, date: todayIso() };
  input.classList.remove("is-stale");
  commitChange();
}

function saveExchangeRate(input) {
  const rate = toNumber(input.value);
  if (!(rate > 0)) return;
  appState.data.exchangeRates[input.dataset.currency] = { rate, date: todayIso() };
  input.classList.remove("is-stale");
  input.blur();
  commitChange();
}

function editSector(key) {
  const securities = appState.data.securities;
  const sector = prompt("Secteur", securities[key]?.sector || "");
  if (sector == null) return;
  securities[key] = { ...securities[key], sector: sector.trim() };
  commitChange();
}
