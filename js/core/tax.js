// Simulateur d'impôt sur le revenu du foyer, à partir des données de la page Revenus.
//
// Étapes, comme sur l'avis d'imposition :
// 1. Salaires nets imposables (saisis et estimés) + primes versées hors bulletin, par personne ;
//    les primes placées (PEE, PER) sont exonérées.
// 2. Frais professionnels : déduction de 10 % (avec minimum et plafond) ou frais réels
//    (barème kilométrique, repas, autres frais), au choix pour chaque personne.
// 3. Auto-entreprise : chiffre d'affaires moins l'abattement forfaitaire, ajouté au revenu,
//    ou versement libératoire (un pourcentage du CA, hors barème).
// 4. Versements PER déduits, puis barème par part de quotient familial, plafonnement
//    de l'avantage lié aux enfants, décote, réduction pour dons et crédits d'impôt.
// 5. Solde : impôt estimé moins le prélèvement à la source (lu sur les bulletins) et les acomptes.

import { taxRulesFor } from "../tax-rules.js";
import { summarizeBonusesYear } from "./bonuses.js";
import { contributionRateOf, defaultIncludedStatuses, summarizeBusinessYear } from "./business.js";
import { forecastSalaries } from "./income-forecast.js";
import { toNumber } from "../utils/format.js";

/* ---------- Réglages ---------- */

export const DEFAULT_PERSON_EXPENSES = {
  mode: "flat",                 // flat : déduction de 10 % ; actual : frais réels
  vehicleType: "car",
  vehiclePower: 5,
  electric: false,
  commuteDistance: 0,           // km, aller simple
  distanceJustified: false,     // au-delà de 40 km, si l'éloignement est justifié
  workDays: 0,
  otherKilometers: 0,           // autres déplacements professionnels, par an
  mealCount: 0,
  mealCost: null,               // prix moyen d'un repas ; vide = sans justificatif (forfait)
  employerMealShare: 0,         // part employeur des titres-restaurant, par repas
  otherExpenses: 0,             // autres frais, par an (formation, vêtements, matériel…)
};

export function taxSettingsOf(data) {
  const settings = data.taxSettings ?? {};
  return {
    situation: settings.situation === "single" ? "single" : "couple",
    children: Math.max(0, Math.floor(toNumber(settings.children))),
    microEnterpriseRegime: settings.microEnterpriseRegime === "flatTax" ? "flatTax" : "standard",
    retirementSavings: toNumber(settings.retirementSavings),
    donations: toNumber(settings.donations),
    taxCredits: toNumber(settings.taxCredits),
    advancePayments: toNumber(settings.advancePayments),
    expenses: settings.expenses ?? {},
    customRules: settings.customRules ?? {},
  };
}

export function expensesOf(settings, person) {
  return { ...DEFAULT_PERSON_EXPENSES, ...(settings.expenses[person] ?? {}) };
}

/* ---------- Barème ---------- */

/** Nombre de parts : 1 par adulte, 1/2 pour chacun des deux premiers enfants, 1 à partir du troisième. */
export function familyShares(situation, children) {
  const adults = situation === "couple" ? 2 : 1;
  const childShares = Math.min(children, 2) * 0.5 + Math.max(0, children - 2);
  return { shares: adults + childShares, baseShares: adults };
}

/** Limite d'une tranche ; vide = sans limite. */
const limitOf = (band) => (band.upTo == null || band.upTo === "" ? Infinity : toNumber(band.upTo));

function bracketTax(incomePerShare, brackets) {
  let tax = 0;
  let lower = 0;
  for (const bracket of brackets) {
    const upper = limitOf(bracket);
    if (incomePerShare > lower) tax += (Math.min(incomePerShare, upper) - lower) * (toNumber(bracket.rate) / 100);
    lower = upper;
  }
  return tax;
}

function marginalRate(incomePerShare, brackets) {
  return toNumber((brackets.find((bracket) => incomePerShare <= limitOf(bracket)) ?? brackets.at(-1)).rate);
}

/**
 * Impôt dû par le barème pour un revenu net imposable.
 * @returns étapes du calcul (impôt brut, plafonnement, décote) et impôt après décote
 */
