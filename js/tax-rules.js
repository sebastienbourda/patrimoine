// Règles de l'impôt sur le revenu, par année de revenus.
// Sources officielles : loi de finances pour 2026 (barème), brochure pratique IR 2026 (aide-mémoire),
// economie.gouv.fr (barème kilométrique), impots.gouv.fr (frais de repas, micro-entreprise).
//
// Ces valeurs peuvent être modifiées dans Revenus › Impôt › Paramètres fiscaux : les valeurs modifiées
// sont enregistrées dans le coffre, par année de revenus (taxSettings.customRules), et remplacent celles-ci.
// Une limite `upTo: null` signifie « sans limite » (dernière tranche).

const OFFICIAL_RULES_BY_INCOME_YEAR = {
  2025: {
    // Tranches par part de quotient familial : jusqu'à `upTo` €, taux en %
    brackets: [
      { upTo: 11_600, rate: 0 },
      { upTo: 29_579, rate: 11 },
      { upTo: 84_577, rate: 30 },
      { upTo: 181_917, rate: 41 },
      { upTo: null, rate: 45 },
    ],
    // Avantage maximal d'une demi-part supplémentaire (enfant à charge)
    familyQuotientCapPerHalfShare: 1_807,
    // Décote : montant, appliquée si l'impôt est inférieur au seuil ; coefficient en %
    discount: {
      single: { amount: 897, threshold: 1_982 },
      couple: { amount: 1_483, threshold: 3_277 },
      rate: 45.25,
    },
    // Déduction forfaitaire de 10 % sur les salaires, par personne
    flatDeduction: { rate: 10, minimum: 509, maximum: 14_555 },
    // Frais de repas (frais réels) : valeur d'un repas pris au foyer, plafond d'une dépense non excessive
    meals: { homeMealValue: 5.45, maximumMealCost: 21.10 },
    // Trajet domicile-travail retenu sans justification particulière (km, aller simple)
    maxCommuteDistance: 40,
    // Dons aux associations : réduction de 66 %, dans la limite de 20 % du revenu imposable
    donations: { rate: 66, incomeLimit: 20 },
    // Barème kilométrique (identique pour les revenus 2023 à 2025) : frais = d × rate + fixed
    mileage: {
      electricBonus: 20,
      scales: {
        car: {
          label: "Voiture",
          powers: {
            3: { label: "3 CV et moins", bands: bands(5_000, 20_000, [0.529, 0.316, 1_065, 0.370]) },
            4: { label: "4 CV", bands: bands(5_000, 20_000, [0.606, 0.340, 1_330, 0.407]) },
            5: { label: "5 CV", bands: bands(5_000, 20_000, [0.636, 0.357, 1_395, 0.427]) },
            6: { label: "6 CV", bands: bands(5_000, 20_000, [0.665, 0.374, 1_457, 0.447]) },
            7: { label: "7 CV et plus", bands: bands(5_000, 20_000, [0.697, 0.394, 1_515, 0.470]) },
          },
        },
        motorcycle: {
          label: "Moto ou scooter de plus de 50 cm³",
          powers: {
            2: { label: "1 ou 2 CV", bands: bands(3_000, 6_000, [0.395, 0.099, 891, 0.248]) },
            5: { label: "3, 4 ou 5 CV", bands: bands(3_000, 6_000, [0.468, 0.082, 1_158, 0.275]) },
            6: { label: "Plus de 5 CV", bands: bands(3_000, 6_000, [0.606, 0.079, 1_583, 0.343]) },
          },
        },
        moped: {
          label: "Cyclomoteur de 50 cm³ et moins",
          powers: {
            1: { label: "Toutes puissances", bands: bands(3_000, 6_000, [0.315, 0.079, 711, 0.198]) },
          },
        },
      },
    },
    // Auto-entreprise : abattement forfaitaire (en % du CA, avec un minimum) ou versement libératoire (en % du CA).
    // L'activité est déduite du taux de cotisations choisi dans Revenus › Auto-entreprise.
    microEnterprise: {
      minAllowance: 305,
      activities: {
        services: { label: "BNC (libéral)", allowance: 34, flatTax: 2.2, contributionRates: [25.6, 23.2] },
        commercialServices: { label: "BIC prestations de services", allowance: 50, flatTax: 1.7, contributionRates: [21.2] },
        sales: { label: "BIC ventes", allowance: 71, flatTax: 1, contributionRates: [12.3] },
      },
    },
  },
};

/** Trois tranches d'un barème kilométrique : d × a ; d × b + fixe ; d × c. */
function bands(firstLimit, secondLimit, [first, second, fixed, third]) {
  return [
    { upTo: firstLimit, rate: first, fixed: 0 },
    { upTo: secondLimit, rate: second, fixed },
    { upTo: null, rate: third, fixed: 0 },
  ];
}

export const OFFICIAL_INCOME_YEARS = Object.keys(OFFICIAL_RULES_BY_INCOME_YEAR).map(Number).sort((a, b) => a - b);

/** Règles officielles d'une année, ou celles de la dernière année connue avant elle. */
export function officialRulesFor(incomeYear) {
  const year = Number(incomeYear);
  const sourceYear = OFFICIAL_INCOME_YEARS.filter((known) => known <= year).at(-1) ?? OFFICIAL_INCOME_YEARS[0];
  return { rules: structuredClone(OFFICIAL_RULES_BY_INCOME_YEAR[sourceYear]), sourceYear };
}

/**
 * Règles applicables aux revenus d'une année.
 * @param customRules  règles modifiées par l'utilisateur, par année de revenus
 * @returns {{ rules, sourceYear, isOfficialYear, isCustom }}
 */
export function taxRulesFor(incomeYear, customRules = {}) {
  const year = Number(incomeYear);
  const { rules, sourceYear } = officialRulesFor(year);
  const custom = customRules?.[year];
  return {
    rules: custom ? mergeRules(rules, custom) : rules,
    sourceYear,
    isOfficialYear: sourceYear === year,
    isCustom: Boolean(custom),
  };
}

/** Superpose les valeurs modifiées aux règles officielles (les listes sont remplacées entières). */
function mergeRules(base, custom) {
  if (Array.isArray(custom) || custom === null || typeof custom !== "object") return custom;
  const merged = { ...base };
  for (const [key, value] of Object.entries(custom)) {
    merged[key] = base?.[key] && typeof base[key] === "object" && !Array.isArray(base[key])
      ? mergeRules(base[key], value)
      : value;
  }
  return merged;
}
