import assert from "node:assert/strict";
import { test } from "node:test";

import { summarizeBonusesYear } from "../js/core/bonuses.js";
import { summarizeBudget } from "../js/core/budget.js";
import { summarizeIncomeYear } from "../js/core/income-summary.js";
import { createEmptyData } from "../js/core/schema.js";

// Données fictives : primes trimestrielles l'an passé, une placée ; intéressement en mai
function household() {
  const data = createEmptyData();
  data.people = ["Alex", "Sam"];
  const bonus = (id, type, month, amount, destination) => ({ id, type, month, person: "Alex", amount, destination });
  data.bonuses.push(
    bonus("q1", "quarterly", "2025-01", 300, "paid"),
    bonus("q2", "quarterly", "2025-04", 300, "invested"),
    bonus("q3", "quarterly", "2025-07", 300, "paid"),
    bonus("q4", "quarterly", "2025-10", 300, "paid"),
    bonus("i1", "profitSharing", "2025-05", 1200, "invested"),
    // Cette année : T1 versé un mois plus tard que l'an passé
    bonus("q5", "quarterly", "2026-02", 320, "paid"),
  );
  return data;
}

test("prévision : mêmes mois que l'an passé, sauf ce qui est déjà saisi (à un mois près)", () => {
  const bonuses = summarizeBonusesYear(household(), 2026);
  assert.deepEqual(bonuses.forecasts.map((item) => item.month), ["2026-04", "2026-07", "2026-10", "2026-05"]);
  assert.deepEqual(bonuses.actual, { total: 320, paid: 320, invested: 0, count: 1 });
  assert.deepEqual(bonuses.forecast, { total: 2100, paid: 600, invested: 1500, count: 4 });
  assert.equal(bonuses.previous.total, 2400);
  assert.deepEqual(bonuses.monthly[4], { actual: 0, forecast: 1200 });
});

test("revenus de l'année : primes perçues et attendues comprises", () => {
  const summary = summarizeIncomeYear(household(), 2026);
  assert.equal(summary.received, 320);
  assert.equal(summary.estimate, 320 + 2100);
  assert.equal(summary.previousTotal, 2400);
});

test("budget : primes versées comptées dans la moyenne, placées signalées comme épargne", () => {
  const data = household();
  data.budgetSettings.incomeSource = "average";
  const average = summarizeBudget(data, { today: "2026-03" });
  const line = average.importedIncome.find((item) => item.kind === "bonus");
  assert.equal(line.amount, (320 + 600) / 12);
  assert.equal(average.investedBonusMonthly, 1500 / 12);

  data.budgetSettings.incomeSource = "usual";
  const usual = summarizeBudget(data, { today: "2026-03" });
  assert.equal(usual.importedIncome.some((item) => item.kind === "bonus"), false);
  assert.equal(usual.bonusMonthly, (320 + 600) / 12);
});
