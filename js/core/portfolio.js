// Calculs boursiers : rejoue le journal pour obtenir positions, PRU, plus-values,
// dividendes et espèces. Fonctions pures, sans accès à la page.

import { BASE_CURRENCY, DEFAULT_ACCOUNT_NAME } from "../config.js";
import { toNumber } from "../utils/format.js";
import { accountOwner } from "./household.js";
import { securityKey } from "./schema.js";

/** En dessous, une quantité est considérée comme nulle (arrondis). */
const QUANTITY_EPSILON = 1e-9;

/** Taux d'une opération : nombre d'unités de devise pour 1 €. */
export function exchangeRateOf(transaction) {
  const isForeign = transaction.currency && transaction.currency !== BASE_CURRENCY;
  return isForeign ? toNumber(transaction.exchangeRate) || 1 : 1;
}

/** Effet d'une opération sur les espèces du compte, en euros (positif = entrée d'argent). */
export function cashEffectInEuros(transaction) {
  const quantity = toNumber(transaction.quantity);
  const unitPrice = toNumber(transaction.unitPrice);
  const fees = toNumber(transaction.fees);
  const amount = toNumber(transaction.amount);
  const effectInCurrency = {
    buy: -(quantity * unitPrice + fees),
    sell: quantity * unitPrice - fees,
    dividend: amount,
    deposit: amount,
    withdrawal: -amount,
    fee: -amount,
  }[transaction.type] ?? 0;
  return effectInCurrency / exchangeRateOf(transaction);
}

/** Tri par date, en gardant l'ordre de saisie pour une même date. */
export function sortChronologically(transactions) {
  return transactions
    .map((transaction, index) => ({ transaction, index }))
    .sort((a, b) => a.transaction.date.localeCompare(b.transaction.date) || a.index - b.index)
    .map(({ transaction }) => transaction);
}

/**
 * @param data           données du coffre
 * @param shareOfOwner   part comptée selon le titulaire (voir household.js)
 * @param today          date du jour « AAAA-MM-JJ »
 */
