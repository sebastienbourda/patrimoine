// Budget mensuel du foyer : revenus (pris dans la page Revenus ou saisis), charges par rubrique,
// épargne, reste à vivre et taux d'endettement.

import {
  BUDGET_FREQUENCIES, BUDGET_INCOME_SECTION, BUDGET_INCOME_SOURCES, BUDGET_SAVINGS_SECTION, BUDGET_SECTIONS,
  BUSINESS_RECEIVED_STATUS, DEFAULT_BUDGET_FREQUENCY, DEFAULT_BUDGET_INCOME_SOURCE, LOAN_LABEL_PATTERN,
} from "../config.js";
import { summarizeBonusesYear } from "./bonuses.js";
import { contributionRateOf, defaultIncludedStatuses, profitOf, summarizeBusinessYear } from "./business.js";
import { forecastSalaries } from "./income-forecast.js";
import { currentMonth, previousMonth } from "../utils/dates.js";
import { toNumber } from "../utils/format.js";

/** Montant d'une ligne ramené au mois (une ligne annuelle de 1 200 € compte 100 € par mois). */
export function monthlyAmount(line) {
  const frequency = BUDGET_FREQUENCIES[line.frequency] ?? BUDGET_FREQUENCIES[DEFAULT_BUDGET_FREQUENCY];
  return (toNumber(line.amount) * frequency.perYear) / 12;
}

export function budgetIncomeSource(data) {
  const source = data.budgetSettings?.incomeSource;
  return BUDGET_INCOME_SOURCES[source] ? source : DEFAULT_BUDGET_INCOME_SOURCE;
}

export function isLoanLine(line) {
  return line.section !== BUDGET_INCOME_SECTION && LOAN_LABEL_PATTERN.test(`${line.label} ${line.note ?? ""}`);
}

/**
 * @param today mois de référence « AAAA-MM » (le mois en cours par défaut)
 */
export function summarizeBudget(data, { today = currentMonth() } = {}) {
  const year = today.slice(0, 4);
  const incomeSource = budgetIncomeSource(data);
  const importedIncome = incomeSource === "manual" ? [] : incomeFromIncomePage(data, year, today, incomeSource);
  const manualIncome = data.budget
    .filter((line) => line.section === BUDGET_INCOME_SECTION)
    .map((line) => ({ ...line, monthly: monthlyAmount(line) }));

  const income = sum(importedIncome.map((line) => line.amount)) + sum(manualIncome.map((line) => line.monthly));

  const sections = BUDGET_SECTIONS
    .filter((section) => section !== BUDGET_INCOME_SECTION)
    .map((name) => {
      const lines = data.budget
        .filter((line) => line.section === name)
        .map((line) => ({ ...line, monthly: monthlyAmount(line), isLoan: isLoanLine(line) }))
        .sort((a, b) => b.monthly - a.monthly);
      const total = sum(lines.map((line) => line.monthly));
      return { name, lines, total, share: income ? total / income : null, isSavings: name === BUDGET_SAVINGS_SECTION };
    });

  const spendingSections = sections.filter((section) => !section.isSavings);
  const spending = sum(spendingSections.map((section) => section.total));
  const savings = sections.find((section) => section.isSavings)?.total ?? 0;
  const leftOver = income - spending - savings;

  const loanLines = sections.flatMap((section) => section.lines.filter((line) => line.isLoan));
  const loanPayments = sum(loanLines.map((line) => line.monthly));
  const largestSection = spendingSections.filter((section) => section.total > 0)
    .sort((a, b) => b.total - a.total)[0] ?? null;

  return {
    year,
    incomeSource,
    importedIncome,
    manualIncome,
    income,
    sections,
    spending,
    savings,
    leftOver,
    yearlyLeftOver: leftOver * 12,
    spendingRate: income ? spending / income : null,
    savingsRate: income ? savings / income : null,
    loanLines,
    loanPayments,
    debtRatio: income ? loanPayments / income : null,
    largestSection,
    nonMonthlyCount: data.budget.filter((line) => (line.frequency ?? DEFAULT_BUDGET_FREQUENCY) !== DEFAULT_BUDGET_FREQUENCY).length,
    bonusMonthly: incomeSource === "usual" ? bonusesPerMonth(data, year) : 0,
    investedBonusMonthly: investedBonusesPerMonth(data, year),
    hasLines: data.budget.length > 0,
  };
}

