// Chiffrement du coffre : clé dérivée du mot de passe (PBKDF2-SHA256), puis AES-GCM 256 bits.
// Le fichier produit est un JSON lisible qui ne contient que des données chiffrées.

import { KEY_DERIVATION_ITERATIONS, VAULT_FORMAT } from "../config.js";

const ENVELOPE_VERSION = 1;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const BASE64_CHUNK = 32_768;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export class VaultError extends Error {}

export function isCryptoAvailable() {
  return Boolean(globalThis.crypto?.subtle);
}

export function createSalt() {
  return crypto.getRandomValues(new Uint8Array(SALT_BYTES));
}

export async function deriveKey(password, salt, iterations = KEY_DERIVATION_ITERATIONS) {
  const passwordKey = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    passwordKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Chiffre les données et renvoie le contenu du fichier coffre. */
export async function encryptVault(data, { key, salt, iterations }) {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const cipherText = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(JSON.stringify(data)));
  return JSON.stringify({
    format: VAULT_FORMAT,
    v: ENVELOPE_VERSION,
    kdf: { name: "PBKDF2", hash: "SHA-256", iter: iterations },
    salt: toBase64(salt),
    iv: toBase64(iv),
    ct: toBase64(cipherText),
    saved: new Date().toISOString(),
  });
}

/** Déchiffre un fichier coffre. Lève une VaultError avec un message lisible en cas d'échec. */
export async function decryptVault(fileText, password) {
  const envelope = parseEnvelope(fileText);
  const salt = fromBase64(envelope.salt);
  const iterations = envelope.kdf?.iter || KEY_DERIVATION_ITERATIONS;
  const key = await deriveKey(password, salt, iterations);

  let plainText;
  try {
    plainText = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(envelope.iv) }, key, fromBase64(envelope.ct));
  } catch {
    throw new VaultError("Mot de passe incorrect, ou fichier abîmé.");
  }
  return { data: JSON.parse(decoder.decode(plainText)), key, salt, iterations };
}

function parseEnvelope(fileText) {
  let envelope;
  try {
    envelope = JSON.parse(fileText);
  } catch {
    envelope = null;
  }
  if (envelope?.format !== VAULT_FORMAT) {
    throw new VaultError("Ce fichier n'est pas un coffre Mon patrimoine.");
  }
  return envelope;
}

function toBase64(bytes) {
  const array = new Uint8Array(bytes);
  let binary = "";
  for (let index = 0; index < array.length; index += BASE64_CHUNK) {
    binary += String.fromCharCode(...array.subarray(index, index + BASE64_CHUNK));
  }
  return btoa(binary);
}

function fromBase64(text) {
  return Uint8Array.from(atob(text), (character) => character.charCodeAt(0));
}
