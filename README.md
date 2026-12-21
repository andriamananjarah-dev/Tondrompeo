# Tondrompeo 🎸

Application iPhone (web app installable) pour jouer les chansons malgaches publiées sur **[acousticgasy.com](https://acousticgasy.com/hira/)** :

- **Liste des ~450 chansons** du site, avec recherche par titre ou artiste, tri A–Z ou nouveautés, page par artiste.
- **Capo réglable** (pop-up avec un manche de guitare) : les accords sont recalculés pour que la chanson sonne toujours dans la même tonalité, comme dans les apps d'accords.
- **Positions de capo les plus faciles** proposées automatiquement (moins de barrés).
- **Transposition** (changer la tonalité) et choix des altérations (♯ / ♭).
- **Diagrammes d'accords** : touche n'importe quel accord pour voir le doigté, les autres positions, les notes, et **l'écouter**.
- Défilement automatique, taille du texte, thème clair/sombre, mode gaucher, écran toujours allumé.
- **Favoris** et **récents** (onglet Favoris).
- **Mode paroles** : bouton « Paroles » d'une chanson pour n'afficher que le texte (pour chanter).
- **YouTube et Spotify** : sur chaque chanson, la vidéo ou une recherche YouTube, et une recherche Spotify.
- **Mes grilles** : colle une grille trouvée ailleurs (Facebook, WhatsApp, un site…) : elle devient une chanson de l'app, avec capo, transposition et diagrammes. Formats lus : accords au-dessus des paroles, accords entre crochets `[Am]`, ChordPro, accords en solfège (do, ré, mi…). Les grilles restent sur l'appareil, sont incluses dans la sauvegarde et, si la clé GitHub peut écrire, sont copiées dans le dépôt privé (`perso/grilles.json`) pour les retrouver sur tes autres appareils.
- **Chercher ailleurs** : sur chaque chanson, et quand une recherche ne trouve rien, des liens vers Chordify (accords trouvés à l'écoute d'une vidéo YouTube, approximatifs), des tutos YouTube, le web (grilles postées sur Facebook, des blogs, en PDF) et Ultimate Guitar. Ce ne sont que des liens : rien n'est copié dans l'app.
- **Accordeur** (micro) : aiguille en cents, cordes reconnues toutes seules, son de référence, accordages Standard, Drop D, ½ ton plus bas, DADGAD, Open G, Open D, diapason réglable.
- **Pratique** : un programme de 8 semaines depuis le début (une séance de 10 à 15 min par jour), avec « Trop facile » pour passer ce qu'on sait déjà. Exercices guidés : accords, défis d'une minute, rythmes avec métronome, doigts et arpèges, notes vérifiées au micro, et chansons de la liste jouables avec les accords déjà appris (capo réglé automatiquement). Série de jours et minutes de la semaine.
- **Métronome** (onglet Pratique) avec tempo tapé au doigt.
- **Spotify (Premium)** : la chanson en écoute sur Spotify ouvre ses accords dans l'app (réglage ci-dessous).
- **Hors connexion** (bouton ☁︎ en haut de la liste) : « Tout télécharger » enregistre toutes les chansons sur le téléphone, puis les nouvelles chansons du site sont ajoutées automatiquement (tous les 3 jours, à l'ouverture). Si le site est inaccessible, l'app continue avec les chansons enregistrées.
- **Sauvegarde** : export d'un fichier (chansons, liste, favoris) à garder dans Fichiers/iCloud, et import pour tout restaurer sur un autre téléphone.

## Installer sur l'iPhone

1. Ouvrir l'adresse GitHub Pages du dépôt dans **Safari** : `https://andriamananjarah-dev.github.io/Tondrompeo/`
2. Toucher **Partager** puis **« Sur l'écran d'accueil »**.
3. L'app s'ouvre ensuite en plein écran comme une app normale.

## Relier Spotify (une seule fois)

Spotify demande à chaque utilisateur de créer sa propre « app » de développeur (gratuit, compte Premium exigé par Spotify) :

1. Sur [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard), **Create app** : un nom (ex. Tondrompeo), une description, cocher **Web API**.
2. Dans **Redirect URIs**, ajouter exactement : `https://andriamananjarah-dev.github.io/Tondrompeo/`
3. Dans **User Management**, ajouter l'adresse e-mail de ton compte Spotify (et celle d'un ami, 5 personnes au maximum).
4. Copier le **Client ID**, puis dans l'app : ⓘ À propos › Spotify › coller › OK › Connecter.

Ensuite, le logo Spotify apparaît en haut de l'accueil : touche-le pendant que tu écoutes une chanson.

## Grilles tononkira (copie privée)

Les grilles d'accords de tononkira.serasera.org sont copiées chaque jour dans le dépôt **privé** `tondrompeo-data` (jamais dans ce dépôt public). Les grilles écrites en solfège (do, ré, mi… : « rem » = Dm) sont converties automatiquement, et les doublons avec acousticgasy sont rangés sous la chanson d'origine. Pour que l'app les affiche, il faut une clé GitHub en lecture seule, à créer une fois :

1. Ouvrir [github.com/settings/personal-access-tokens/new](https://github.com/settings/personal-access-tokens/new).
2. Nom : `Tondrompeo iPhone` ; expiration : la plus longue proposée.
3. **Repository access** : *Only select repositories* › `tondrompeo-data`.
4. **Permissions** › *Repository permissions* › **Contents** : *Read-only*.
5. **Generate token**, puis copier la clé (`github_pat_…`).
6. Dans l'app : ⓘ À propos › Dépôt privé GitHub › coller › OK.

La clé reste sur le téléphone. En lecture seule, elle ne permet que de lire ce dépôt.

**Mes grilles sur tous tes appareils** : pour que l'app copie aussi tes grilles perso dans le dépôt privé (`perso/grilles.json`), donne à la clé le droit d'écrire : github.com › Settings › Developer settings › Fine-grained tokens › ta clé › **Edit** › *Repository permissions* › **Contents : Read and write** › **Update**. La clé ne change pas : rien à recoller. Sans ce droit, les grilles restent sur l'appareil (et dans la sauvegarde exportée). Les pages de paroles de tononkira ne sont pas copiées : le site y insère des mots parasites pour empêcher la copie, et on respecte ce choix.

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
| `js/ui.js` | Outils partagés (icônes, pop-ups, stockage) |
| `js/tuner.js`, `js/pitch.js` | Accordeur et reconnaissance des notes au micro |
| `js/practice.js` | Programme d'exercices, métronome, chansons jouables |
| `js/spotify.js` | Liaison Spotify (« en écoute ») |
| `js/private.js` | Lecture de la copie privée tononkira (clé GitHub) |
| `js/mine.js` | Mes grilles : lecture d'une grille collée, enregistrement, copie dans le dépôt privé |
| `js/ailleurs.js` | Liens « Chercher ailleurs » (Chordify, YouTube, web, Ultimate Guitar) |
| `js/parser.js` | Lecture des articles du site |
| `js/music.js` | Accords, capo, transposition, doigtés |
| `js/diagram.js` | Diagrammes SVG et son |
| `js/db.js` | Chansons enregistrées sur l'appareil (IndexedDB) |
| `js/chords-data.js` | Base de doigtés (chords-db) |
| `sw.js`, `manifest.webmanifest`, `icons/` | Installation et hors connexion |

## Crédits

- Accords et paroles : **acousticgasy.com** et les artistes. Merci de soutenir le site.
- Doigtés : [chords-db](https://github.com/tombatossals/chords-db) de David Rubert, licence MIT (voir `LICENSES/chords-db-MIT.txt`).