/**
 * Revenus mensuels tirés de la page Revenus, en net versé (ce qui arrive sur le compte).
 * - usual   : salaire net habituel de chacun, sans les primes ; auto-entreprise : bénéfice moyen encaissé sur 12 mois
 * - average : estimation de l'année divisée par 12, primes et factures en attente comprises
 * Sans net versé saisi pour une personne, son net imposable est utilisé et signalé.
 */
function incomeFromIncomePage(data, year, today, source) {
  const netForecast = forecastSalaries(data.income, data.people, year, { field: "net" });
  const taxableForecast = forecastSalaries(data.income, data.people, year);
  const lines = [];

  data.people.forEach((person, index) => {
    const usesNet = netForecast[index].usualSalary != null;
    const forecast = usesNet ? netForecast[index] : taxableForecast[index];
    if (forecast.usualSalary == null) return;

    const amount = source === "usual"
      ? forecast.usualSalary
      : (forecast.actualTotal + forecast.forecastTotal) / 12;
    lines.push({
      kind: "salary",
      person,
      label: `Salaire de ${person}`,
      amount,
      detail: source === "usual" ? "net habituel, sans les primes" : `moyenne ${year}, primes comprises`,
      usesTaxable: !usesNet,
    });
  });

  if (source === "average") {
    const bonuses = summarizeBonusesYear(data, year);
    const paidBonuses = (bonuses.actual.paid + bonuses.forecast.paid) / 12;
    if (paidBonuses > 0) {
      lines.push({
        kind: "bonus",
        label: "Primes et intéressement versés",
        amount: paidBonuses,
        detail: `versés sur le compte en ${year}, divisés par 12`,
        usesTaxable: false,
      });
    }
  }

  const businessAmount = source === "usual"
    ? businessProfitLastTwelveMonths(data, today) / 12
    : (() => {
      const business = summarizeBusinessYear(data, year, defaultIncludedStatuses());
      return (business.received.profit + business.planned.profit) / 12;
    })();
  if (businessAmount > 0) {
    lines.push({
      kind: "business",
      label: "Auto-entreprise",
      amount: businessAmount,
      detail: source === "usual" ? "bénéfice moyen encaissé sur 12 mois" : `bénéfice ${year} estimé, divisé par 12`,
      usesTaxable: false,
    });
  }
  return lines;
}

function businessProfitLastTwelveMonths(data, today) {
  const months = new Set();
  let month = today;
  for (let count = 0; count < 12; count += 1) {
    months.add(month);
    month = previousMonth(month);
  }
  const rate = contributionRateOf(data);
  return sum(data.businessIncome
    .filter((entry) => entry.status === BUSINESS_RECEIVED_STATUS && months.has(entry.month))
    .map((entry) => profitOf(entry, rate)));
}

/**
 * Primes attendues sur l'année, ramenées au mois, non comptées avec « salaires habituels » :
 * primes du bulletin et primes hors bulletin versées sur le compte.
 */
function bonusesPerMonth(data, year) {
  const forecasts = forecastSalaries(data.income, data.people, year, { field: "net" });
  const payslipBonuses = sum(forecasts.flatMap((forecast) => forecast.bonusAmounts));
  const bonuses = summarizeBonusesYear(data, year);
  return (payslipBonuses + bonuses.actual.paid + bonuses.forecast.paid) / 12;
}

/** Primes placées (PEE, PER) sur l'année, ramenées au mois : de l'épargne en plus du budget. */
function investedBonusesPerMonth(data, year) {
  const bonuses = summarizeBonusesYear(data, year);
  return (bonuses.actual.invested + bonuses.forecast.invested) / 12;
}

function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}
