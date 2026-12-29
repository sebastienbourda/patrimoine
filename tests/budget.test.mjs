import assert from "node:assert/strict";
import { test } from "node:test";

import { monthlyAmount, summarizeBudget } from "../js/core/budget.js";
import { createEmptyData } from "../js/core/schema.js";

// Données fictives
function household() {
  const data = createEmptyData();
  data.people = ["Alex", "Sam"];
  for (let month = 1; month <= 12; month += 1) {
    const key = `2025-${String(month).padStart(2, "0")}`;
    const bonus = month === 6 || month === 12 ? 600 : 0;
    data.income.push({ id: `a${month}`, month: key, person: "Alex", taxable: 2000 + bonus, net: 1600 + bonus });
    data.income.push({ id: `s${month}`, month: key, person: "Sam", taxable: 1500, net: null });
  }
  data.income.push({ id: "a26", month: "2026-01", person: "Alex", taxable: 2100, net: 1700 });
  data.businessIncome.push(
    { id: "b1", label: "Site", month: "2025-11", status: "paid", revenue: 1000, profit: null },
    { id: "b2", label: "Logo", month: "2026-01", status: "paid", revenue: 500, profit: 400 },
    { id: "b3", label: "Ancien", month: "2024-12", status: "paid", revenue: 9000, profit: null },
  );
  data.budget.push(
    { id: "l1", section: "Logement", label: "Prêt immobilier", amount: 900 },
    { id: "l2", section: "Logement", label: "Taxe foncière", amount: 1200, frequency: "yearly" },
    { id: "l3", section: "Transport", label: "Crédit auto", amount: 250 },
    { id: "l4", section: "Abonnements", label: "Internet", amount: 90, frequency: "quarterly" },
    { id: "l5", section: "Épargne", label: "Livret A", amount: 200 },
    { id: "l6", section: "Revenus", label: "Allocations", amount: 100 },
  );
  return data;
}

test("montant ramené au mois", () => {
  assert.equal(monthlyAmount({ amount: 1200, frequency: "yearly" }), 100);
  assert.equal(monthlyAmount({ amount: 90, frequency: "quarterly" }), 30);
  assert.equal(monthlyAmount({ amount: 50 }), 50);
});

test("revenus habituels : net sans primes, net imposable à défaut, auto-entreprise sur 12 mois", () => {
  const budget = summarizeBudget(household(), { today: "2026-02" });
  const [alex, sam, business] = budget.importedIncome;
  assert.deepEqual([alex.label, alex.amount, alex.usesTaxable], ["Salaire de Alex", 1700, false]);
  assert.deepEqual([sam.amount, sam.usesTaxable], [1500, true]);
  // 1000 € à 25,6 % (744 €) + 400 €, sur 12 mois ; l'entrée de 2024 est trop ancienne
  assert.equal(business.amount, (744 + 400) / 12);
  assert.equal(budget.income, 1700 + 1500 + (744 + 400) / 12 + 100);
  assert.equal(budget.bonusMonthly, 100);
});

test("charges, épargne, reste à vivre et endettement", () => {
  const budget = summarizeBudget(household(), { today: "2026-02" });
  assert.equal(budget.spending, 900 + 100 + 250 + 30);
  assert.equal(budget.savings, 200);
  assert.equal(budget.leftOver, budget.income - 1280 - 200);
  assert.equal(budget.loanPayments, 1150);
  assert.equal(budget.debtRatio, 1150 / budget.income);
  assert.equal(budget.largestSection.name, "Logement");
  assert.equal(budget.nonMonthlyCount, 2);
});

test("moyenne de l'année et saisie manuelle", () => {
  const data = household();
  data.budgetSettings.incomeSource = "average";
  const average = summarizeBudget(data, { today: "2026-02" });
  // Alex : janvier saisi (1700) + 11 mois estimés à 1700, plus les primes de juin et décembre
  assert.equal(average.importedIncome[0].amount, (1700 * 12 + 1200) / 12);

  data.budgetSettings.incomeSource = "manual";
  const manual = summarizeBudget(data, { today: "2026-02" });
  assert.deepEqual(manual.importedIncome, []);
  assert.equal(manual.income, 100);
});