export function computePortfolio(data, { shareOfOwner, today }) {
  const year = today.slice(0, 4);
  const holdings = new Map();
  const accounts = {};
  const lastRateByCurrency = {};
  const currencies = new Set();
  const realizedByAccount = {};
  const dividendsByAccount = {};
  const dividendsThisYearByAccount = {};

  const addTo = (totals, key, value) => { totals[key] = (totals[key] || 0) + value; };
  const accountState = (name) => (accounts[name] ??= { cash: 0, deposits: 0, isCashTracked: false });
  const holdingKey = (accountName, security) => `${accountName}|${securityKey(security)}`;
  const holdingFor = (accountName, security, currency) => {
    const key = holdingKey(accountName, security);
    if (!holdings.has(key)) {
      holdings.set(key, {
        account: accountName,
        security: security.trim(),
        securityKey: securityKey(security),
        currency,
        quantity: 0,
        cost: 0,              // coût d'achat en euros, frais inclus
        costInCurrency: 0,    // même coût dans la devise du titre
        realizedGain: 0,
        dividends: 0,
      });
    }
    return holdings.get(key);
  };

  const transactions = sortChronologically(data.transactions);

  for (const transaction of transactions) {
    const accountName = transaction.account || DEFAULT_ACCOUNT_NAME;
    const account = accountState(accountName);
    const quantity = toNumber(transaction.quantity);
    const unitPrice = toNumber(transaction.unitPrice);
    const fees = toNumber(transaction.fees);
    const amount = toNumber(transaction.amount);
    const rate = exchangeRateOf(transaction);
    const currency = transaction.currency || BASE_CURRENCY;
    if (currency !== BASE_CURRENCY) {
      lastRateByCurrency[currency] = rate;
      currencies.add(currency);
    }

    switch (transaction.type) {
      case "buy": {
        const holding = holdingFor(accountName, transaction.security, currency);
        const totalInCurrency = quantity * unitPrice + fees;
        holding.quantity += quantity;
        holding.cost += totalInCurrency / rate;
        holding.costInCurrency += totalInCurrency;
        holding.currency = currency;
        account.cash -= totalInCurrency / rate;
        break;
      }
      case "sell": {
        const holding = holdingFor(accountName, transaction.security, currency);
        const averageCost = holding.quantity > 0 ? holding.cost / holding.quantity : 0;
        const averageCostInCurrency = holding.quantity > 0 ? holding.costInCurrency / holding.quantity : 0;
        const soldQuantity = Math.min(quantity, holding.quantity);
        const proceeds = (quantity * unitPrice - fees) / rate;
        const gain = proceeds - soldQuantity * averageCost;
        holding.realizedGain += gain;
        addTo(realizedByAccount, accountName, gain);
        holding.cost -= soldQuantity * averageCost;
        holding.costInCurrency -= soldQuantity * averageCostInCurrency;
        holding.quantity -= soldQuantity;
        account.cash += proceeds;
        if (holding.quantity < QUANTITY_EPSILON) {
          Object.assign(holding, { quantity: 0, cost: 0, costInCurrency: 0 });
        }
        break;
      }
      case "dividend": {
        const amountInEuros = amount / rate;
        account.cash += amountInEuros;
        addTo(dividendsByAccount, accountName, amountInEuros);
        if (transaction.date.startsWith(year)) addTo(dividendsThisYearByAccount, accountName, amountInEuros);
        const holding = holdings.get(holdingKey(accountName, transaction.security));
        if (holding) holding.dividends += amountInEuros;
        break;
      }
      case "deposit":
        account.cash += amount / rate;
        account.deposits += amount / rate;
        account.isCashTracked = true;
        break;
      case "withdrawal":
        account.cash -= amount / rate;
        account.deposits -= amount / rate;
        account.isCashTracked = true;
        break;
      case "fee":
        account.cash -= amount / rate;
        break;
    }
  }

  /** Taux du jour d'une devise : saisi à la main, sinon celui de la dernière opération. */
  const rateOf = (currency) =>
    currency === BASE_CURRENCY ? 1 : toNumber(data.exchangeRates[currency]?.rate) || lastRateByCurrency[currency] || 1;
  const shareOfAccount = (accountName) => shareOfOwner(accountOwner(data, accountName));

  const positions = [...holdings.values()]
    .filter((holding) => holding.quantity > 0)
    .map((holding) => {
      const quote = data.prices[holding.securityKey];
      const price = quote?.price != null ? toNumber(quote.price) : null;
      // Sans cours connu, la ligne est valorisée à son coût d'achat.
      const valueInCurrency = price != null ? holding.quantity * price : holding.costInCurrency;
      const value = price != null ? valueInCurrency / rateOf(holding.currency) : holding.cost;
      if (holding.currency !== BASE_CURRENCY) currencies.add(holding.currency);
      return {
        ...holding,
        averageCost: holding.cost / holding.quantity,
        averageCostInCurrency: holding.costInCurrency / holding.quantity,
        price,
        priceDate: quote?.date,
        value,
        valueInCurrency,
        unrealizedGain: value - holding.cost,
        sector: data.securities[holding.securityKey]?.sector || "",
        share: shareOfAccount(holding.account),
      };
    });

  /** Valeur totale de chaque compte (positions + espèces suivies), sans tenir compte de la vue. */
  const accountValues = {};
  for (const position of positions) addTo(accountValues, position.account, position.value);
  for (const [name, account] of Object.entries(accounts)) {
    if (account.isCashTracked) addTo(accountValues, name, account.cash);
  }

  /** Espèces des comptes suivis, comptées selon la vue. */
  const trackedCash = Object.entries(accounts)
    .filter(([name, account]) => account.isCashTracked && shareOfAccount(name) > 0)
    .map(([name, account]) => ({ account: name, value: account.cash * shareOfAccount(name) }));

  const sumByShare = (totals) =>
    Object.entries(totals).reduce((sum, [name, value]) => sum + value * shareOfAccount(name), 0);

  const stocksValue = positions.reduce((sum, position) => sum + position.value * position.share, 0);
  const investedAmount = positions.reduce((sum, position) => sum + position.cost * position.share, 0);

  return {
    transactions,
    positions,
    accounts,
    accountValues,
    trackedCash,
    rateOf,
    currenciesInUse: [...currencies],
    stocksValue,
    investedAmount,
    unrealizedGain: stocksValue - investedAmount,
    realizedGain: sumByShare(realizedByAccount),
    dividends: sumByShare(dividendsByAccount),
    dividendsThisYear: sumByShare(dividendsThisYearByAccount),
    securityNames: [...new Set([...holdings.values()].map((holding) => holding.security))],
  };
}
