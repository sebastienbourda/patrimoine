// Assemble tous les calculs pour l'affichage : un « modèle » recalculé à chaque rendu.

import { todayIso } from "../utils/dates.js";
import { createOwnerShare } from "./household.js";
import { computePortfolio } from "./portfolio.js";
import { appState } from "./store.js";
import { computeWealth, statementNetWorth } from "./wealth.js";

export function buildModel(data = appState.data, viewer = appState.viewer) {
  const shareOfOwner = createOwnerShare(viewer);
  const portfolio = computePortfolio(data, { shareOfOwner, today: todayIso() });
  const wealth = computeWealth(data, portfolio, shareOfOwner);

  return {
    data,
    viewer,
    shareOfOwner,
    portfolio,
    wealth,
    netWorthOfStatement: (statement) => statementNetWorth(statement, data, shareOfOwner),
  };
}
