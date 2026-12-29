// Prévision des salaires d'une année à partir des montants de l'année précédente.
//
// Principe :
// 1. Le salaire habituel de l'année précédente est sa médiane : une prime ne la fait pas bouger.
// 2. Un mois nettement au-dessus de ce salaire habituel est un mois de prime ; l'écart est le montant de la prime.
// 3. Le salaire habituel de l'année étudiée est la médiane de ses mois déjà saisis (hors mois de prime),
//    ce qui prend en compte une augmentation ; à défaut, celui de l'année précédente.
// 4. Chaque mois non saisi est estimé à : salaire habituel + prime du même mois l'année précédente.

import { monthsOfYear } from "../utils/dates.js";
import { toNumber } from "../utils/format.js";

/** Un mois compte comme une prime s'il dépasse le salaire habituel d'au moins 15 %… */
const BONUS_MIN_RATIO = 0.15;
/** …et d'au moins 100 €. */
const BONUS_MIN_AMOUNT = 100;

/**
 * Prévision pour chaque membre du foyer.
 * @param field montant étudié : « taxable » (net imposable, par défaut) ou « net » (net versé)
 */
export function forecastSalaries(income, people, year, { field = "taxable" } = {}) {
  return people.map((person) => forecastPerson(income, person, Number(year), field));
}

function forecastPerson(income, person, year, field) {
  const amountsOf = (someYear) => monthsOfYear(someYear).map((month) => {
    const entry = income.find((item) => item.month === month && item.person === person);
    return entry && entry[field] != null && entry[field] !== "" ? toNumber(entry[field]) : null;
  });
  const previous = amountsOf(year - 1);
  const current = amountsOf(year);

  const previousUsualSalary = median(previous.filter(isKnown));
  const bonuses = previous.map((amount) => bonusAmount(amount, previousUsualSalary));

  const currentRegularMonths = current.filter((amount, index) => isKnown(amount) && bonuses[index] === 0);
  const usualSalary = currentRegularMonths.length ? median(currentRegularMonths) : previousUsualSalary;

  const months = current.map((actual, index) => {
    if (isKnown(actual)) return { actual, forecast: null, bonus: 0 };
    if (usualSalary == null) return { actual: null, forecast: null, bonus: 0 };
    return { actual: null, forecast: usualSalary + bonuses[index], bonus: bonuses[index] };
  });

  const bonusMonths = bonuses.flatMap((bonus, index) => (bonus > 0 ? [index] : []));
  const sum = (values) => values.reduce((total, value) => total + (value ?? 0), 0);

  return {
    person,
    months,
    usualSalary,
    previousUsualSalary,
    salaryChange: usualSalary && previousUsualSalary ? usualSalary / previousUsualSalary - 1 : null,
    bonusMonths,
    bonusAmounts: bonusMonths.map((index) => bonuses[index]),
    bonusPattern: describeBonusPattern(bonusMonths),
    actualTotal: sum(months.map((month) => month.actual)),
    forecastTotal: sum(months.map((month) => month.forecast)),
    previousTotal: sum(previous),
    previousMonthCount: previous.filter(isKnown).length,
  };
}

function bonusAmount(amount, usualSalary) {
  if (!isKnown(amount) || usualSalary == null) return 0;
  const excess = amount - usualSalary;
  return excess >= Math.max(BONUS_MIN_AMOUNT, usualSalary * BONUS_MIN_RATIO) ? excess : 0;
}

/** Rythme des primes d'après les mois où elles tombent (index 0 = janvier). */
export function describeBonusPattern(monthIndexes) {
  const count = monthIndexes.length;
  if (count === 0) return null;
  if (count === 1) return "annuelle";
  const gaps = monthIndexes.slice(1).map((index, position) => index - monthIndexes[position]);
  if (count === 2 && gaps[0] === 6) return "semestrielle";
  if (count === 4 && gaps.every((gap) => gap === 3)) return "trimestrielle";
  return "irrégulière";
}

function isKnown(value) {
  return value != null;
}

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
