// Hors ligne : la page vient du réseau, ou du cache sans connexion.
// Aucune donnée personnelle ne passe par ici : le coffre reste un fichier à toi.

const CACHE_NAME = "patrimoine-v9";

const APP_FILES = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "icon-192.png",
  "icon-512.png",
  "apple-touch-icon.png",
  "css/tokens.css",
  "css/layout.css",
  "css/components.css",
  "css/screens.css",
  "js/main.js",
  "js/config.js",
  "js/tax-rules.js",
  "js/core/crypto.js",
  "js/core/bonuses.js",
  "js/core/budget.js",
  "js/core/business.js",
  "js/core/household.js",
  "js/core/income-forecast.js",
  "js/core/income-import.js",
  "js/core/income-summary.js",
  "js/core/model.js",
  "js/core/portfolio.js",
  "js/core/schema.js",
  "js/core/store.js",
  "js/core/tax.js",
  "js/core/vault.js",
  "js/core/wealth.js",
  "js/services/pdf-text.js",
  "js/ui/app-bar.js",
  "js/ui/form-panel.js",
  "js/ui/household-options.js",
  "js/ui/icons.js",
  "js/ui/lock-screen.js",
  "js/ui/navigation.js",
  "js/ui/toast.js",
  "js/ui/year-stepper.js",
  "js/utils/dates.js",
  "js/utils/dom.js",
  "js/utils/format.js",
  "js/utils/ids.js",
  "js/views/accounts-view.js",
  "js/views/assets-view.js",
  "js/views/bonuses-view.js",
  "js/views/budget-view.js",
  "js/views/business-view.js",
  "js/views/income-import-view.js",
  "js/views/family-debts-view.js",
  "js/views/income-view.js",
  "js/views/journal-view.js",
  "js/views/overview-view.js",
  "js/views/positions-view.js",
  "js/views/tax-view.js",
  "js/views/tax-rules-view.js",
  "js/views/statements-view.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_FILES))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request).then((cached) => cached || caches.match("index.html"))),
  );
});
