// Point d'entrée : relie l'écran de verrouillage, la barre du haut et les écrans,
// gère l'enregistrement (automatique quand c'est possible) et le verrouillage.

import { AUTO_LOCK_DELAY_MS, AUTOSAVE_DELAY_MS, MIN_PASSWORD_LENGTH } from "./config.js";
import { buildModel } from "./core/model.js";
import {
  appState, clearData, commitChange, loadData, markSaved, markUnsaved, onDataChange, onRender, requestRender,
} from "./core/store.js";
import {
  canWriteDirectly, closeVault, downloadFile, isVaultOpen, saveVault, setPassword, supportsSavePicker,
} from "./core/vault.js";
import { todayIso } from "./utils/dates.js";
import { initAppBar, renderAppBar } from "./ui/app-bar.js";
import { renderHouseholdOptions } from "./ui/household-options.js";
import { hideLockScreen, initLockScreen, showLockScreen } from "./ui/lock-screen.js";
import { initNavigation, onScreenChange, screenFromAddress, showScreen } from "./ui/navigation.js";
import { showToast } from "./ui/toast.js";
import { initAccounts, renderAccounts } from "./views/accounts-view.js";
import { initAssets, renderAssets } from "./views/assets-view.js";
import { initBudget, renderBudget } from "./views/budget-view.js";
import { initFamilyDebts, renderFamilyDebts } from "./views/family-debts-view.js";
import { initIncome, renderIncome, resetIncomeYear } from "./views/income-view.js";
import { initJournal, renderJournal } from "./views/journal-view.js";
import { initOverview, renderOverview } from "./views/overview-view.js";
import { initPositions, renderPositions } from "./views/positions-view.js";
import { initStatements, renderStatements, resetStatementMonth } from "./views/statements-view.js";

const VIEWS = [
  { init: initOverview, render: renderOverview },
  { init: initPositions, render: renderPositions },
  { init: initAccounts, render: renderAccounts },
  { init: initJournal, render: renderJournal },
  { init: initStatements, render: renderStatements },
  { init: initAssets, render: renderAssets },
  { init: initBudget, render: renderBudget },
  { init: initFamilyDebts, render: renderFamilyDebts },
  { init: initIncome, render: renderIncome },
];

let autosaveTimer = null;
let autoLockTimer = null;

function start() {
  initNavigation();
  VIEWS.forEach((view) => view.init());
  initLockScreen({ onUnlock: openApp });
  initAppBar({
    save: () => save(),
    saveAs: () => save({ chooseLocation: true }),
    changePassword,
    importJson,
    exportJson,
    lock,
  });

  onRender(renderApp);
  onDataChange(scheduleAutosave);
  onScreenChange(requestRender);

  ["pointerdown", "keydown", "scroll"].forEach((eventName) =>
    addEventListener(eventName, restartAutoLockTimer, { passive: true }));
  addEventListener("beforeunload", warnAboutUnsavedChanges);
  registerServiceWorker();
}

function renderApp() {
  if (!isVaultOpen()) return;
  const model = buildModel();
  renderAppBar(model);
  renderHouseholdOptions(model.data);
  VIEWS.forEach((view) => view.render(model));
}

/* ---------- Ouverture et verrouillage ---------- */

async function openApp(data, { isNewVault }) {
  loadData(data);
  resetStatementMonth();
  resetIncomeYear();
  hideLockScreen();
  showScreen(screenFromAddress());
  window.scrollTo(0, 0);
  renderApp();
  restartAutoLockTimer();

  if (isNewVault) {
    // Avec Chrome ou Edge, on demande tout de suite où créer le fichier.
    if (supportsSavePicker) await save({ chooseLocation: true });
    else markUnsaved();
  }
}

function lock() {
  const willLoseChanges = appState.hasUnsavedChanges && !canWriteDirectly();
  if (willLoseChanges && !confirm("Des modifications ne sont pas enregistrées. Verrouiller quand même ?")) return;

  clearTimeout(autosaveTimer);
  closeVault();
  clearData();
  showLockScreen();
}

/** Verrouillage automatique après une période sans activité, sauf si des modifications seraient perdues. */
function restartAutoLockTimer() {
  clearTimeout(autoLockTimer);
  autoLockTimer = setTimeout(() => {
    const wouldLoseChanges = appState.hasUnsavedChanges && !canWriteDirectly();
    if (isVaultOpen() && !wouldLoseChanges) lock();
  }, AUTO_LOCK_DELAY_MS);
}

function warnAboutUnsavedChanges(event) {
  if (isVaultOpen() && appState.hasUnsavedChanges) {
    event.preventDefault();
    event.returnValue = "";
  }
}

/* ---------- Enregistrement ---------- */

function scheduleAutosave() {
  if (!canWriteDirectly()) return;
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => save(), AUTOSAVE_DELAY_MS);
}

const SAVE_MESSAGES = {
  share: "Choisis « Enregistrer dans Fichiers » et remplace l'ancien coffre",
  download: "Fichier téléchargé : remplace l'ancien par celui-ci",
};

async function save({ chooseLocation = false } = {}) {
  if (!isVaultOpen()) return;
  try {
    const method = await saveVault(appState.data, { chooseLocation });
    if (method === "cancelled") return;
    markSaved();
    if (SAVE_MESSAGES[method]) showToast(SAVE_MESSAGES[method]);
  } catch (error) {
    markUnsaved();
    showToast(`Échec de l'enregistrement : ${error.message}`);
  }
}

async function changePassword() {
  const password = prompt(`Nouveau mot de passe (${MIN_PASSWORD_LENGTH} caractères minimum)`);
  if (password == null) return;
  if (password.length < MIN_PASSWORD_LENGTH) {
    showToast("Mot de passe trop court");
    return;
  }
  if (prompt("Confirme le nouveau mot de passe") !== password) {
    showToast("Les mots de passe ne correspondent pas");
    return;
  }
  await setPassword(password);
  commitChange();
  showToast("Mot de passe changé : pense à enregistrer");
}

/* ---------- Import et export en clair ---------- */

async function importJson(file) {
  let imported;
  try {
    imported = JSON.parse(await file.text());
  } catch {
    showToast("Fichier JSON non reconnu");
    return;
  }
  const transactions = imported.transactions ?? imported.tx;
  if (!Array.isArray(transactions)) {
    showToast("Fichier JSON non reconnu");
    return;
  }
  if (!confirm(`Remplacer les données actuelles par celles de « ${file.name} » (${transactions.length} opérations) ?`)) return;

  loadData(imported);
  commitChange();
  showToast("Import terminé : tu peux supprimer le fichier JSON en clair");
}

function exportJson() {
  if (!confirm("L'export en clair n'est pas chiffré : n'importe qui pourra le lire. Continuer ?")) return;
  downloadFile(JSON.stringify(appState.data, null, 1), `patrimoine-export-${todayIso()}.json`, "application/json");
}

/* ---------- Hors ligne ---------- */

function registerServiceWorker() {
  if (!("serviceWorker" in navigator) || location.protocol !== "https:") return;
  addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}

start();
