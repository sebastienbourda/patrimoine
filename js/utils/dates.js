// Dates au format ISO (« 2026-12-15 ») et mois (« 2026-12 »), toujours en heure locale.

const MONTH_SHORT_NAMES = [
  "janv.", "févr.", "mars", "avr.", "mai", "juin",
  "juil.", "août", "sept.", "oct.", "nov.", "déc.",
];
const MILLISECONDS_PER_DAY = 86_400_000;

const pad = (number) => String(number).padStart(2, "0");

/** Date du jour : « 2026-12-15 ». */
export function todayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Mois en cours : « 2026-12 ». */
export function currentMonth() {
  return todayIso().slice(0, 7);
}

/** Année en cours : « 2026 ». */
export function currentYear() {
  return todayIso().slice(0, 4);
}

/** « 2026-12-15 » → « 15/12/2026 ». */
export function formatDate(isoDate) {
  if (!isoDate) return "";
  const [year, month, day] = isoDate.split("-");
  return `${day}/${month}/${year}`;
}

/** Nombre de jours écoulés depuis une date ; Infinity si la date est absente. */
export function daysSince(isoDate) {
  if (!isoDate) return Infinity;
  return (new Date(todayIso()) - new Date(isoDate)) / MILLISECONDS_PER_DAY;
}

/** Nom court d'un mois à partir de son index (0 = janvier). */
export function monthShortName(monthIndex) {
  return MONTH_SHORT_NAMES[monthIndex];
}

/** « 2026-12 » → « déc. 2026 ». */
export function monthLabel(month) {
  const [year, monthNumber] = month.split("-");
  return `${MONTH_SHORT_NAMES[Number(monthNumber) - 1]} ${year}`;
}

/** « 2026-01 » → « 2025-12 ». */
export function previousMonth(month) {
  let [year, monthNumber] = month.split("-").map(Number);
  monthNumber -= 1;
  if (monthNumber === 0) {
    monthNumber = 12;
    year -= 1;
  }
  return `${year}-${pad(monthNumber)}`;
}

/** Les douze mois d'une année : ["2026-01", …, "2026-12"]. */
export function monthsOfYear(year) {
  return Array.from({ length: 12 }, (_, index) => `${year}-${pad(index + 1)}`);
}

/** Années présentes dans une liste de dates ou de mois, plus l'année en cours, de la plus récente à la plus ancienne. */
export function yearsFrom(datesOrMonths) {
  const years = new Set(datesOrMonths.map((value) => value.slice(0, 4)));
  years.add(currentYear());
  return [...years].sort().reverse();
}
