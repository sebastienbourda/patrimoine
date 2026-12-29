// Revenus d'une année : salaires (saisis et estimés) + primes hors bulletin (versées et placées)
// + auto-entreprise (encaissé et projets inclus).

import { summarizeBonusesYear } from "./bonuses.js";
import { defaultIncludedStatuses, summarizeBusinessYear } from "./business.js";
import { forecastSalaries } from "./income-forecast.js";

export function summarizeIncomeYear(data, year, includedStatuses = defaultIncludedStatuses()) {
  const salaries = forecastSalaries(data.income, data.people, year);
  const business = summarizeBusinessYear(data, year, includedStatuses);
  const previousBusiness = summarizeBusinessYear(data, Number(year) - 1);
  const bonuses = summarizeBonusesYear(data, year);

  const salaryActual = sum(salaries.map((person) => person.actualTotal));
  const salaryForecast = sum(salaries.map((person) => person.forecastTotal));
  const received = salaryActual + bonuses.actual.total + business.received.profit;
  const estimate = received + salaryForecast + bonuses.forecast.total + business.planned.profit;
  const previousTotal = sum(salaries.map((person) => person.previousTotal))
    + bonuses.previous.total + previousBusiness.received.profit;
  const previousMonthCount = Math.max(0, ...salaries.map((person) => person.previousMonthCount));

  return {
    year: String(year),
    salaries,
    business,
    bonuses,
    salaryActual,
    salaryForecast,
    received,
    estimate,
    remaining: estimate - received,
    monthlyAverage: estimate / 12,
    previousTotal,
    previousMonthCount,
    // Comparaison seulement si des salaires de l'an passé sont saisis : sinon elle ne voudrait rien dire
    changeVsPrevious: previousTotal && previousMonthCount ? estimate / previousTotal - 1 : null,
    hasData: estimate !== 0,
  };
}

function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}
