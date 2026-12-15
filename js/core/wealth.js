// Patrimoine global : actions + espèces + épargne et biens − crédits, selon la vue choisie.

import { CASH_CATEGORY, STOCKS_CATEGORY, WEALTH_CATEGORY_ORDER } from "../config.js";
import { toNumber } from "../utils/format.js";
import { accountOwner } from "./household.js";

export function computeWealth(data, portfolio, shareOfOwner) {
  const totals = {};
  const addTo = (category, value) => { totals[category] = (totals[category] || 0) + value; };

  addTo(STOCKS_CATEGORY, portfolio.stocksValue);
  for (const cash of portfolio.trackedCash) addTo(CASH_CATEGORY, cash.value);
  for (const asset of data.assets) {
    addTo(asset.category || "Autre", toNumber(asset.value) * shareOfOwner(asset.owner));
  }

  const categories = Object.entries(totals)
    .filter(([, value]) => value !== 0)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => orderOf(a.name) - orderOf(b.name));

  const grossAssets = categories.reduce((sum, category) => sum + category.value, 0);
  const totalDebts = data.debts.reduce((sum, debt) => sum + toNumber(debt.balance) * shareOfOwner(debt.owner), 0);

  return { categories, grossAssets, totalDebts, netWorth: grossAssets - totalDebts };
}

function orderOf(category) {
  const index = WEALTH_CATEGORY_ORDER.indexOf(category);
  return index === -1 ? WEALTH_CATEGORY_ORDER.length : index;
}

/** Patrimoine net d'un relevé mensuel, selon la vue choisie. */
export function statementNetWorth(statement, data, shareOfOwner) {
  const balanceOf = (item) => statement.balances?.[item.id];
  let netWorth = 0;
  for (const asset of data.assets) {
    if (balanceOf(asset) != null) netWorth += toNumber(balanceOf(asset)) * shareOfOwner(asset.owner);
  }
  for (const debt of data.debts) {
    if (balanceOf(debt) != null) netWorth -= toNumber(balanceOf(debt)) * shareOfOwner(debt.owner);
  }
  for (const [accountName, value] of Object.entries(statement.portfolios || {})) {
    netWorth += toNumber(value) * shareOfOwner(accountOwner(data, accountName));
  }
  return netWorth;
}
