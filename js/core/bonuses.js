// Primes versées hors bulletin de paie : prime trimestrielle, intéressement, participation.
// Chaque versement est soit versé sur le compte, soit placé (PEE, PER).
//
// Prévision : une prime touchée l'an passé est attendue au même mois cette année,
// avec le même montant et la même destination, sauf si une prime du même type
// a déjà été saisie pour la même personne à un mois près.

import { BONUS_MONTH_TOLERANCE } from "../config.js";
import { monthsOfYear } from "../utils/dates.js";
import { toNumber } from "../utils/format.js";

const monthIndex = (month) => Number(month.slice(5, 7)) - 1;

export function summarizeBonusesYear(data, year) {
  const yearText = String(year);
  const previousYear = String(Number(year) - 1);
  const bonuses = data.bonuses ?? [];

  const entries = bonuses
    .filter((bonus) => bonus.month?.startsWith(yearText))
    .map((bonus) => ({ ...bonus, amount: toNumber(bonus.amount), isForecast: false }));

  const forecasts = bonuses
    .filter((bonus) => bonus.month?.startsWith(previousYear))
    .map((bonus) => ({ ...bonus, month: `${yearText}${bonus.month.slice(4)}`, amount: toNumber(bonus.amount) }))
    .filter((expected) => !entries.some((entry) =>
      entry.person === expected.person && entry.type === expected.type
      && Math.abs(monthIndex(entry.month) - monthIndex(expected.month)) <= BONUS_MONTH_TOLERANCE))
    .map((expected) => ({ ...expected, id: `forecast-${expected.id}`, isForecast: true }));

  const totals = (items) => ({
    total: sum(items.map((item) => item.amount)),
    paid: sum(items.filter((item) => item.destination !== "invested").map((item) => item.amount)),
    invested: sum(items.filter((item) => item.destination === "invested").map((item) => item.amount)),
    count: items.length,
  });

  const monthly = monthsOfYear(yearText).map((month) => ({
    actual: sum(entries.filter((entry) => entry.month === month).map((entry) => entry.amount)),
    forecast: sum(forecasts.filter((item) => item.month === month).map((item) => item.amount)),
  }));

  return {
    entries,
    forecasts,
    actual: totals(entries),
    forecast: totals(forecasts),
    previous: totals(bonuses.filter((bonus) => bonus.month?.startsWith(previousYear))
      .map((bonus) => ({ ...bonus, amount: toNumber(bonus.amount) }))),
    monthly,
  };
}

function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}