export function computeBareme(taxableIncome, { situation, children }, rules) {
  const { shares, baseShares } = familyShares(situation, children);
  const income = Math.max(0, taxableIncome);

  const taxWithAllShares = bracketTax(income / shares, rules.brackets) * shares;
  const taxWithBaseShares = bracketTax(income / baseShares, rules.brackets) * baseShares;
  const extraHalfShares = (shares - baseShares) * 2;
  const maximumAdvantage = extraHalfShares * toNumber(rules.familyQuotientCapPerHalfShare);
  const isCapped = taxWithBaseShares - taxWithAllShares > maximumAdvantage;
  const grossTax = isCapped ? taxWithBaseShares - maximumAdvantage : taxWithAllShares;

  const discountRule = situation === "couple" ? rules.discount.couple : rules.discount.single;
  const discount = grossTax > 0 && grossTax < toNumber(discountRule.threshold)
    ? Math.min(grossTax, Math.max(0, toNumber(discountRule.amount) - grossTax * (toNumber(rules.discount.rate) / 100)))
    : 0;

  return {
    shares,
    quotient: income / shares,
    marginalRate: marginalRate(income / shares, rules.brackets),
    taxWithAllShares,
    familyQuotientCap: isCapped ? taxWithBaseShares - maximumAdvantage - taxWithAllShares : 0,
    grossTax,
    discount,
    taxAfterDiscount: grossTax - discount,
  };
}

/* ---------- Frais professionnels ---------- */

export function mileageAllowance({ vehicleType, vehiclePower, electric }, kilometers, rules) {
  const { scales, electricBonus } = rules.mileage;
  const scale = scales[vehicleType] ?? scales.car;
  const powerKeys = Object.keys(scale.powers).map(Number).sort((a, b) => a - b);
  const powerKey = powerKeys.find((key) => toNumber(vehiclePower) <= key) ?? powerKeys.at(-1);
  const bandsOfPower = scale.powers[powerKey].bands;
  const band = bandsOfPower.find((item) => kilometers <= limitOf(item)) ?? bandsOfPower.at(-1);
  const amount = kilometers > 0 ? kilometers * toNumber(band.rate) + toNumber(band.fixed) : 0;
  return electric ? amount * (1 + toNumber(electricBonus) / 100) : amount;
}

/** Frais réels d'une personne : trajets (barème kilométrique), repas, autres frais. */
export function actualExpenses(expenses, rules) {
  const distance = expenses.distanceJustified
    ? toNumber(expenses.commuteDistance)
    : Math.min(toNumber(expenses.commuteDistance), toNumber(rules.maxCommuteDistance));
  const kilometers = distance * 2 * toNumber(expenses.workDays) + toNumber(expenses.otherKilometers);
  const mileage = mileageAllowance(expenses, kilometers, rules);

  const homeMealValue = toNumber(rules.meals.homeMealValue);
  const maximumMealCost = toNumber(rules.meals.maximumMealCost);
  const hasMealCost = expenses.mealCost != null && expenses.mealCost !== "";
  const perMeal = hasMealCost
    ? Math.min(toNumber(expenses.mealCost), maximumMealCost) - homeMealValue
    : homeMealValue;
  const meals = toNumber(expenses.mealCount) * Math.max(0, perMeal - toNumber(expenses.employerMealShare));

  const other = toNumber(expenses.otherExpenses);
  return {
    kilometers,
    isDistanceCapped: !expenses.distanceJustified && toNumber(expenses.commuteDistance) > toNumber(rules.maxCommuteDistance),
    mileage,
    meals,
    perMeal: Math.max(0, perMeal - toNumber(expenses.employerMealShare)),
    other,
    total: mileage + meals + other,
  };
}

export function flatDeduction(salaryIncome, rules) {
  if (salaryIncome <= 0) return 0;
  const [rate, minimum, maximum] = ["rate", "minimum", "maximum"].map((key) => toNumber(rules.flatDeduction[key]));
  return Math.min(salaryIncome, Math.min(maximum, Math.max(minimum, salaryIncome * (rate / 100))));
}

