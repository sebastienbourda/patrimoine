// Écran de verrouillage : ouvrir un coffre existant ou en créer un nouveau.

import { MIN_PASSWORD_LENGTH } from "../config.js";
import { isCryptoAvailable } from "../core/crypto.js";
import {
  pickVaultFile, prepareNewVault, setPassword, supportsFilePicker, unlockVault, useVaultFile, vaultSession,
} from "../core/vault.js";
import { createEmptyData } from "../core/schema.js";
import { byId } from "../utils/dom.js";

const MODE_OPEN = "open";
const MODE_CREATE = "create";

let currentMode = null;
let onUnlocked = () => {};

/**
 * @param onUnlock appelé avec (données, { isNewVault }) une fois le coffre ouvert
 */
export function initLockScreen({ onUnlock }) {
  onUnlocked = onUnlock;

  if (!isCryptoAvailable()) {
    showError("Ce navigateur ne permet pas le chiffrement ici. Ouvre la page avec Chrome, Edge, Firefox ou Safari récent, en HTTPS.");
    byId("lock-choices").hidden = true;
    return;
  }

  byId("open-vault-button").addEventListener("click", openExistingVault);
  byId("new-vault-button").addEventListener("click", () => {
    prepareNewVault();
    showPasswordForm(MODE_CREATE);
  });
  byId("vault-file-input").addEventListener("change", async (event) => {
    const [file] = event.target.files;
    event.target.value = "";
    if (!file) return;
    await useVaultFile(file);
    showPasswordForm(MODE_OPEN);
  });
  byId("unlock-back-button").addEventListener("click", () => showPasswordForm(null));
  byId("unlock-form").addEventListener("submit", submitPassword);
}

export function showLockScreen() {
  byId("app").hidden = true;
  byId("lock-screen").hidden = false;
  showPasswordForm(null);
}

export function hideLockScreen() {
  byId("lock-screen").hidden = true;
  byId("app").hidden = false;
}

async function openExistingVault() {
  if (!supportsFilePicker) {
    byId("vault-file-input").click();
    return;
  }
  try {
    await pickVaultFile();
    showPasswordForm(MODE_OPEN);
  } catch (error) {
    if (error.name !== "AbortError") showError(error.message);
  }
}

/** Affiche le formulaire de mot de passe (ouverture ou création), ou revient au choix initial. */
function showPasswordForm(mode) {
  currentMode = mode;
  const isCreating = mode === MODE_CREATE;
  const passwordInput = byId("password-input");
  const confirmationInput = byId("password-confirmation-input");

  byId("lock-choices").hidden = Boolean(mode);
  byId("unlock-form").hidden = !mode;
  byId("password-confirmation-field").hidden = !isCreating;
  confirmationInput.required = isCreating;
  passwordInput.autocomplete = isCreating ? "new-password" : "current-password";
  byId("unlock-mode").textContent = isCreating ? "Nouveau coffre" : "Fichier :";
  byId("unlock-file-name").textContent = isCreating ? "" : vaultSession.fileName;
  byId("unlock-button").textContent = isCreating ? "Créer le coffre" : "Déverrouiller";
  showError("");

  if (mode) {
    passwordInput.value = "";
    confirmationInput.value = "";
    passwordInput.focus();
  }
}

async function submitPassword(event) {
  event.preventDefault();
  const password = byId("password-input").value;
  const unlockButton = byId("unlock-button");
  unlockButton.disabled = true;
  showError("");

  try {
    if (currentMode === MODE_CREATE) {
      validateNewPassword(password, byId("password-confirmation-input").value);
      await setPassword(password);
      onUnlocked(createEmptyData(), { isNewVault: true });
    } else {
      showError("Déchiffrement…");
      const data = await unlockVault(password);
      showError("");
      onUnlocked(data, { isNewVault: false });
    }
  } catch (error) {
    showError(error.message);
  } finally {
    unlockButton.disabled = false;
    byId("password-input").value = "";
    byId("password-confirmation-input").value = "";
  }
}

export function validateNewPassword(password, confirmation) {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Choisis au moins ${MIN_PASSWORD_LENGTH} caractères.`);
  }
  if (password !== confirmation) {
    throw new Error("Les deux mots de passe ne correspondent pas.");
  }
}

function showError(message) {
  byId("lock-error").textContent = message;
}
