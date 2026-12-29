// Structure des données du coffre, valeurs par défaut et conversion des anciens fichiers.

import {
  DEFAULT_ACCOUNT_NAME, DEFAULT_BUDGET_INCOME_SOURCE, DEFAULT_CONTRIBUTION_RATE, DEFAULT_PEOPLE,
} from "../config.js";
import { createId } from "../utils/ids.js";

export const SCHEMA_VERSION = 2;

/**
 * Données vides d'un nouveau coffre.
 *
 * - accounts       : enveloppes boursières { id, name, type, owner }
 * - transactions   : journal { id, type, date, account, security, quantity, unitPrice,
 *                    fees, amount, currency, exchangeRate, note }
 * - prices         : dernier cours saisi par titre { [clé titre]: { price, date } }
 * - securities     : informations par titre { [clé titre]: { sector, currency } }
 * - exchangeRates  : taux du jour par devise { USD: { rate, date } } (1 € = rate USD)
 * - assets         : épargne et biens { id, name, category, value, owner, institution, note, updatedOn }
 * - debts          : crédits { id, name, balance, owner, institution, note, updatedOn }
 * - statements     : relevés mensuels { "2026-12": { date, balances: { [id]: montant }, portfolios: { [compte]: valeur } } }
 * - legacySnapshots: anciens points d'historique { date, net, gross, stocks, invested, debts }
 * - budget         : lignes du budget { id, section, label, amount, frequency, note }
 *                    frequency : monthly (par défaut), quarterly ou yearly
 * - budgetSettings : réglages du budget { incomeSource } (usual, average ou manual)
 * - familyDebts    : dettes entre proches { id, label, debtor, creditor, amount, note }
 * - repayments     : virements { id, debtId, date, amount, note }
 * - income         : revenus mensuels { id, month, person, taxable, net, withholding, note }
 *                    withholding : impôt prélevé à la source sur le bulletin
 * - taxSettings    : simulateur d'impôt (situation, enfants, frais réels par personne…), voir core/tax.js
 * - bonuses        : primes hors bulletin (prime trimestrielle, intéressement, participation…)
 *                    { id, type, month, person, amount (net), destination (paid ou invested), note }
 * - business       : réglages de l'auto-entreprise { contributionRate } (en %)
 * - businessIncome : chiffre d'affaires de l'auto-entreprise
 *                    { id, label, month, status, revenue, profit, person, note }
 *                    profit vide = calculé avec le taux de cotisations
 */
export function createEmptyData() {
  return {
    version: SCHEMA_VERSION,
    people: [...DEFAULT_PEOPLE],
    accounts: [],
    transactions: [],
    prices: {},
    securities: {},
    exchangeRates: {},
    assets: [],
    debts: [],
    statements: {},
    legacySnapshots: [],
    budget: [],
    budgetSettings: { incomeSource: DEFAULT_BUDGET_INCOME_SOURCE },
    familyDebts: [],
    repayments: [],
    income: [],
    taxSettings: {},
    bonuses: [],
    business: { contributionRate: DEFAULT_CONTRIBUTION_RATE },
    businessIncome: [],
  };
}

/** Clé d'un titre, insensible à la casse : « TotalEnergies » → « TOTALENERGIES ». */
export function securityKey(name) {
  return String(name || "").trim().toUpperCase();
}

/** Type d'enveloppe deviné d'après son nom. */
export function guessAccountType(accountName) {
  if (/pea/i.test(accountName)) return "PEA";
  if (/cto|titres/i.test(accountName)) return "CTO";
  return "Autre";
}

/**
 * Prépare des données lues dans un fichier : conversion des anciennes versions,
 * valeurs par défaut manquantes, comptes cités dans le journal, titulaires.
 */
export function normalizeData(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const data = isVersion1(source) ? migrateFromVersion1(source) : { ...source };

  fillMissingCollections(data);
  if (data.people.length === 0) data.people = [...DEFAULT_PEOPLE];
  data.version = SCHEMA_VERSION;

  addAccountsUsedInTransactions(data);
  for (const item of [...data.accounts, ...data.assets, ...data.debts]) {
    item.owner ||= data.people[0];
  }
  return data;
}

