// Lecture des revenus à importer : texte d'un bulletin de paie, ou texte simple
// (« mois ; personne ; net imposable ; net versé », une ligne par mois).
// Fonctions pures : elles reçoivent du texte et renvoient des lignes à vérifier
// avant l'import. Rien n'est conservé.

const MONTH_NAMES = [
  ["janvier", "janv"], ["fevrier", "fevr", "fev"], ["mars"], ["avril", "avr"], ["mai"], ["juin"],
  ["juillet", "juil"], ["aout"], ["septembre", "sept"], ["octobre", "oct"], ["novembre", "nov"], ["decembre", "dec"],
];

/** Un montant : « 2 345,67 », « 2.345,67 », « 2345.67 », « 2345 ». */
const AMOUNT_PATTERN = /\d{1,3}(?:[ \u00a0\u202f.]\d{3})+(?:,\d{1,2})?(?!\d)|\d+(?:[.,]\d{1,2})?(?!\d)/g;

/** Minuscules sans accents, pour comparer les libellés et les prénoms. */
export function normalize(text) {
  return [...String(text)]
    .map((character) => character.normalize("NFD").replace(/[\u0300-\u036f]/g, "") || character)
    .join("")
    .toLowerCase();
}

export function parseAmount(text) {
  const cleaned = text.replace(/[ \u00a0\u202f]/g, "");
  // « 2.345,67 » : le point sépare les milliers ; « 2345.67 » : il sépare les décimales.
  const normalized = cleaned.includes(",")
    ? cleaned.replace(/\./g, "").replace(",", ".")
    : cleaned.replace(/\.(\d{3})(?!\d)/g, "$1");
  return Number(normalized);
}

/** Montants d'une ligne, dans l'ordre, avec leur position. */
export function findAmounts(line, { decimalsOnly = false } = {}) {
  const amounts = [];
  for (const match of line.matchAll(AMOUNT_PATTERN)) {
    if (decimalsOnly && !/[.,]\d{2}$/.test(match[0])) continue;
    amounts.push({ value: parseAmount(match[0]), index: match.index, text: match[0] });
  }
  return amounts;
}

const pad = (number) => String(number).padStart(2, "0");

/** Mois « AAAA-MM » trouvé dans un texte, ou null. */
export function findMonth(text) {
  const plain = normalize(text);

  const iso = plain.match(/\b(20\d{2}|19\d{2})-(0[1-9]|1[0-2])\b/);
  if (iso) return `${iso[1]}-${iso[2]}`;

  // « du 01/11/2026 au 30/11/2026 » : le début de la période
  const period = plain.match(/\bdu\s+\d{1,2}[/.-](\d{1,2})[/.-](\d{4})\s+au\b/);
  if (period) return `${period[2]}-${pad(period[1])}`;

  const named = plain.match(/\b([a-z]{3,9})\.?\s+(20\d{2}|19\d{2})\b/g) ?? [];
  for (const candidate of named) {
    const [word, year] = candidate.replace(".", "").split(/\s+/);
    const monthIndex = MONTH_NAMES.findIndex((names) => names.includes(word));
    if (monthIndex >= 0) return `${year}-${pad(monthIndex + 1)}`;
  }

  const numeric = plain.match(/(?<![\d/])(0?[1-9]|1[0-2])[/.-](20\d{2})\b/);
  if (numeric) return `${numeric[2]}-${pad(numeric[1])}`;

  return null;
}

/** La personne du foyer nommée dans le texte : prénom exact, sinon début du prénom (« Seb »). */
export function findPerson(text, people) {
  const words = new Set(normalize(text).split(/[^a-z]+/).filter(Boolean));
  const exact = people.filter((person) => words.has(normalize(person)));
  if (exact.length === 1) return exact[0];

  const byPrefix = people.filter((person) => {
    const name = normalize(person);
    return name.length >= 3 && [...words].some((word) => word.length > name.length && word.startsWith(name));
  });
  return byPrefix.length === 1 ? byPrefix[0] : null;
}

/* ---------- Bulletin de paie ---------- */

const TAXABLE_LABELS = [/\bnet\s+imposable\b/, /\bnet\s+fiscal\b/, /\bmontant\s+imposable\b/]
  .map((pattern) => ({ pattern }));

/** Du plus fiable au moins fiable : le net versé est celui qui arrive sur le compte, après impôt. */
const NET_PAID_LABELS = [
  { pattern: /\bnet\s+(?:paye|verse)\b/ },
  { pattern: /\bmontant\s+net\s+verse\b/ },
  { pattern: /\bnet\s+a\s+payer\b(?!\s+avant)/ },
  { pattern: /\bnet\s+a\s+payer\s+avant\s+impot/, warning: "net versé lu avant impôt sur le revenu : vérifie le montant" },
];

const PERIOD_LINE = /\b(periode|paie du|mois de|salaire de|bulletin de)\b/;

/** Ligne du prélèvement à la source : base, taux, puis montant prélevé en dernier. */
const WITHHOLDING_LINE = /\b(impot sur le revenu preleve a la source|prelevement a la source)\b/;

/** Impôt prélevé à la source : le dernier montant avec centimes de sa ligne (hors cumuls). */
function findWithholding(lines) {
  for (const line of lines) {
    const plain = normalize(line);
    if (/\bcumul/.test(plain) || !WITHHOLDING_LINE.test(plain)) continue;
    const amounts = findAmounts(line.slice(plain.search(WITHHOLDING_LINE)), { decimalsOnly: true });
    if (amounts.length > 0) return amounts.at(-1).value;
  }
  return null;
}

