// Revenus › Import : bulletins de paie en PDF, fichier texte ou texte collé.
// Les montants lus sont montrés dans un tableau modifiable ; rien n'est ajouté
// au coffre avant « Importer ». Les fichiers sont lus en mémoire puis oubliés.

import { parseIncomeText, parsePayslip } from "../core/income-import.js";
import { appState, commitChange } from "../core/store.js";
import { PdfWithoutTextError, readPdfLines } from "../services/pdf-text.js";
import { monthLabel } from "../utils/dates.js";
import { byId } from "../utils/dom.js";
import { createId } from "../utils/ids.js";
import { escapeHtml, formatEuros, pluralize } from "../utils/format.js";
import { showToast } from "../ui/toast.js";

/**
 * Lignes en attente d'import :
 * {id, source, month, person, personFound, taxable, net, withholding, warnings, included}
 */
let pendingRows = [];
let onImported = () => {};

export function initIncomeImport({ onImport } = {}) {
  onImported = onImport ?? onImported;

  byId("income-import-open").addEventListener("click", () => openPanel());
  byId("income-import-close").addEventListener("click", closePanel);
  byId("income-import-choose").addEventListener("click", () => byId("income-import-files").click());
  byId("income-import-files").addEventListener("change", (event) => {
    readFiles([...event.target.files]);
    event.target.value = "";
  });
  byId("income-import-parse").addEventListener("click", readPastedText);
  byId("income-import-person").addEventListener("change", applyDefaultPerson);
  byId("income-import-confirm").addEventListener("click", importRows);
  byId("income-import-clear").addEventListener("click", clearRows);

  const list = byId("income-import-list");
  list.addEventListener("change", updateRowFromInput);
  list.addEventListener("click", (event) => {
    const button = event.target.closest("[data-action=remove]");
    if (!button) return;
    pendingRows = pendingRows.filter((row) => row.id !== button.closest("[data-id]").dataset.id);
    renderReview();
  });

  initDragAndDrop(byId("income-import-drop"));
}

function openPanel() {
  byId("income-import").hidden = false;
  byId("income-import-open").hidden = true;
  byId("income-import").scrollIntoView({ block: "start", behavior: "smooth" });
}

function closePanel() {
  clearRows();
  byId("income-import").hidden = true;
  byId("income-import-open").hidden = false;
}

function clearRows() {
  pendingRows = [];
  byId("income-import-text").value = "";
  renderReview();
}

function initDragAndDrop(zone) {
  zone.addEventListener("dragover", (event) => {
    event.preventDefault();
    zone.classList.add("is-dragging");
  });
  zone.addEventListener("dragleave", () => zone.classList.remove("is-dragging"));
  zone.addEventListener("drop", (event) => {
    event.preventDefault();
    zone.classList.remove("is-dragging");
    readFiles([...event.dataTransfer.files]);
  });
}

/* ---------- Lecture ---------- */

const people = () => appState.data.people;
const defaultPerson = () => byId("income-import-person").value || people()[0];
const isPdf = (file) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

async function readFiles(files) {
  if (files.length === 0) return;
  setStatus(`Lecture de ${pluralize(files.length, "fichier")}…`);

  for (const file of files) {
    try {
      if (isPdf(file)) addPayslip(file.name, await readPdfLines(file, { askPassword }));
      else addTextRows(await file.text(), file.name);
    } catch (error) {
      addUnreadableFile(file.name, error);
    }
  }
  renderReview();
}

function askPassword(fileName, isRetry) {
  const message = isRetry
    ? `Mot de passe incorrect pour « ${fileName} ». Réessaie :`
    : `« ${fileName} » est protégé par un mot de passe :`;
  return window.prompt(message);
}

function addPayslip(fileName, lines) {
  const payslip = parsePayslip(lines, { people: people(), fileName });
  addRow({ ...payslip, source: fileName });
}

