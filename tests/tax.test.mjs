import assert from "node:assert/strict";
import { test } from "node:test";

import { createEmptyData } from "../js/core/schema.js";
import {
  actualExpenses, compareTaxScenarios, computeBareme, familyShares, flatDeduction, mileageAllowance, simulateIncomeTax,
} from "../js/core/tax.js";
import { officialRulesFor, taxRulesFor } from "../js/tax-rules.js";

const { rules } = officialRulesFor(2025);
const close = (actual, expected, tolerance = 0.5) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≠ ${expected}`);

test("parts du quotient familial", () => {
  assert.equal(familyShares("couple", 0).shares, 2);
  assert.equal(familyShares("couple", 1).shares, 2.5);
  assert.equal(familyShares("couple", 3).shares, 4);
  assert.equal(familyShares("single", 0).shares, 1);
});

test("décote : exemple de Bercy infos (couple, impôt brut 2 250 €, décote 465 €)", () => {
  const income = 2 * (11_600 + 2_250 / 2 / 0.11);
  const result = computeBareme(income, { situation: "couple", children: 0 }, rules);
  close(result.grossTax, 2_250);
  close(result.discount, 465);
  close(result.taxAfterDiscount, 1_785);
});

test("barème : personne seule, 30 000 € imposables", () => {
  const result = computeBareme(30_000, { situation: "single", children: 0 }, rules);
  close(result.grossTax, (29_579 - 11_600) * 0.11 + (30_000 - 29_579) * 0.30);
  assert.equal(result.discount, 0);
  assert.equal(result.marginalRate, 30);
});

test("plafonnement de l'avantage lié à un enfant", () => {
  const withChild = computeBareme(150_000, { situation: "couple", children: 1 }, rules);
  const withoutChild = computeBareme(150_000, { situation: "couple", children: 0 }, rules);
  close(withoutChild.grossTax - withChild.grossTax, 1_807);
  assert.ok(withChild.familyQuotientCap > 0);
});

test("déduction de 10 % : minimum et plafond", () => {
  assert.equal(flatDeduction(3_000, rules), 509);
  assert.equal(flatDeduction(25_000, rules), 2_500);
  assert.equal(flatDeduction(200_000, rules), 14_555);
  assert.equal(flatDeduction(300, rules), 300);
});

test("barème kilométrique : exemples officiels", () => {
  close(mileageAllowance({ vehicleType: "car", vehiclePower: 5 }, 4_000, rules), 2_544);
  close(mileageAllowance({ vehicleType: "car", vehiclePower: 5 }, 8_000, rules), 4_251);
  close(mileageAllowance({ vehicleType: "car", vehiclePower: 5, electric: true }, 4_000, rules), 2_544 * 1.2);
  close(mileageAllowance({ vehicleType: "motorcycle", vehiclePower: 2 }, 2_000, rules), 790);
});

test("frais réels : trajet limité à 40 km, repas au-delà du repas maison", () => {
  const expenses = actualExpenses({
    vehicleType: "car", vehiclePower: 5, commuteDistance: 50, workDays: 100,
    mealCount: 200, mealCost: 12, employerMealShare: 0, otherExpenses: 100,
  }, rules);
  assert.equal(expenses.kilometers, 40 * 2 * 100);
  assert.ok(expenses.isDistanceCapped);
  close(expenses.meals, 200 * 6.55);
  assert.equal(expenses.other, 100);

  const withTickets = actualExpenses({ mealCount: 10, mealCost: 12, employerMealShare: 4 }, rules);
  close(withTickets.meals, 10 * 2.55);
});

test("règles : année inconnue → dernière année connue ; valeurs modifiées prioritaires", () => {
  const unknown = taxRulesFor(2026);
  assert.equal(unknown.isOfficialYear, false);
  assert.equal(unknown.sourceYear, 2025);

  const custom = taxRulesFor(2026, { 2026: { flatDeduction: { maximum: 15_000 }, brackets: [{ upTo: null, rate: 10 }] } });
  assert.equal(custom.isCustom, true);
  assert.equal(custom.rules.flatDeduction.maximum, 15_000);
  assert.equal(custom.rules.flatDeduction.minimum, 509);
  assert.equal(computeBareme(20_000, { situation: "single", children: 0 }, custom.rules).grossTax, 2_000);
  // Les règles officielles ne sont pas modifiées
  assert.equal(officialRulesFor(2026).rules.flatDeduction.maximum, 14_555);
});

test("règles modifiées enregistrées dans le coffre : sérialisables en JSON", () => {
  const { rules: official } = officialRulesFor(2025);
  assert.deepEqual(JSON.parse(JSON.stringify(official)), official);
});

// Foyer fictif
function household() {
  const data = createEmptyData();
  data.people = ["Alex", "Sam"];
  for (let month = 1; month <= 12; month += 1) {
    const key = `2025-${String(month).padStart(2, "0")}`;
    data.income.push({ id: `a${month}`, month: key, person: "Alex", taxable: 2_000, net: 1_700, withholding: month <= 6 ? 60 : null });
    data.income.push({ id: `s${month}`, month: key, person: "Sam", taxable: 1_500, net: 1_300 });
  }
  data.bonuses.push(
    { id: "b1", type: "quarterly", month: "2025-03", person: "Alex", amount: 400, destination: "paid" },
    { id: "b2", type: "profitSharing", month: "2025-05", person: "Alex", amount: 1_000, destination: "invested" },
  );
  data.businessIncome.push({ id: "e1", label: "Site", month: "2025-06", status: "paid", revenue: 3_000, profit: null });
  data.taxSettings = { situation: "couple", children: 1 };
  return data;
}

test("foyer : primes versées imposables, placées exonérées, auto-entreprise après abattement de 34 %", () => {
  const result = simulateIncomeTax(household(), 2025);
  const alex = result.people.find((item) => item.person === "Alex");
  assert.equal(alex.salaryIncome, 24_000 + 400);
  assert.equal(alex.exemptBonuses, 1_000);
  assert.equal(alex.deduction, 2_440);
  assert.equal(result.microEnterprise.taxableIncome, 3_000 * 0.66);
  assert.equal(result.taxableIncome, (24_400 - 2_440) + (18_000 - 1_800) + 1_980);
  assert.equal(result.bareme.shares, 2.5);
  // Prélèvement : 6 × 60 € pour 12 000 € de salaires connus, même taux pour le reste de l'année
  assert.equal(result.withholding.withheld, 360);
  close(result.withholding.estimatedTotal, 360 + 0.03 * (12_000 + 18_000));
});

test("hypothèses : frais réels, primes, versement libératoire", () => {
  const data = household();
  data.taxSettings.expenses = { Alex: { mode: "flat", commuteDistance: 30, workDays: 220, vehiclePower: 5 } };
  const comparison = compareTaxScenarios(data, 2025);
  const alex = comparison.deductions.find((item) => item.person === "Alex");
  assert.equal(alex.best, "actual");
  assert.ok(alex.withActual < alex.withFlat);
  assert.ok(comparison.bonuses.allInvested < comparison.bonuses.allPaid);
  assert.ok(comparison.microEnterprise.flatTax != null);
  close(simulateIncomeTax(data, 2025, { microEnterpriseRegime: "flatTax" }).microEnterprise.flatTax, 66);
});
