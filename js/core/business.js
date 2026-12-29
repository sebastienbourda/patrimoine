// Auto-entreprise : bénéfice après cotisations URSSAF et synthèse d'une année.

import { BUSINESS_RECEIVED_STATUS, BUSINESS_STATUSES, DEFAULT_CONTRIBUTION_RATE } from "../config.js";
import { toNumber } from "../utils/format.js";

export function contributionRateOf(data) {
  const rate = Number(data.business?.contributionRate);
  return Number.isFinite(rate) ? rate : DEFAULT_CONTRIBUTION_RATE;
}

/** Bénéfice après URSSAF : celui saisi, sinon le chiffre d'affaires moins les cotisations. */
export function profitOf(entry, contributionRate) {
  const hasProfit = entry.profit !== null && entry.profit !== undefined && entry.profit !== "";
  return hasProfit ? toNumber(entry.profit) : estimatedProfit(entry.revenue, contributionRate);
}

export function estimatedProfit(revenue, contributionRate) {
  return toNumber(revenue) * (1 - contributionRate / 100);
}

/** Statuts comptés dans l'estimation par défaut (« Facturé »). */
export function defaultIncludedStatuses() {
  return Object.entries(BUSINESS_STATUSES)
    .filter(([, status]) => status.includedByDefault)
    .map(([key]) => key);
}

/**
 * Synthèse d'une année.
 * @param includedStatuses  statuts non encaissés à compter dans l'estimation (scénario)
 */
export function summarizeBusinessYear(data, year, includedStatuses = []) {
  const rate = contributionRateOf(data);
  const entries = data.businessIncome.filter((entry) => entry.month?.startsWith(String(year)));
  const emptyTotals = () => ({ revenue: 0, profit: 0, count: 0 });
  const byStatus = Object.fromEntries(Object.keys(BUSINESS_STATUSES).map((status) => [status, emptyTotals()]));
  const monthly = Array.from({ length: 12 }, () => ({ received: 0, planned: 0 }));

  for (const entry of entries) {
    const totals = byStatus[entry.status] ?? (byStatus[entry.status] = emptyTotals());
    const profit = profitOf(entry, rate);
    totals.revenue += toNumber(entry.revenue);
    totals.profit += profit;
    totals.count += 1;

    const monthIndex = Number(entry.month.slice(5, 7)) - 1;
    if (entry.status === BUSINESS_RECEIVED_STATUS) monthly[monthIndex].received += profit;
    else if (includedStatuses.includes(entry.status)) monthly[monthIndex].planned += profit;
  }

  const received = byStatus[BUSINESS_RECEIVED_STATUS];
  const planned = includedStatuses.reduce(
    (totals, status) => ({
      revenue: totals.revenue + (byStatus[status]?.revenue ?? 0),
      profit: totals.profit + (byStatus[status]?.profit ?? 0),
    }),
    { revenue: 0, profit: 0 },
  );

  return {
    rate,
    entries,
    byStatus,
    monthly,
    received: { ...received, contributions: received.revenue - received.profit },
    planned,
  };
}