const hasCents = (amount) => /[.,]\d{2}$/.test(amount.text);

/** Une ligne qui ne contient que des montants (valeur placée sous son libellé). */
const isAmountsOnly = (line) => line != null && /\d/.test(line) && !/[a-z]/i.test(line.replace(/eur/gi, ""));

/**
 * Montant qui suit un libellé : le premier montant après le libellé sur la même ligne
 * (avant un éventuel cumul), sinon celui de la ligne suivante si elle ne contient que des montants.
 * Seul ce premier montant compte : plus loin sur la ligne, il peut appartenir à un autre encadré
 * (congés payés, cumuls annuels). Avec decimalsOnly, il doit avoir des centimes.
 */
function amountAfterLabel(lines, pattern, { decimalsOnly }) {
  const globalPattern = new RegExp(pattern.source, "g");
  for (let index = 0; index < lines.length; index += 1) {
    // normalize garde la longueur de la ligne : les positions restent valables sur l'original
    const line = normalize(lines[index]);
    for (const match of line.matchAll(globalPattern)) {
      if (/cumul(?:\s+(?:du|de|des))?\s*$/.test(line.slice(0, match.index))) continue;

      const start = match.index + match[0].length;
      const nextCumul = line.indexOf("cumul", start);
      const segment = lines[index].slice(start, nextCumul === -1 ? undefined : nextCumul);
      const [after] = findAmounts(segment);
      const [below] = !after && isAmountsOnly(lines[index + 1]) ? findAmounts(lines[index + 1]) : [];
      const amount = after ?? below;
      if (amount && (!decimalsOnly || hasCents(amount))) return amount.value;
    }
  }
  return null;
}

/**
 * Premier montant trouvé pour une liste de libellés, du plus fiable au moins fiable.
 * Les montants avec centimes passent d'abord : un bulletin affiche souvent
 * le même montant arrondi dans un encadré récapitulatif.
 */
function findLabelledAmount(lines, labels) {
  for (const decimalsOnly of [true, false]) {
    for (const label of labels) {
      const value = amountAfterLabel(lines, label.pattern, { decimalsOnly });
      if (value != null) return { value, label };
    }
  }
  return null;
}

/**
 * Lit un bulletin de paie à partir de ses lignes de texte.
 * @returns {{month, person, taxable, net, withholding, warnings: string[]}}
 */
export function parsePayslip(lines, { people = [], fileName = "" } = {}) {
  const warnings = [];
  const text = lines.join("\n");

  const periodLines = lines.filter((line) => PERIOD_LINE.test(normalize(line)));
  const month = findMonth(periodLines.join("\n")) ?? findMonth(text) ?? findMonth(fileName);

  const taxable = findLabelledAmount(lines, TAXABLE_LABELS)?.value ?? null;

  const netPaid = findLabelledAmount(lines, NET_PAID_LABELS);
  const net = netPaid?.value ?? null;
  if (netPaid?.label.warning) warnings.push(netPaid.label.warning);

  if (!month) warnings.push("mois non trouvé");
  if (taxable == null) warnings.push("net imposable non trouvé");
  if (net == null) warnings.push("net versé non trouvé");

  return { month, person: findPerson(text, people), taxable, net, withholding: findWithholding(lines), warnings };
}

/* ---------- Texte simple ---------- */

/**
 * Lit un texte simple, une ligne par mois. Le mois et la personne sont facultatifs ;
 * le premier montant est le net imposable, le second le net versé
 * (ou l'inverse si l'en-tête met « versé » avant « imposable »).
 * Une ligne sans mois prend le mois qui suit celui de la ligne précédente.
 */
export function parseIncomeText(text, { people = [] } = {}) {
  const rows = [];
  let netFirst = false;
  let previousMonth = null;

  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    let rest = line;
    const month = findMonth(line);
    if (month) rest = removeMonthText(rest);

    const amounts = findAmounts(rest).filter((amount) => amount.value > 0);
    if (amounts.length === 0) {
      // Ligne d'en-tête : ordre des colonnes
      const plain = normalize(line);
      const taxablePosition = plain.search(/imposable|fiscal/);
      const netPosition = plain.search(/vers|pay/);
      if (taxablePosition >= 0 && netPosition >= 0) netFirst = netPosition < taxablePosition;
      continue;
    }

    const rowMonth = month ?? (previousMonth ? nextMonth(previousMonth) : null);
    previousMonth = rowMonth ?? previousMonth;
    const [first, second] = amounts.map((amount) => amount.value);
    rows.push({
      month: rowMonth,
      person: findPerson(line, people),
      taxable: netFirst ? second ?? null : first,
      net: netFirst ? first : second ?? null,
      warnings: rowMonth ? [] : ["mois à compléter"],
      source: line,
    });
  }
  return rows;
}

function removeMonthText(line) {
  return line
    .replace(/\b(19|20)\d{2}-(0[1-9]|1[0-2])\b/, " ")
    .replace(/\b\d{1,2}[/.-]\d{1,2}[/.-]\d{4}\b/g, " ")
    .replace(/(?<![\d/])(0?[1-9]|1[0-2])[/.-](19|20)\d{2}\b/, " ")
    .replace(/\b[A-Za-zÀ-ÿ]{3,9}\.?\s+(19|20)\d{2}\b/, " ");
}

function nextMonth(month) {
  const [year, monthNumber] = month.split("-").map(Number);
  return monthNumber === 12 ? `${year + 1}-01` : `${year}-${pad(monthNumber + 1)}`;
}