/* ---------- Auto-entreprise ---------- */

export function microEnterpriseActivity(contributionRate, rules) {
  const { activities } = rules.microEnterprise;
  return Object.values(activities).find((activity) => activity.contributionRates.includes(contributionRate))
    ?? activities.services;
}

/* ---------- Calcul complet ---------- */

/**
 * @param options.includedStatuses  projets de l'auto-entreprise comptés (comme dans la page Revenus)
 * @param options.deductionModes    { [personne]: "flat" | "actual" } pour forcer une hypothèse
 * @param options.bonusDestination  "paid" | "invested" pour supposer toutes les primes versées ou placées
 * @param options.microEnterpriseRegime  "standard" | "flatTax" pour forcer le régime
 * @param options.extraRevenue      chiffre d'affaires supplémentaire de l'auto-entreprise
 */
export function simulateIncomeTax(data, year, options = {}) {
  const settings = taxSettingsOf(data);
  const { rules, sourceYear, isOfficialYear, isCustom } = taxRulesFor(year, settings.customRules);
  const household = settings.situation === "couple" ? data.people : data.people.slice(0, 1);

  // 1-2. Salaires, primes versées et frais professionnels
  const salaryForecasts = forecastSalaries(data.income, data.people, year);
  const bonuses = summarizeBonusesYear(data, year);
  const allBonuses = [...bonuses.entries, ...bonuses.forecasts];

  const people = household.map((person) => {
    const forecast = salaryForecasts.find((item) => item.person === person);
    const salaries = forecast ? forecast.actualTotal + forecast.forecastTotal : 0;
    const personBonuses = allBonuses.filter((bonus) => bonus.person === person);
    const isPaid = (bonus) => (options.bonusDestination ?? bonus.destination) !== "invested";
    const paidBonuses = sum(personBonuses.filter(isPaid).map((bonus) => bonus.amount));
    const exemptBonuses = sum(personBonuses.filter((bonus) => !isPaid(bonus)).map((bonus) => bonus.amount));
    const salaryIncome = salaries + paidBonuses;

    const expenses = expensesOf(settings, person);
    const mode = options.deductionModes?.[person] ?? expenses.mode;
    const flat = flatDeduction(salaryIncome, rules);
    const actual = actualExpenses(expenses, rules);
    const deduction = mode === "actual" ? Math.min(actual.total, salaryIncome) : flat;

    return {
      person, salaries, paidBonuses, exemptBonuses, salaryIncome,
      mode, flatDeduction: flat, actualExpenses: actual, deduction,
      netSalaryIncome: salaryIncome - deduction,
    };
  });

  // 3. Auto-entreprise
  const business = summarizeBusinessYear(data, year, options.includedStatuses ?? defaultIncludedStatuses());
  const revenue = business.received.revenue + business.planned.revenue + toNumber(options.extraRevenue);
  const activity = microEnterpriseActivity(contributionRateOf(data), rules);
  const regime = options.microEnterpriseRegime ?? settings.microEnterpriseRegime;
  const allowance = revenue > 0
    ? Math.min(revenue, Math.max(toNumber(rules.microEnterprise.minAllowance), revenue * (toNumber(activity.allowance) / 100)))
    : 0;
  const microEnterprise = {
    revenue,
    activity,
    regime,
    allowance: regime === "standard" ? allowance : 0,
    taxableIncome: regime === "standard" ? revenue - allowance : 0,
    flatTax: regime === "flatTax" ? revenue * (toNumber(activity.flatTax) / 100) : 0,
  };

  // 4. Revenu imposable et impôt
  const totalIncome = sum(people.map((item) => item.netSalaryIncome)) + microEnterprise.taxableIncome;
  const retirementSavings = Math.min(settings.retirementSavings, totalIncome);
  const taxableIncome = totalIncome - retirementSavings;
  const bareme = computeBareme(taxableIncome, settings, rules);

  const donationBase = Math.min(settings.donations, taxableIncome * (toNumber(rules.donations.incomeLimit) / 100));
  const donationReduction = Math.min(bareme.taxAfterDiscount, donationBase * (toNumber(rules.donations.rate) / 100));
  const incomeTax = bareme.taxAfterDiscount - donationReduction - settings.taxCredits;

  // 5. Prélèvement à la source et solde
  const withholding = estimateWithholding(data, year, household, salaryForecasts);
  const prepaid = withholding.estimatedTotal + settings.advancePayments + microEnterprise.flatTax;
  const totalTax = incomeTax + microEnterprise.flatTax;

  return {
    year: String(year),
    rules,
    rulesSourceYear: sourceYear,
    isOfficialYear,
    isCustomRules: isCustom,
    settings,
    people,
    microEnterprise,
    totalIncome,
    retirementSavings,
    taxableIncome,
    bareme,
    donationReduction,
    taxCredits: settings.taxCredits,
    incomeTax,
    totalTax,
    averageRate: taxableIncome > 0 ? Math.max(0, incomeTax) / taxableIncome : 0,
    withholding,
    advancePayments: settings.advancePayments,
    balance: totalTax - prepaid,
  };
}