function addTextRows(text, sourceName) {
  const rows = parseIncomeText(text, { people: people() });
  if (rows.length === 0) {
    addRow({ source: sourceName, warnings: ["aucun montant trouvé"] });
    return;
  }
  for (const row of rows) addRow({ ...row, source: sourceName ? `${sourceName} · ${row.source}` : row.source });
}

function addUnreadableFile(fileName, error) {
  const reason = error instanceof PdfWithoutTextError
    ? "PDF sans texte (bulletin scanné) : complète les montants à la main"
    : error?.name === "PasswordException" ? "PDF protégé : mot de passe non donné" : "fichier illisible";
  addRow({ source: fileName, warnings: [reason] });
}

function readPastedText() {
  const text = byId("income-import-text").value;
  if (!text.trim()) return;
  addTextRows(text, "");
  byId("income-import-text").value = "";
  renderReview();
}

function addRow({ source, month = null, person = null, taxable = null, net = null, withholding = null, warnings = [] }) {
  pendingRows.push({
    id: createId(),
    source,
    month,
    person: person ?? defaultPerson(),
    personFound: Boolean(person),
    taxable,
    net,
    withholding,
    warnings,
    included: true,
  });
}

function applyDefaultPerson() {
  for (const row of pendingRows) if (!row.personFound) row.person = defaultPerson();
  renderReview();
}

function updateRowFromInput(event) {
  const input = event.target;
  const row = pendingRows.find((candidate) => candidate.id === input.closest("[data-id]")?.dataset.id);
  if (!row) return;

  const name = input.dataset.field;
  if (name === "included") row.included = input.checked;
  else if (name === "person") {
    row.person = input.value;
    row.personFound = true;
  } else if (name === "taxable" || name === "net" || name === "withholding") {
    const value = input.value.trim().replace(/\s/g, "").replace(",", ".");
    row[name] = value === "" ? null : Number(value);
  } else row[name] = input.value || null;
  refreshStatuses();
}

/* ---------- Vérification ---------- */

const entryKey = (month, person) => `${month}|${person}`;
const isComplete = (row) => Boolean(row.month) && Number.isFinite(row.taxable) && row.taxable > 0;

/** État de chaque ligne : nouvelle, remplace un mois saisi, déjà identique, en double, incomplète. */
function reviewRows() {
  const existing = new Map(appState.data.income.map((entry) => [entryKey(entry.month, entry.person), entry]));
  const seen = new Set();

  return pendingRows.map((row) => {
    if (!isComplete(row)) return { row, status: "incomplete", label: "À compléter" };

    const key = entryKey(row.month, row.person);
    if (row.included && seen.has(key)) return { row, status: "duplicate", label: "En double dans l'import" };
    if (row.included) seen.add(key);

    const current = existing.get(key);
    if (!current) return { row, status: "new", label: "Nouveau" };
    const sameAmounts = Number(current.taxable) === row.taxable && (current.net ?? null) === (row.net ?? null);
    const sameWithholding = row.withholding == null || Number(current.withholding ?? NaN) === row.withholding;
    if (sameAmounts && sameWithholding) return { row, status: "same", label: "Déjà saisi" };
    if (sameAmounts) return { row, status: "replace", label: "Ajoute l'impôt prélevé" };
    return { row, status: "replace", label: `Remplace ${formatEuros(Number(current.taxable))}` };
  });
}

const importableStatuses = new Set(["new", "replace"]);
const rowsToImport = () => reviewRows().filter(({ row, status }) => row.included && importableStatuses.has(status));

/* ---------- Affichage ---------- */

function setStatus(text) {
  byId("income-import-review").hidden = false;
  byId("income-import-status").textContent = text;
}

function renderReview() {
  const review = byId("income-import-review");
  review.hidden = pendingRows.length === 0;
  if (review.hidden) return;

  byId("income-import-list").innerHTML = reviewRows().map(renderRow).join("");
  refreshStatuses();
}

