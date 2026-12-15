// État de l'application : données du coffre, vue choisie, modifications non enregistrées.
// Les écrans modifient `appState.data` puis appellent `commitChange()`.

import { HOUSEHOLD_VIEW } from "../config.js";
import { createEmptyData, normalizeData } from "./schema.js";

export const appState = {
  data: createEmptyData(),
  /** « Foyer » ou le nom d'un membre du foyer. */
  viewer: HOUSEHOLD_VIEW,
  hasUnsavedChanges: false,
};

const renderListeners = new Set();
const changeListeners = new Set();

/** Appelé à chaque fois que l'écran doit être redessiné. */
export function onRender(listener) {
  renderListeners.add(listener);
}

/** Appelé à chaque modification des données (pour l'enregistrement automatique). */
export function onDataChange(listener) {
  changeListeners.add(listener);
}

export function requestRender() {
  renderListeners.forEach((listener) => listener());
}

/** À appeler après toute modification de `appState.data`. */
export function commitChange() {
  appState.hasUnsavedChanges = true;
  changeListeners.forEach((listener) => listener());
  requestRender();
}

/** Remplace toutes les données (ouverture d'un coffre, import). */
export function loadData(rawData) {
  appState.data = normalizeData(rawData);
  appState.viewer = HOUSEHOLD_VIEW;
  appState.hasUnsavedChanges = false;
}

export function clearData() {
  appState.data = createEmptyData();
  appState.viewer = HOUSEHOLD_VIEW;
  appState.hasUnsavedChanges = false;
}

export function setViewer(viewer) {
  appState.viewer = viewer;
  requestRender();
}

export function markSaved() {
  appState.hasUnsavedChanges = false;
  requestRender();
}

export function markUnsaved() {
  appState.hasUnsavedChanges = true;
  requestRender();
}