/**
 * Prélèvement à la source de l'année : montants lus sur les bulletins, et pour les mois estimés,
 * le même taux que les mois connus.
 */
function estimateWithholding(data, year, household, salaryForecasts) {
  const yearText = String(year);
  const entries = data.income.filter((entry) =>
    entry.month.startsWith(yearText) && household.includes(entry.person));
  const known = entries.filter((entry) => entry.withholding != null && entry.withholding !== "");
  const withheld = sum(known.map((entry) => toNumber(entry.withholding)));
  const knownTaxable = sum(known.map((entry) => toNumber(entry.taxable)));
  const rate = knownTaxable > 0 ? withheld / knownTaxable : null;

  const forecastTaxable = sum(salaryForecasts
    .filter((forecast) => household.includes(forecast.person))
    .map((forecast) => forecast.forecastTotal));
  const unknownActualTaxable = sum(entries.filter((entry) => !known.includes(entry)).map((entry) => toNumber(entry.taxable)));

  return {
    withheld,
    knownMonths: known.length,
    rate,
    estimatedTotal: withheld + (rate ?? 0) * (forecastTaxable + unknownActualTaxable),
    isComplete: rate != null,
  };
}

/* ---------- Hypothèses ---------- */

/** Comparaisons utiles : frais réels ou 10 % par personne, primes placées ou versées, régime de l'auto-entreprise. */
export function compareTaxScenarios(data, year, options = {}) {
  const base = simulateIncomeTax(data, year, options);
  const taxWith = (extra) => simulateIncomeTax(data, year, { ...options, ...extra }).totalTax;

  const deductions = base.people.map((item) => {
    const otherModes = Object.fromEntries(base.people.map((other) => [other.person, other.mode]));
    const withFlat = taxWith({ deductionModes: { ...otherModes, [item.person]: "flat" } });
    const withActual = taxWith({ deductionModes: { ...otherModes, [item.person]: "actual" } });
    return {
      person: item.person,
      flatDeduction: item.flatDeduction,
      actualExpenses: item.actualExpenses.total,
      withFlat,
      withActual,
      best: withActual < withFlat ? "actual" : "flat",
      saving: Math.abs(withFlat - withActual),
    };
  });

  const hasBonuses = base.people.some((item) => item.paidBonuses + item.exemptBonuses > 0);
  const bonuses = hasBonuses
    ? { allPaid: taxWith({ bonusDestination: "paid" }), allInvested: taxWith({ bonusDestination: "invested" }) }
    : null;

  const microEnterprise = base.microEnterprise.revenue > 0 || toNumber(options.extraRevenue) > 0
    ? {
      standard: taxWith({ microEnterpriseRegime: "standard" }),
      flatTax: taxWith({ microEnterpriseRegime: "flatTax" }),
      perThousand: taxWith({ extraRevenue: toNumber(options.extraRevenue) + 1_000 }) - base.totalTax,
    }
    : { perThousand: taxWith({ extraRevenue: 1_000 }) - base.totalTax, standard: null, flatTax: null };

  return { base, deductions, bonuses, microEnterprise };
}

function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}
