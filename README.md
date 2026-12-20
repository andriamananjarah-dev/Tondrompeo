# Tondrompeo 🎸

Application iPhone (web app installable) pour jouer les chansons malgaches publiées sur **[acousticgasy.com](https://acousticgasy.com/hira/)** :

- **Liste des ~450 chansons** du site, avec recherche par titre ou artiste, tri A–Z ou nouveautés, page par artiste.
- **Capo réglable** (pop-up avec un manche de guitare) : les accords sont recalculés pour que la chanson sonne toujours dans la même tonalité, comme dans les apps d'accords.
- **Positions de capo les plus faciles** proposées automatiquement (moins de barrés).
- **Transposition** (changer la tonalité) et choix des altérations (♯ / ♭).
- **Diagrammes d'accords** : touche n'importe quel accord pour voir le doigté, les autres positions, les notes, et **l'écouter**.
- Défilement automatique, taille du texte, thème clair/sombre, mode gaucher, écran toujours allumé.
- **Favoris** et **récents**.
- **Hors connexion** (bouton ☁︎ en haut de la liste) : « Tout télécharger » enregistre toutes les chansons sur le téléphone, puis les nouvelles chansons du site sont ajoutées automatiquement (tous les 3 jours, à l'ouverture). Si le site est inaccessible, l'app continue avec les chansons enregistrées.
- **Sauvegarde** : export d'un fichier (chansons, liste, favoris) à garder dans Fichiers/iCloud, et import pour tout restaurer sur un autre téléphone.

## Installer sur l'iPhone

1. Ouvrir l'adresse GitHub Pages du dépôt dans **Safari** : `https://andriamananjarah-dev.github.io/Tondrompeo/`
2. Toucher **Partager** puis **« Sur l'écran d'accueil »**.
3. L'app s'ouvre ensuite en plein écran comme une app normale.

## Mise en ligne (GitHub Pages)

Dans le dépôt : **Settings → Pages → Build and deployment → Source : « Deploy from a branch » → Branch : `main` / `(root)` → Save**.
Le site est en ligne au bout d'une minute environ. Chaque modification poussée sur `main` est publiée automatiquement.

## Comment ça marche

- Aucun contenu du site n'est copié dans ce dépôt : l'app lit les chansons **en direct** via l'API publique de WordPress.com (`public-api.wordpress.com`, catégorie « tondrompeo »), au moment où tu les ouvres.
- Le site utilise deux formats : les blocs ChordPress (accords liés aux syllabes) et les anciens textes `<pre>` (accords au-dessus des paroles). Les deux sont reconnus (`js/parser.js`).
- Capo, transposition et doigtés : `js/music.js`. Diagrammes et son de l'accord : `js/diagram.js`.

| Fichier | Rôle |
|---|---|
| `index.html`, `css/app.css` | Page et styles |
| `js/app.js` | Écrans, navigation, pop-ups, cache |
| `js/parser.js` | Lecture des articles du site |
| `js/music.js` | Accords, capo, transposition, doigtés |
| `js/diagram.js` | Diagrammes SVG et son |
| `js/db.js` | Chansons enregistrées sur l'appareil (IndexedDB) |
| `js/chords-data.js` | Base de doigtés (chords-db) |
| `sw.js`, `manifest.webmanifest`, `icons/` | Installation et hors connexion |

## Crédits

- Accords et paroles : **acousticgasy.com** et les artistes. Merci de soutenir le site.
- Doigtés : [chords-db](https://github.com/tombatossals/chords-db) de David Rubert, licence MIT (voir `LICENSES/chords-db-MIT.txt`).
