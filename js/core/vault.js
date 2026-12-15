// Fichier coffre : ouverture, création, enregistrement et fermeture.
// Chrome et Edge écrivent directement dans le fichier ; ailleurs, on télécharge
// une nouvelle copie (ou on passe par la feuille de partage sur iPhone).

import { DEFAULT_VAULT_FILE_NAME, KEY_DERIVATION_ITERATIONS } from "../config.js";
import { createSalt, decryptVault, deriveKey, encryptVault } from "./crypto.js";

const VAULT_FILE_TYPES = [{ description: "Coffre Mon patrimoine", accept: { "application/json": [".vault", ".json"] } }];

export const supportsFilePicker = "showOpenFilePicker" in window;
export const supportsSavePicker = "showSaveFilePicker" in window;
export const isTouchDevice = matchMedia("(pointer: coarse)").matches;

/** Session du coffre ouvert. La clé ne quitte jamais la mémoire de la page. */
export const vaultSession = {
  key: null,
  salt: null,
  iterations: KEY_DERIVATION_ITERATIONS,
  fileHandle: null,
  fileName: DEFAULT_VAULT_FILE_NAME,
  pendingFileText: null,
  lastSavedAt: null,
};

export const isVaultOpen = () => Boolean(vaultSession.key);
export const canWriteDirectly = () => Boolean(vaultSession.fileHandle);

/** Choix du fichier avec la fenêtre système (Chrome, Edge). */
export async function pickVaultFile() {
  const [handle] = await window.showOpenFilePicker({ types: VAULT_FILE_TYPES });
  vaultSession.fileHandle = handle;
  vaultSession.fileName = handle.name;
  vaultSession.pendingFileText = await (await handle.getFile()).text();
}

/** Fichier choisi avec un champ classique (Safari, Firefox, iPhone). */
export async function useVaultFile(file) {
  vaultSession.fileHandle = null;
  // « patrimoine (1).vault » redevient « patrimoine.vault » après un téléchargement en double.
  vaultSession.fileName = file.name.replace(/\s*\(\d+\)(?=\.vault$)/, "");
  vaultSession.pendingFileText = await file.text();
}

export function prepareNewVault() {
  vaultSession.fileHandle = null;
  vaultSession.fileName = DEFAULT_VAULT_FILE_NAME;
  vaultSession.pendingFileText = null;
}

/** Déchiffre le fichier choisi et renvoie ses données. */
export async function unlockVault(password) {
  const { data, key, salt, iterations } = await decryptVault(vaultSession.pendingFileText, password);
  Object.assign(vaultSession, { key, salt, iterations, pendingFileText: null, lastSavedAt: null });
  return data;
}

/** Crée la clé d'un nouveau coffre, ou une nouvelle clé après un changement de mot de passe. */
export async function setPassword(password) {
  vaultSession.salt = createSalt();
  vaultSession.iterations = KEY_DERIVATION_ITERATIONS;
  vaultSession.key = await deriveKey(password, vaultSession.salt, vaultSession.iterations);
}

export function closeVault() {
  Object.assign(vaultSession, {
    key: null, salt: null, fileHandle: null, pendingFileText: null, lastSavedAt: null,
  });
}

/**
 * Chiffre et enregistre les données.
 * Renvoie la façon dont le fichier a été enregistré : "file", "share", "download" ou "cancelled".
 */
export async function saveVault(data, { chooseLocation = false } = {}) {
  const fileText = await encryptVault(data, vaultSession);

  try {
    if (chooseLocation && supportsSavePicker) {
      vaultSession.fileHandle = await window.showSaveFilePicker({
        suggestedName: vaultSession.fileName,
        types: VAULT_FILE_TYPES,
      });
      vaultSession.fileName = vaultSession.fileHandle.name;
    }

    let method;
    if (vaultSession.fileHandle) {
      await writeToFile(vaultSession.fileHandle, fileText);
      method = "file";
    } else if (await shareFile(fileText)) {
      method = "share";
    } else {
      downloadFile(fileText, vaultSession.fileName);
      method = "download";
    }
    vaultSession.lastSavedAt = new Date();
    return method;
  } catch (error) {
    if (error.name === "AbortError") return "cancelled";
    throw error;
  }
}

async function writeToFile(handle, text) {
  const writable = await handle.createWritable();
  await writable.write(new Blob([text], { type: "application/json" }));
  await writable.close();
}

/** Sur mobile, ouvre la feuille de partage (« Enregistrer dans Fichiers »). */
async function shareFile(text) {
  if (!isTouchDevice || !navigator.canShare) return false;
  const file = new File([text], vaultSession.fileName, { type: "application/octet-stream" });
  if (!navigator.canShare({ files: [file] })) return false;
  try {
    await navigator.share({ files: [file] });
    return true;
  } catch (error) {
    if (error.name === "AbortError") throw error;
    return false;
  }
}

/** Télécharge un texte sous forme de fichier. */
export function downloadFile(text, fileName, type = "application/octet-stream") {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 4000);
}
