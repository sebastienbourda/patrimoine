// Revenus d'une année : salaires (saisis et estimés) + auto-entreprise (encaissé et projets inclus).

import { defaultIncludedStatuses, summarizeBusinessYear } from "./business.js";
import { forecastSalaries } from "./income-forecast.js";

export function summarizeIncomeYear(data, year, includedStatuses = defaultIncludedStatuses()) {
  const salaries = forecastSalaries(data.income, data.people, year);
  const business = summarizeBusinessYear(data, year, includedStatuses);
  const previousBusiness = summarizeBusinessYear(data, Number(year) - 1);

  const salaryActual = sum(salaries.map((person) => person.actualTotal));
  const salaryForecast = sum(salaries.map((person) => person.forecastTotal));
  const received = salaryActual + business.received.profit;
  const estimate = received + salaryForecast + business.planned.profit;
  const previousTotal = sum(salaries.map((person) => person.previousTotal)) + previousBusiness.received.profit;
  const previousMonthCount = Math.max(0, ...salaries.map((person) => person.previousMonthCount));

  return {
    year: String(year),
    salaries,
    business,
    salaryActual,
    salaryForecast,
    received,
    estimate,
    remaining: estimate - received,
    monthlyAverage: estimate / 12,
    previousTotal,
    previousMonthCount,
    changeVsPrevious: previousTotal ? estimate / previousTotal - 1 : null,
    hasData: estimate !== 0,
  };
}

function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}
