// Notification temporaire en bas de l'écran, avec un bouton « Annuler » facultatif.

import { TOAST_DURATION_MS } from "../config.js";
import { byId } from "../utils/dom.js";

let hideTimer = null;

export function showToast(message, { onUndo } = {}) {
  const toast = byId("toast");
  const undoButton = byId("toast-undo");

  byId("toast-message").textContent = message;
  undoButton.hidden = !onUndo;
  undoButton.onclick = () => {
    onUndo?.();
    hideToast();
  };

  toast.hidden = false;
  clearTimeout(hideTimer);
  hideTimer = setTimeout(hideToast, TOAST_DURATION_MS);
}

function hideToast() {
  byId("toast").hidden = true;
}
