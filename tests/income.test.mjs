// Tests des calculs de revenus : node --test tests/
import assert from "node:assert/strict";
import { test } from "node:test";
import { describeBonusPattern, forecastSalaries } from "../js/core/income-forecast.js";
import { profitOf, summarizeBusinessYear } from "../js/core/business.js";
import { summarizeIncomeYear } from "../js/core/income-summary.js";

const monthsOf = (year, amounts, person = "Seb") =>
  amounts.flatMap((taxable, index) => (taxable == null ? [] : [{
    month: `${year}-${String(index + 1).padStart(2, "0")}`, person, taxable,
  }]));

test("une prime semestrielle n'augmente pas les mois ordinaires et revient aux mêmes mois", () => {
  const income = [
    ...monthsOf(2025, [1800, 1800, 1800, 1800, 1800, 2650, 1800, 1800, 1800, 1800, 1800, 2650]),
    ...monthsOf(2026, [1850, 1850]),
  ];
  const [seb] = forecastSalaries(income, ["Seb"], 2026);
  assert.equal(seb.previousUsualSalary, 1800);
  assert.equal(seb.usualSalary, 1850);
  assert.deepEqual(seb.bonusMonths, [5, 11]);
  assert.equal(seb.bonusPattern, "semestrielle");
  assert.equal(seb.months[2].forecast, 1850);
  assert.equal(seb.months[5].forecast, 2700);
  assert.equal(seb.months[11].forecast, 2700);
  assert.equal(seb.actualTotal, 3700);
  assert.equal(seb.forecastTotal, 1850 * 8 + 2700 * 2);
});

test("une prime de juin déjà touchée cette année ne fausse pas le salaire habituel", () => {
  const income = [
    ...monthsOf(2025, [1800, 1800, 1800, 1800, 1800, 2650, 1800, 1800, 1800, 1800, 1800, 1800]),
    ...monthsOf(2026, [1900, 1900, 1900, 1900, 1900, 2800]),
  ];
  const [seb] = forecastSalaries(income, ["Seb"], 2026);
  assert.equal(seb.usualSalary, 1900);
  assert.equal(seb.months[6].forecast, 1900);
  assert.equal(seb.bonusPattern, "annuelle");
});

test("sans année précédente, l'estimation part des mois déjà saisis", () => {
  const [seb] = forecastSalaries(monthsOf(2026, [2000, 2100, 2000]), ["Seb"], 2026);
  assert.equal(seb.usualSalary, 2000);
  assert.equal(seb.months[11].forecast, 2000);
  assert.deepEqual(seb.bonusMonths, []);
});

test("sans aucune donnée, aucune estimation", () => {
  const [seb] = forecastSalaries([], ["Seb"], 2026);
  assert.equal(seb.usualSalary, null);
  assert.equal(seb.forecastTotal, 0);
});

test("rythme des primes", () => {
  assert.equal(describeBonusPattern([2, 5, 8, 11]), "trimestrielle");
  assert.equal(describeBonusPattern([5, 11]), "semestrielle");
  assert.equal(describeBonusPattern([11]), "annuelle");
  assert.equal(describeBonusPattern([3, 5]), "irrégulière");
});

test("bénéfice auto-entreprise : saisi ou calculé avec le taux", () => {
  assert.equal(profitOf({ revenue: 1000 }, 25.6), 744);
  assert.equal(profitOf({ revenue: 1000, profit: 800 }, 25.6), 800);
});

test("synthèse auto-entreprise et estimation avec projets", () => {
  const data = {
    people: ["Seb"],
    income: monthsOf(2026, [1800]),
    business: { contributionRate: 25.6 },
    businessIncome: [
      { month: "2026-02", status: "paid", revenue: 1000 },
      { month: "2026-04", status: "invoiced", revenue: 500 },
      { month: "2026-09", status: "quote", revenue: 2000 },
      { month: "2025-06", status: "paid", revenue: 1000 },
    ],
  };
  const business = summarizeBusinessYear(data, 2026, ["invoiced"]);
  assert.equal(business.received.profit, 744);
  assert.equal(business.received.contributions, 256);
  assert.equal(business.planned.profit, 372);
  assert.equal(business.monthly[1].received, 744);
  assert.equal(business.monthly[3].planned, 372);
  assert.equal(business.monthly[8].planned, 0);

  const withQuote = summarizeIncomeYear(data, 2026, ["invoiced", "quote"]);
  const withoutQuote = summarizeIncomeYear(data, 2026, ["invoiced"]);
  assert.equal(Math.round(withQuote.estimate - withoutQuote.estimate), 1488);
  assert.equal(withoutQuote.received, 1800 + 744);
  assert.equal(withoutQuote.previousTotal, 744);
});
