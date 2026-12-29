# Mon patrimoine — V0

Suivi du patrimoine du foyer dans une page web : bourse (journal, PRU, devises), relevés mensuels, budget, remboursements entre proches et revenus.

**Aucune donnée n'est hébergée.** La page fait tous ses calculs dans le navigateur. Les données vivent dans un fichier `.vault` chiffré (AES-256, clé tirée du mot de passe) qui t'appartient. Ce dépôt peut donc être public.

> Ne publie jamais un fichier `.vault` ni un export JSON. Le `.gitignore` les exclut déjà.

## Organisation du code

```
index.html                 Structure de toutes les pages
css/
  tokens.css               Couleurs, typographie, règles de base
  layout.css               Barre du haut, onglets, conteneur, sections
  components.css           Boutons, champs, formulaires, listes, cartes, tableaux, notification
  screens.css              Styles propres à chaque écran
js/
  main.js                  Point d'entrée : relie les écrans, enregistrement, verrouillage
  config.js                Réglages et listes de référence (types d'opérations, catégories…)
  tax-rules.js             Règles fiscales officielles par année (barème, décote, 10 %, kilométrique, repas…),
                           que l'utilisateur peut modifier dans l'app
  core/                    Données et calculs, sans accès à la page
    schema.js              Structure des données, valeurs par défaut, conversion des anciens coffres
    store.js               État de l'application et notifications de changement
    crypto.js              Chiffrement et déchiffrement du coffre
    vault.js               Ouverture et enregistrement du fichier
    household.js           Titulaires et part de chacun selon la vue
    portfolio.js           Positions, PRU, plus-values, dividendes, espèces
    wealth.js              Patrimoine net et répartition
    model.js               Assemble les calculs pour l'affichage
    income-forecast.js     Prévision des salaires (salaire habituel, primes détectées)
    budget.js              Budget : revenus pris dans la page Revenus, charges ramenées au mois, endettement
    bonuses.js             Primes hors bulletin (trimestrielle, intéressement) : versées, placées, attendues
    business.js            Auto-entreprise : bénéfice après URSSAF, synthèse annuelle
    tax.js                 Simulateur d'impôt : revenu imposable, barème, frais réels, solde, hypothèses
    income-summary.js      Revenus d'une année : salaires + auto-entreprise
    income-import.js       Lecture des bulletins de paie et du texte à importer
  ui/                      Briques d'interface réutilisables
    app-bar.js             Barre du haut (vue, enregistrement, menu)
    form-panel.js          Formulaire repliable « + Ajouter »
    lock-screen.js         Écran de verrouillage
    navigation.js          Onglets
    toast.js               Notification avec « Annuler »
    icons.js               Icônes et boutons d'action
    household-options.js   Listes des titulaires
  views/                   Un fichier par écran ou par bloc
    overview-view.js       Synthèse
    positions-view.js      Bourse › Positions
    accounts-view.js       Bourse › Comptes
    journal-view.js        Bourse › Journal des opérations
    statements-view.js     Relevé du mois et tableau d'évolution
    assets-view.js         Épargne, crédits, foyer
    budget-view.js         Budget : reste à vivre, répartition, revenus, charges par rubrique
    family-debts-view.js   Remboursements entre proches
    income-view.js         Revenus : statistiques, salaires mois par mois
    income-import-view.js  Revenus › Import de bulletins (PDF ou texte), vérification avant import
    bonuses-view.js        Revenus › Primes et intéressement
    business-view.js       Revenus › Auto-entreprise
    tax-view.js            Revenus › Impôt sur le revenu
    tax-rules-view.js      Revenus › Impôt › Paramètres fiscaux modifiables, par année
  services/
    pdf-text.js            Texte d'un PDF, lu dans le navigateur (pdf.js)
  utils/                   Formats, dates, raccourcis DOM, identifiants
vendor/pdfjs/              pdf.js de Mozilla (licence Apache 2.0), chargé au premier import
sw.js                      Fonctionnement hors ligne
```

Principes suivis :

- **Le cœur ne touche pas à la page.** Les fichiers de `core/` ne font que des calculs, ce qui permet de les tester seuls.
- **Un écran = un fichier.** Chaque vue expose `init…()`, qui branche les événements une fois, et `render…(model)`, qui redessine à partir des données.
- **Un seul chemin pour modifier les données.** On modifie `appState.data`, puis on appelle `commitChange()`. Cela marque le coffre comme modifié, déclenche l'enregistrement automatique s'il est possible, et redessine l'écran.
- **Des noms explicites.** Classes CSS en style BEM (`list-row__value`, `save-button--…`, états `is-open`, `is-editing`), code en anglais, textes et commentaires en français.

## Format des données

Le schéma complet est décrit en tête de `js/core/schema.js`. Les coffres de la première version (clés courtes comme `tx`, `acct`, `qty`…) sont convertis automatiquement à l'ouverture. L'import JSON accepte les deux formats.

## Tests

Les calculs (prévision des salaires, auto-entreprise) sont testés avec le lanceur intégré à Node.js :

```bash
node --test tests/*.mjs
```

## Lancer en local

Le code utilise des modules JavaScript, qui ne se chargent pas en ouvrant directement `index.html` (`file://`). Il faut un petit serveur :

```bash
python3 -m http.server 8000
# puis ouvrir http://localhost:8000
```

## Mise en ligne sur GitHub Pages

```bash
git add .
git commit -m "Mon patrimoine V0 : code découpé"
git push
```

Dans **Settings → Pages**, choisis la branche `main`, dossier `/ (root)`. Le domaine personnalisé et le HTTPS restent tels que tu les as configurés.

Après une mise à jour, si l'ancienne version reste affichée, change le numéro de `CACHE_NAME` dans `sw.js`. Ajoute aussi tout nouveau fichier JS ou CSS à la liste `APP_FILES` de ce même fichier.

## Utilisation au quotidien

| | Ordinateur (Chrome, Edge) | iPhone (Safari) |
|---|---|---|
| Ouvrir | « Ouvrir mon fichier », puis le `.vault` dans iCloud Drive | « Ouvrir mon fichier » → Parcourir → iCloud Drive |
| Enregistrer | Automatique dans le même fichier | Le bouton ouvre le partage : **Enregistrer dans Fichiers**, en remplaçant l'ancien |
| Installer | Icône d'installation dans la barre d'adresse | Partager → **Sur l'écran d'accueil** |

- **Une modification à la fois** : tout tient dans un seul fichier. Enregistre sur un appareil avant d'ouvrir sur l'autre, sinon la dernière sauvegarde écrase l'autre.
- **Verrouillage** : la page se verrouille après 15 minutes d'inactivité.
- **Importer des bulletins** : Revenus › « Importer des bulletins ». Choisis un ou plusieurs PDF (ou glisse-les), un fichier texte, ou colle du texte au format `mois ; personne ; net imposable ; net versé`. Vérifie le tableau, corrige si besoin, puis « Importer ». Les fichiers sont lus dans le navigateur : rien n'est envoyé ni conservé, seuls les montants validés vont dans le coffre. Un bulletin scanné (image, sans texte) ne peut pas être lu : complète-le à la main dans le tableau.
- **1Password** : il retient le mot de passe pour ce site. Garde aussi une copie du `.vault` dans 1Password, comme Document, une fois par mois.
