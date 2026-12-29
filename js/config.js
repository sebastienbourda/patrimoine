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

/** Primes hors bulletin de paie (épargne salariale) : type et destination. */
export const BONUS_TYPES = {
  quarterly: { label: "Prime trimestrielle" },
  profitSharing: { label: "Intéressement" },
  participation: { label: "Participation" },
  other: { label: "Autre prime" },
};
export const BONUS_DESTINATIONS = {
  paid: { label: "Versée sur le compte", shortLabel: "Versée" },
  invested: { label: "Placée (PEE, PER…)", shortLabel: "Placée" },
};
/** Écart toléré (en mois) entre une prime de l'an passé et celle de cette année pour les rapprocher. */
export const BONUS_MONTH_TOLERANCE = 1;

/** Budget. */
export const BUDGET_SECTIONS = [
  "Revenus", "Logement", "Transport", "Enfant", "Vie courante",
  "Abonnements", "Santé", "Loisirs", "Épargne", "Autre",
];
export const BUDGET_INCOME_SECTION = "Revenus";
export const BUDGET_SAVINGS_SECTION = "Épargne";

/** Couleur de chaque rubrique dans la barre de répartition du budget. */
export const BUDGET_SECTION_COLORS = {
  Logement: "var(--color-category-real-estate)",
  Transport: "light-dark(#3f7fbf, #6fa8dc)",
  Enfant: "light-dark(#c06c84, #e39bb0)",
  "Vie courante": "light-dark(#b07a2a, #d9a65a)",
  Abonnements: "light-dark(#7a5fb0, #a993d6)",
  Santé: "light-dark(#2f9a8a, #63c7b6)",
  Loisirs: "light-dark(#c9a227, #d9b84a)",
  Autre: "var(--color-category-other)",
  [BUDGET_SAVINGS_SECTION]: "var(--color-accent)",
};
export const BUDGET_LEFTOVER_COLOR = "var(--color-category-savings)";

/** Périodicité d'une ligne de budget : le montant saisi est ramené au mois. */
export const BUDGET_FREQUENCIES = {
  monthly: { label: "par mois", shortLabel: "/mois", perYear: 12 },
  quarterly: { label: "par trimestre", shortLabel: "/trimestre", perYear: 4 },
  yearly: { label: "par an", shortLabel: "/an", perYear: 1 },
};
export const DEFAULT_BUDGET_FREQUENCY = "monthly";

/** D'où viennent les revenus du budget. */
export const BUDGET_INCOME_SOURCES = {
  usual: { label: "Salaires habituels", hint: "salaire net habituel de chacun, sans les primes" },
  average: { label: "Moyenne de l'année", hint: "estimation de l'année divisée par 12, primes comprises" },
  manual: { label: "Saisie manuelle", hint: "uniquement les lignes de revenus saisies ici" },
};
export const DEFAULT_BUDGET_INCOME_SOURCE = "usual";

/** Mensualités de crédit, reconnues à leur libellé, pour le taux d'endettement. */
export const LOAN_LABEL_PATTERN = /\b(pr[eê]t|cr[ée]dit|emprunt|leasing|lld|loa)\b/i;
/** Taux d'endettement maximal retenu par les banques (HCSF). */
export const MAX_DEBT_RATIO = 35;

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
