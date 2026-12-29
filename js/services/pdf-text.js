// Texte d'un PDF, lu dans le navigateur avec pdf.js (copie locale dans vendor/pdfjs).
// Le fichier n'est ni envoyé ni conservé : il est lu en mémoire puis oublié.
// pdf.js n'est chargé qu'au premier import.

const PDFJS_URL = new URL("../../vendor/pdfjs/pdf.min.mjs", import.meta.url).href;
const WORKER_URL = new URL("../../vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href;

/** Écart vertical (en points) en dessous duquel deux morceaux de texte sont sur la même ligne. */
const SAME_LINE_TOLERANCE = 3;

let pdfjsPromise;

function loadPdfjs() {
  pdfjsPromise ??= import(PDFJS_URL).then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = WORKER_URL;
    return pdfjs;
  });
  return pdfjsPromise;
}

export class PdfWithoutTextError extends Error {}

/**
 * Lignes de texte d'un PDF, dans l'ordre de lecture (de haut en bas, de gauche à droite).
 * @param file        File choisi par l'utilisateur
 * @param askPassword appelée si le PDF est protégé ; renvoie le mot de passe ou null pour abandonner
 */
export async function readPdfLines(file, { askPassword } = {}) {
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({
    data,
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: pdfjs.VerbosityLevel.ERRORS,
  });

  loadingTask.onPassword = (giveAnswer, reason) => {
    const isRetry = reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD;
    const password = askPassword?.(file.name, isRetry);
    if (password == null) loadingTask.destroy();
    else giveAnswer(password);
  };

  const pdf = await loadingTask.promise;
  try {
    const lines = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      lines.push(...groupIntoLines(content.items));
    }
    if (lines.every((line) => !line.trim())) throw new PdfWithoutTextError(file.name);
    return lines;
  } finally {
    await loadingTask.destroy();
  }
}

/** Regroupe les morceaux de texte d'une page en lignes, d'après leur position. */
function groupIntoLines(items) {
  const pieces = items
    .filter((item) => item.str?.trim())
    .map((item) => ({
      text: item.str,
      x: item.transform[4],
      y: item.transform[5],
      width: item.width,
      fontSize: Math.hypot(item.transform[0], item.transform[1]) || 10,
    }))
    .sort((a, b) => b.y - a.y || a.x - b.x);

  const rows = [];
  for (const piece of pieces) {
    const row = rows.find((candidate) => Math.abs(candidate.y - piece.y) <= SAME_LINE_TOLERANCE);
    if (row) row.pieces.push(piece);
    else rows.push({ y: piece.y, pieces: [piece] });
  }

  return rows
    .sort((a, b) => b.y - a.y)
    .map((row) => {
      const sorted = row.pieces.sort((a, b) => a.x - b.x);
      let line = "";
      let previousEnd = null;
      for (const piece of sorted) {
        // Un espace entre deux morceaux séparés, rien entre les morceaux d'un même mot
        const gap = previousEnd == null ? 0 : piece.x - previousEnd;
        if (line && gap > piece.fontSize * 0.15) line += " ";
        line += piece.text;
        previousEnd = piece.x + piece.width;
      }
      return line.replace(/\s+/g, " ").trim();
    });
}
