// Réglages et listes de référence de l'application.

/** Format du fichier coffre et paramètres de chiffrement. */
export const VAULT_FORMAT = "patrimoine-vault";
export const DEFAULT_VAULT_FILE_NAME = "patrimoine.vault";
export const KEY_DERIVATION_ITERATIONS = 600_000;
export const MIN_PASSWORD_LENGTH = 10;

/** Délais. */
export const AUTO_LOCK_DELAY_MS = 15 * 60 * 1000;
export const AUTOSAVE_DELAY_MS = 700;
export const TOAST_DURATION_MS = 6000;

/** Un cours ou un taux plus ancien est signalé comme à mettre à jour. */
export const STALE_AFTER_DAYS = 7;

/** Foyer. */
export const DEFAULT_PEOPLE = ["Sébastien", "Magalie"];
export const SHARED_OWNER = "Commun";
export const HOUSEHOLD_VIEW = "Foyer";
/** Part d'un bien commun dans la vue d'une personne. */
export const SHARED_OWNERSHIP_SHARE = 0.5;

/** Devises. */
export const BASE_CURRENCY = "EUR";
export const CURRENCY_SYMBOLS = { EUR: "€", USD: "$", GBP: "£", CHF: "CHF" };

/** Comptes-titres. */
export const ACCOUNT_TYPES = ["PEA", "CTO", "Autre"];
export const DEFAULT_ACCOUNT_NAME = "PEA";

/**
 * Types d'opérations du journal.
 * `fields` liste les champs du formulaire utiles pour chaque type.
 */
export const TRANSACTION_TYPES = {
  buy: { label: "Achat", fields: ["security", "currency", "exchangeRate", "quantity", "unitPrice", "fees", "sector"] },
  sell: { label: "Vente", fields: ["security", "currency", "exchangeRate", "quantity", "unitPrice", "fees"] },
  dividend: { label: "Dividende", fields: ["security", "currency", "exchangeRate", "amount"] },
  deposit: { label: "Versement", fields: ["amount"] },
  withdrawal: { label: "Retrait", fields: ["amount"] },
  fee: { label: "Frais", fields: ["amount"] },
};

/** Champs obligatoires quand ils sont affichés. */
export const REQUIRED_TRANSACTION_FIELDS = ["security", "quantity", "unitPrice", "amount", "exchangeRate"];

export const SECTOR_SUGGESTIONS = [
  "Énergie", "BTP / matériaux", "Distribution électrique", "Assurance", "Banque",
  "Industrie", "Environnement / services", "Santé", "Consommation", "Technologie",
];

/** Patrimoine. */
export const ASSET_CATEGORIES = ["Épargne", "Liquidités", "Immobilier", "Autre"];
export const STOCKS_CATEGORY = "Actions";
export const CASH_CATEGORY = "Liquidités";
export const WEALTH_CATEGORY_ORDER = ["Actions", "Liquidités", "Épargne", "Immobilier", "Autre"];
export const CATEGORY_COLORS = {
  Actions: "var(--color-category-stocks)",
  Liquidités: "var(--color-category-cash)",
  Épargne: "var(--color-category-savings)",
  Immobilier: "var(--color-category-real-estate)",
  Autre: "var(--color-category-other)",
};

/** Budget. */
export const BUDGET_SECTIONS = [
  "Revenus", "Logement", "Transport", "Enfant", "Vie courante",
  "Abonnements", "Santé", "Loisirs", "Épargne", "Autre",
];
export const BUDGET_INCOME_SECTION = "Revenus";
export const BUDGET_SAVINGS_SECTION = "Épargne";

/** Auto-entreprise : statut d'une entrée de chiffre d'affaires. */
export const BUSINESS_STATUSES = {
  paid: { label: "Encaissé", shortLabel: "Encaissé" },
  invoiced: { label: "Facturé, en attente de paiement", shortLabel: "Facturé", includedByDefault: true },
  inProgress: { label: "En cours, non facturé", shortLabel: "En cours", includedByDefault: false },
  quote: { label: "Devis envoyé", shortLabel: "Devis", includedByDefault: false },
};
export const BUSINESS_RECEIVED_STATUS = "paid";

/**
 * Taux de cotisations sociales des micro-entrepreneurs en 2026 (economie.gouv.fr),
 * appliqués au chiffre d'affaires encaissé. Modifiable dans l'écran Revenus.
 */
export const CONTRIBUTION_RATE_PRESETS = [
  { rate: 25.6, label: "Libéral SSI (BNC) · 25,6 %" },
  { rate: 23.2, label: "Libéral CIPAV (BNC) · 23,2 %" },
  { rate: 21.2, label: "Services commerciaux ou artisanaux (BIC) · 21,2 %" },
  { rate: 12.3, label: "Vente de marchandises (BIC) · 12,3 %" },
];
export const DEFAULT_CONTRIBUTION_RATE = 25.6;

/** Plafond de chiffre d'affaires du régime micro pour les prestations de services (2026, economie.gouv.fr). */
export const MICRO_ENTERPRISE_REVENUE_CAP = 83_600;

/** Nombre maximum d'opérations affichées dans le journal. */
export const MAX_TRANSACTIONS_DISPLAYED = 300;
