# Mon patrimoine — V0

Suivi du patrimoine du foyer dans une seule page web : bourse (journal, PRU, devises), relevés mensuels, budget, remboursements entre proches et revenus.

**Aucune donnée n'est hébergée.** La page ne fait que des calculs dans ton navigateur. Tes données vivent dans un fichier `.vault` chiffré qui t'appartient, en AES-256 avec une clé tirée de ton mot de passe. Ce dépôt peut donc être public.

> Ne publie jamais ton fichier `.vault`, ni un export JSON, dans ce dépôt. Le `.gitignore` les exclut déjà.

## Mise en ligne sur GitHub Pages

```bash
cd patrimoine-github
git init
git add .
git commit -m "Mon patrimoine V0"
git branch -M main
git remote add origin git@github.com:<ton-compte>/patrimoine.git
git push -u origin main
```

Ensuite, sur GitHub :

1. Ouvre **Settings → Pages**.
2. Dans *Source*, choisis « Deploy from a branch », puis la branche `main`, dossier `/ (root)`.
3. La page est en ligne au bout d'une minute à l'adresse `https://<ton-compte>.github.io/patrimoine/`.

### Avec ton domaine (facultatif)

1. Chez ton registrar, crée un enregistrement **CNAME** `patrimoine` qui pointe vers `<ton-compte>.github.io`.
2. Dans **Settings → Pages → Custom domain**, saisis `patrimoine.sebastienbourda.com`.
3. Une fois le certificat prêt, coche **Enforce HTTPS**.

## Utilisation au quotidien

| | Ordinateur (Chrome, Edge) | iPhone (Safari) |
|---|---|---|
| Ouvrir | « Ouvrir mon fichier », puis le `.vault` dans iCloud Drive | « Ouvrir mon fichier » → Parcourir → iCloud Drive |
| Enregistrer | Automatique dans le même fichier | « Enregistrer » ouvre le partage : choisis **Enregistrer dans Fichiers** et remplace l'ancien coffre |
| Installer | Icône d'installation dans la barre d'adresse | Partager → **Sur l'écran d'accueil** |

- **Safari et Firefox sur ordinateur** : « Enregistrer » télécharge un nouveau fichier, que tu remplaces à la main.
- **Une modification à la fois** : comme tout tient dans un seul fichier, évite de modifier sur le Mac et l'iPhone en même temps. Enregistre sur un appareil avant d'ouvrir sur l'autre, sinon la dernière sauvegarde écrase l'autre.
- **Sécurité** : la page se verrouille après 15 minutes d'inactivité.

## 1Password

- Au premier déverrouillage, 1Password propose d'enregistrer le mot de passe pour ce site. Ensuite, il le remplit sur le Mac comme sur l'iPhone.
- Garde une **copie de sauvegarde du `.vault`** dans 1Password, sous forme de Document, par exemple une fois par mois.
- Sans le mot de passe, le coffre est irrécupérable. Personne ne peut l'ouvrir, pas même avec ce code.

## Contenu du dépôt

| Fichier | Rôle |
|---|---|
| `index.html` | Toute l'application (interface, calculs, chiffrement) |
| `manifest.webmanifest`, `icon-*.png`, `apple-touch-icon.png` | Installation comme une app |
| `sw.js` | Fonctionnement hors ligne une fois la page chargée |
| `.gitignore` | Empêche de publier un coffre ou un export |

Pour diffuser une nouvelle version, remplace `index.html` et pousse. Si la mise à jour n'apparaît pas, change aussi le numéro de `CACHE` dans `sw.js`.

## Ce qui viendra avec l'application complète

- Cours de bourse et taux de change mis à jour automatiquement
- Synchronisation sans gestion de fichier entre le Mac et l'iPhone
- Alertes de prix
- Import des relevés bancaires
