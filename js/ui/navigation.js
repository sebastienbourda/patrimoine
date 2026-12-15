// Onglets : un seul écran visible à la fois, mémorisé dans l'adresse (#stocks, #budget…).

import { byId } from "../utils/dom.js";

const SCREENS = ["overview", "stocks", "statements", "budget", "family-debts", "income"];
const DEFAULT_SCREEN = "overview";

let activeScreen = DEFAULT_SCREEN;
const screenListeners = new Set();

export function initNavigation() {
  byId("tab-bar").addEventListener("click", (event) => {
    const tab = event.target.closest("[data-tab]");
    if (!tab) return;
    showScreen(tab.dataset.tab);
    window.scrollTo(0, 0);
  });
}

export function showScreen(name) {
  activeScreen = SCREENS.includes(name) ? name : DEFAULT_SCREEN;

  for (const screen of document.querySelectorAll(".screen")) {
    screen.classList.toggle("is-active", screen.dataset.screen === activeScreen);
  }
  for (const tab of document.querySelectorAll("[data-tab]")) {
    tab.setAttribute("aria-selected", String(tab.dataset.tab === activeScreen));
  }
  try {
    history.replaceState(null, "", `#${activeScreen}`);
  } catch {
    // Certaines pages locales refusent replaceState : sans conséquence.
  }
  screenListeners.forEach((listener) => listener(activeScreen));
}

/** Écran demandé dans l'adresse, ou l'écran par défaut. */
export function screenFromAddress() {
  return location.hash.slice(1) || DEFAULT_SCREEN;
}

export function getActiveScreen() {
  return activeScreen;
}

export function onScreenChange(listener) {
  screenListeners.add(listener);
}