/** Met à jour les états et le bouton sans reconstruire le tableau (le champ en cours garde le focus). */
function refreshStatuses() {
  const reviewed = reviewRows();
  const importCount = rowsToImport().length;
  const toComplete = reviewed.filter(({ status }) => status === "incomplete").length;

  byId("income-import-status").textContent = [
    `${pluralize(importCount, "mois", "mois")} à importer`,
    toComplete ? `${toComplete} à compléter` : "",
  ].filter(Boolean).join(" · ");

  const confirm = byId("income-import-confirm");
  confirm.disabled = importCount === 0;
  confirm.textContent = importCount ? `Importer ${pluralize(importCount, "mois", "mois")}` : "Importer";

  for (const item of reviewed) {
    const card = byId("income-import-list").querySelector(`[data-id="${item.row.id}"]`);
    if (!card) continue;
    card.classList.toggle("is-excluded", !item.row.included);
    card.querySelector("[data-status]").innerHTML = statusCell(item);
  }
}

function statusCell({ row, status, label }) {
  const warnings = row.warnings.length
    ? `<span class="import-warnings">${escapeHtml(row.warnings.join(" · "))}</span>`
    : "";
  return `<span class="import-status import-status--${status}">${escapeHtml(label)}</span>${warnings}`;
}

function renderRow(item) {
  const { row } = item;
  const personOptions = people()
    .map((person) => `<option${person === row.person ? " selected" : ""}>${escapeHtml(person)}</option>`)
    .join("");
  const amountField = (name, label) => `<label class="field">${label}
    <input type="text" inputmode="decimal" data-field="${name}" value="${formatInputAmount(row[name])}"></label>`;

  return `<li class="import-row${row.included ? "" : " is-excluded"}" data-id="${row.id}">
    <div class="import-row__head">
      <label class="import-row__include">
        <input class="import-row__check" type="checkbox" data-field="included" ${row.included ? "checked" : ""}>
        <span class="import-row__source" title="${escapeHtml(row.source)}">${escapeHtml(row.source)}</span>
      </label>
      <button class="text-button" type="button" data-action="remove">Retirer</button>
    </div>
    <div class="import-row__status" data-status>${statusCell(item)}</div>
    <div class="import-row__fields">
      <label class="field">Mois<input type="month" data-field="month" value="${row.month ?? ""}"></label>
      <label class="field">Personne<select data-field="person">${personOptions}</select></label>
      ${amountField("taxable", "Net imposable (€)")}
      ${amountField("net", "Net versé (€)")}
      ${amountField("withholding", "Impôt prélevé (€)")}
    </div>
  </li>`;
}

/** « 2864,10 » dans les champs : virgule et centimes, comme sur le bulletin. */
function formatInputAmount(value) {
  if (value == null) return "";
  return (Number.isInteger(value) ? String(value) : value.toFixed(2)).replace(".", ",");
}

/* ---------- Import ---------- */

function importRows() {
  const rows = rowsToImport().map(({ row }) => row);
  if (rows.length === 0) return;

  const income = appState.data.income;
  const previousEntries = income.map((entry) => ({ ...entry }));

  for (const row of rows) {
    const existing = income.find((entry) => entry.month === row.month && entry.person === row.person);
    if (existing) {
      existing.taxable = row.taxable;
      existing.net = row.net;
      if (row.withholding != null) existing.withholding = row.withholding;
    } else {
      income.push({
        id: createId(), month: row.month, person: row.person,
        taxable: row.taxable, net: row.net, withholding: row.withholding, note: "",
      });
    }
  }

  const latestMonth = rows.map((row) => row.month).sort().at(-1);
  commitChange();
  onImported(latestMonth);
  closePanel();

  showToast(`${pluralize(rows.length, "mois", "mois")} importés, jusqu'à ${monthLabel(latestMonth)}`, {
    onUndo: () => {
      appState.data.income = previousEntries;
      commitChange();
    },
  });
}