function isVersion1(data) {
  return Array.isArray(data.tx) || (data.v === 1 && !data.version);
}

function fillMissingCollections(data) {
  for (const [key, defaultValue] of Object.entries(createEmptyData())) {
    const isList = Array.isArray(defaultValue);
    const current = data[key];
    const isValid = isList
      ? Array.isArray(current)
      : typeof defaultValue !== "object" || (current && typeof current === "object" && !Array.isArray(current));
    if (!isValid) data[key] = structuredClone(defaultValue);
  }
}

function addAccountsUsedInTransactions(data) {
  const knownNames = new Set(data.accounts.map((account) => account.name.toLowerCase()));
  for (const transaction of data.transactions) {
    const name = (transaction.account || DEFAULT_ACCOUNT_NAME).trim();
    transaction.account = name;
    if (!knownNames.has(name.toLowerCase())) {
      data.accounts.push({ id: createId(), name, type: guessAccountType(name) });
      knownNames.add(name.toLowerCase());
    }
  }
  if (data.accounts.length === 0) {
    data.accounts.push({ id: createId(), name: DEFAULT_ACCOUNT_NAME, type: "PEA" });
  }
}

/* ---------- Conversion des coffres de la première version ---------- */

const TRANSACTION_TYPES_V1 = {
  achat: "buy", vente: "sell", dividende: "dividend", depot: "deposit", retrait: "withdrawal", frais: "fee",
};

/** Retire les propriétés non renseignées. */
const withoutUndefined = (object) =>
  Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined));

const mapValues = (object, convert) =>
  Object.fromEntries(Object.entries(object || {}).map(([key, value]) => [key, convert(value)]));

function migrateFromVersion1(old) {
  return {
    version: SCHEMA_VERSION,
    people: old.people,
    accounts: (old.accounts || []).map((account) => withoutUndefined({
      id: account.id, name: account.name, type: account.kind, owner: account.owner,
    })),
    transactions: (old.tx || []).map((transaction) => withoutUndefined({
      id: transaction.id,
      type: TRANSACTION_TYPES_V1[transaction.type] ?? transaction.type,
      date: transaction.date,
      account: transaction.acct,
      security: transaction.name,
      quantity: transaction.qty,
      unitPrice: transaction.price,
      fees: transaction.fees,
      amount: transaction.amount,
      currency: transaction.ccy,
      exchangeRate: transaction.fx,
      note: transaction.note,
    })),
    prices: old.prices,
    securities: mapValues(old.meta, (info) => withoutUndefined({ sector: info.sector, currency: info.ccy })),
    exchangeRates: old.fx,
    assets: (old.assets || []).map((asset) => withoutUndefined({
      id: asset.id, name: asset.name, category: asset.cat, value: asset.value, owner: asset.owner,
      institution: asset.inst, note: asset.note, updatedOn: asset.upd,
    })),
    debts: (old.debts || []).map((debt) => withoutUndefined({
      id: debt.id, name: debt.name, balance: debt.value, owner: debt.owner,
      institution: debt.inst, note: debt.note, updatedOn: debt.upd,
    })),
    statements: mapValues(old.rel, (statement) => ({
      date: statement.date, balances: statement.items || {}, portfolios: statement.stocks || {},
    })),
    legacySnapshots: old.snaps,
    budget: (old.budget || []).map((line) => withoutUndefined({
      id: line.id, section: line.sec, label: line.label, amount: line.amount, note: line.note,
    })),
    familyDebts: old.owe,
    repayments: (old.repay || []).map((repayment) => withoutUndefined({
      id: repayment.id, debtId: repayment.owe, date: repayment.date, amount: repayment.amount, note: repayment.note,
    })),
    income: (old.income || []).map((entry) => withoutUndefined({
      id: entry.id, month: entry.month, person: entry.person, taxable: entry.imposable, net: entry.net, note: entry.note,
    })),
  };
}
