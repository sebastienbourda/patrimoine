// Barre du haut : choix de la vue (foyer ou personne), bouton d'enregistrement et menu.

import { HOUSEHOLD_VIEW } from "../config.js";
import { appState, setViewer } from "../core/store.js";
import { canWriteDirectly, isTouchDevice, vaultSession } from "../core/vault.js";
import { byId, setSelectOptions } from "../utils/dom.js";

/**
 * @param actions  { save, saveAs, changePassword, importJson, exportJson, lock }
 */
export function initAppBar(actions) {
  const menu = byId("app-menu");
  const menuActions = {
    "save-as-button": actions.saveAs,
    "change-password-button": actions.changePassword,
    "import-button": () => byId("import-file-input").click(),
    "export-button": actions.exportJson,
    "lock-button": actions.lock,
  };

  byId("save-button").addEventListener("click", actions.save);
  byId("viewer-select").addEventListener("change", (event) => setViewer(event.target.value));

  for (const [buttonId, action] of Object.entries(menuActions)) {
    byId(buttonId).addEventListener("click", () => {
      menu.open = false;
      action();
    });
  }

  byId("import-file-input").addEventListener("change", (event) => {
    const [file] = event.target.files;
    event.target.value = "";
    if (file) actions.importJson(file);
  });

  // Fermer le menu en cliquant ailleurs.
  document.addEventListener("click", (event) => {
    if (menu.open && !menu.contains(event.target)) menu.open = false;
  });
}

export function renderAppBar(model) {
  const viewers = [HOUSEHOLD_VIEW, ...model.data.people];
  setSelectOptions(byId("viewer-select"), viewers, { fallback: HOUSEHOLD_VIEW });
  byId("viewer-select").value = appState.viewer;
  renderSaveState();
}

function renderSaveState() {
  const hasChanges = appState.hasUnsavedChanges;
  const status = describeSaveState(hasChanges);
  const saveButton = byId("save-button");

  saveButton.classList.toggle("has-unsaved-changes", hasChanges);
  saveButton.title = status;
  byId("save-status").textContent = status;
  byId("save-button-label").textContent = hasChanges
    ? (canWriteDirectly() ? "Enregistrement…" : "Enregistrer")
    : "Enregistré";
}

function describeSaveState(hasChanges) {
  if (hasChanges) {
    return canWriteDirectly() ? "Enregistrement…" : "Modifications non enregistrées";
  }
  if (!vaultSession.lastSavedAt) {
    return `Fichier ${vaultSession.fileName} ouvert`;
  }
  const time = vaultSession.lastSavedAt.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  return isTouchDevice ? `Enregistré à ${time}` : `Enregistré dans ${vaultSession.fileName} à ${time}`;
}
