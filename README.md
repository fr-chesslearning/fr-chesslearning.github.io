# ♞ Échecs Académie

Application d'échecs mobile (web app installable / PWA, responsive téléphone, tablette et ordinateur).

## Fonctionnalités

| Onglet | Contenu |
|---|---|
| **En ligne** | Crée une partie, obtiens un **code à 5 caractères** (ou un lien à partager) ; ton ami le saisit pour te rejoindre. Proposition de nulle, abandon, revanche (couleurs inversées), reconnexion automatique. La partie se joue en direct entre les deux appareils (WebRTC via PeerJS) : aucun serveur à héberger. |
| **Ordinateur** | 4 niveaux : **Facile, Moyen, Difficile, Expert**. Choix de la couleur, annulation de coup, partie sauvegardée automatiquement. |
| **Cours** | Partie contre l'ordinateur avec un **coach** : conseil avant chaque coup (pièces en danger, menaces de mat, principes d'ouverture), puis verdict sur ton coup (Excellent / Bon / Imprécision / Erreur / Gaffe) avec l'explication du pourquoi et le meilleur coup. Barre d'évaluation, indice, journal, bilan de précision. |
| **Problèmes** | Problèmes classés du plus facile au plus difficile (mats en 1, gain de matériel, mats en 2 et 3), débloqués au fur et à mesure. Le coach explique les erreurs et propose 3 niveaux d'indice. |

Le moteur d'échecs est écrit sur mesure (`public/js/engine.js`) et tourne dans un Web Worker : l'ordinateur, le coach et les problèmes fonctionnent même **hors ligne**. Le jeu entre amis a besoin d'Internet (mise en relation par le service gratuit PeerJS) ; le créateur de la partie doit garder l'application ouverte.

## En ligne (GitHub Pages)

Le site est 100 % statique : le dossier `public/` est publié automatiquement sur GitHub Pages à chaque `git push` sur `main` (voir `.github/workflows/pages.yml`).

Sur le téléphone : ouvre l'adresse du site, puis menu du navigateur → « Ajouter à l'écran d'accueil » pour l'installer comme une application.

## Lancer en local

```bash
npm install
npm start
```

Puis ouvre http://localhost:3000 (le terminal affiche aussi l'adresse à ouvrir sur un téléphone du même Wi-Fi).

## Structure

```
server.js                 petit serveur local de test (inutile sur GitHub Pages)
public/index.html         interface (4 onglets)
public/css/style.css      styles responsive
public/js/app.js          logique des onglets
public/js/p2p.js          jeu en ligne pair-à-pair (code de partie)
public/lib/               chess.js et PeerJS (copiés depuis node_modules : npm run vendor)
public/js/board.js        échiquier tactile (toucher ou glisser)
public/js/engine.js       moteur d'échecs (alpha-bêta, quiescence, table de transposition)
public/js/engine-worker.js  niveaux de l'ordinateur
public/js/coach.js        explications du coach en français
public/js/puzzles.js      problèmes
scripts/validate-puzzles.mjs  vérifie chaque problème avec le moteur (npm run validate-puzzles)
```
