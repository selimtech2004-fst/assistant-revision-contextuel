<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/marque/synel-logo-clair.svg">
    <img src="public/marque/synel-logo.svg" alt="SYNEL" width="300">
  </picture>
</p>

# SYNEL

**SYNEL · votre partenaire de révision qui s’adapte à votre journée.**

[![Déploiement GitHub Pages](https://github.com/selimtech2004-fst/assistant-revision-contextuel/actions/workflows/deploiement-pages.yml/badge.svg)](https://github.com/selimtech2004-fst/assistant-revision-contextuel/actions/workflows/deploiement-pages.yml)

SYNEL est un assistant de révision contextuel : une interface qui **s'adapte au contexte** de l'étudiant : où il est, ce qu'il entend, le temps qu'il a, l'état de son téléphone. Projet du module IHM et informatique pervasive (M1, FST), sujet 27, par Mohamed Selim Louati et Nyhel Jdey.

| Adresse | Ce qu'on y voit |
|---|---|
| [**/demo**](https://selimtech2004-fst.github.io/assistant-revision-contextuel/demo) | Console de simulation : scénarios S1 à S4 rejoués sur une frise, valeurs P/U/E, décision du moteur, journal ECA, et l'écran de l'étudiant dans un téléphone (ou un ordinateur pour S2). |
| [**/app**](https://selimtech2004-fst.github.io/assistant-revision-contextuel/app) | L'écran de l'étudiant seul, plein écran : branché sur le navigateur (heure, terminal, réseau, batterie, et sur demande micro et position), avec un simulateur de capteurs et de pannes dans le panneau « Contexte ». |
| [**/admin**](https://selimtech2004-fst.github.io/assistant-revision-contextuel/admin) | Administration des règles ECA : activer, désactiver, créer une règle, la tester sur S1 ou S2, importer et exporter `rules.json`. |

![Scénario S1 « Trajet du matin » dans la console de démo : de la maison au cours, huit états et leurs adaptations](docs/captures/demo-s1.gif)

*Scénario S1 rejoué dans /demo : annales en tête à J-3 (R5), mode transport dans le bus (R1, son coupé par R1b), proposition d'économie (R2), hors ligne dans le tunnel (R3), transport maintenu au feu rouge (hystérésis), contexte incertain et confirmation, fin de session avant le cours (R6).*

## Les adaptations en bref

Les capteurs sont **simulés** (fichiers JSON) ou lus dans le navigateur, tout est calculé **dans le navigateur** : pas de serveur, pas de base de données distante. Seule exception, voulue et affichée : la carte de « Mes lieux » (tuiles OpenStreetMap, recherche d'adresse Nominatim ; seul le texte tapé part, les lieux restent dans le navigateur).

| Contexte détecté | Ce que fait l'interface | Règle |
|---|---|---|
| Vitesse > 15 km/h pendant 30 s, ou « En transport » confirmé par l'étudiant (bus, tram, train, taxi…) | Mode transport : fond noir et jaune, gros boutons, activités courtes, annales mises de côté ; une colonne sur téléphone, deux sur ordinateur (dans le train) | R1 |
| Bruit ≥ 70 dB | Son coupé, activités audio exclues, sous-titres des vidéos | R1b |
| Batterie < 20 %, non branchée | Proposition du mode économie (en bandeau, sans couper la question en cours) | R2 |
| Plus de réseau | Seuls les contenus téléchargés restent proposés, le reste est hachuré « indisponible sans réseau » | R3 |
| « Combien de temps avez-vous ? » : 20 min ou moins | Séance courte de 10 cartes, activités trop longues mises de côté | R4 |
| Examen dans 3 jours ou moins | Annales (ou QCM) en tête, badge J-n | R5 |
| Cours dans 3 minutes | Progression sauvegardée, frise du trajet, « Me le rappeler plus tard » (après le cours, avant le prochain, à une heure choisie) | R6 |
| Entre 22:00 et 06:00 à la maison | Mode soir : couleurs chaudes, textes selon l'heure (« Il est tard. » après minuit), idées à relire, pause conseillée toutes les 25 min, « Prévu hier soir » sur l'accueil du lendemain | R7 |
| Confiance < 0,60 (GPS et Wi-Fi en désaccord, capteur muet…) | Aucune adaptation : affichage sûr et question « Où êtes-vous ? » | — |

Chaque adaptation forte a son **Pourquoi ?** (règle, valeurs mesurées, détail du score) et son **Annuler**. Les règles sont dans [`public/data/rules.json`](public/data/rules.json) et se modifient sans toucher au code (ou dans /admin).

## Captures

| Console de démo à 08:42 (S1, bus) | Administration des règles |
|---|---|
| ![Console de démo : le téléphone passe en mode transport à 08:42](docs/captures/demo-transport.png) | ![Tableau des règles R1 à R7 et formulaire de nouvelle règle](docs/captures/admin.png) |

| /app : accueil à J-3 | /app : dans le bus | /app : vidéo de cours sous-titrée |
|---|---|---|
| <img src="docs/captures/app-accueil.png" width="260" alt="Accueil sur téléphone : examen dans 3 jours, annales recommandées"> | <img src="docs/captures/app-transport.png" width="260" alt="Mode transport sur téléphone : FLASHCARDS en grand sur fond noir"> | <img src="docs/captures/app-video.png" width="420" alt="Lecteur vidéo avec sous-titres superposés"> |

![Écran d'ordinateur à la bibliothèque (S2) : annales chronométrées en deux colonnes, plan des deux heures, progression par chapitre, raccourcis clavier](docs/captures/app-bureau.png)

*S2 à la bibliothèque, sur ordinateur : annales chronométrées, plan du temps disponible, progression par chapitre et raccourcis clavier (Alt+→, Ctrl+S, F).*

![Mode transport sur ordinateur, dans le train : FLASHCARDS et COMMENCER à gauche, contexte, Pourquoi, durée conseillée, réglages en vigueur et raccourcis à droite](docs/captures/app-transport-pc.png)

*Le même mode transport sur un ordinateur, dans le train : l'action en grand à gauche, le contexte et les réglages à droite ; Entrée = Commencer, C = Corriger, P = Pourquoi ?*

## Identité : le nom et le logo

![Les trois versions du logo SYNEL : logo complet, symbole seul, version claire sur fond sombre](docs/logo/synel-versions.png)

- **Le symbole** (piste B « L'appui ») : une page de cahier, l'étudiant, et un écran, l'application, posés l'un contre l'autre comme deux cartes qui se tiennent : sans l'autre, aucune ne tient debout. Le petit jour entre les deux est un masque, juste sur n'importe quel fond.
- **Couleurs** : encre #16181D, papier #FBFBF8, bleu Bic #1F4FD1, la marge rouge #E5484D ; ni dégradé, ni ombre. Le mot « SYNEL » est en Archivo très grasse.
- **Trois versions** : logo complet, symbole seul, version claire pour fond sombre (soir, console, administration), plus un symbole simplifié pour 16–24 px (favicon : une ligne par fiche). Fichiers dans [`public/marque/`](public/marque).
- **Dans l'application** : composant `<app-logo>` (couleurs prises du mode) dans l'en-tête de l'accueil (téléphone, tablette, ordinateur), du transport (sur la bande jaune, version pour fond clair) et de l'écran PC, sur la première diapositive de l'ouverture avec la phrase, l'accueil court, la console /demo et /admin ; onglet, favicon, icônes de l'application installée (192, 512, masquable, Apple).
- **Fabrication** : `py -3.13 scripts/logo/fabriquer.py` (fontTools, Pillow et Chrome sans interface) refait les SVG, les icônes, le favicon, le gabarit de `<app-logo>` et cette planche à partir d'une seule géométrie. Les trois pistes proposées : [`docs/logo/pistes.html`](docs/logo/pistes.html).
- Les identifiants techniques gardent l'ancien nom (base IndexedDB « revision-contexte », clés `revision-contexte.*`, format de sauvegarde) : les données déjà enregistrées restent lisibles.

## Fonctionnalités

**Contexte et moteur**
- Modèle de contexte **P/U/E** : plateforme (terminal, batterie, réseau), utilisateur (temps disponible, examen, préférences, prochain cours), environnement (lieu, bruit, vitesse, heure). Chaque valeur a une **confiance**.
- **Capteurs défaillants** traités : valeur hors plage rejetée (140 dB), capteur muet (dernière valeur fiable, confiance qui décroît), permission refusée (valeur inconnue, jamais estimée), deux sources en désaccord (confiance × 0,6), lieu fixe à 77 km/h (contradiction).
- **Moteur de règles ECA** (événement, conditions, action) : score par activité, exclusions (trop longue, audio dans le bruit, en ligne sans réseau), hystérésis de sortie du transport.
- **Correction de l'étudiant immédiate** : « Où êtes-vous ? » s'applique tout de suite, sans hystérésis (« Campus » dans le bus fait sortir du transport) ; lieu et ambiance restent **fixés** 10 min ou « jusqu'à ce que je change » (puce « Contexte fixé par vous », Déverrouiller), batterie, réseau et heure continuent de suivre leurs capteurs.
- **Six modes visuels** : standard (cahier Seyès), transport, économie, hors ligne, soir, console ; animations coupées en économie et avec `prefers-reduced-motion`.

**Écran de l'étudiant** (téléphone de /demo et /app)
- **Fenêtres** « Où êtes-vous ? », « Combien de temps ? », « Pourquoi ? » et « Me le rappeler » au-dessus de l'écran en cours (qui reste visible, voilé), aux couleurs du mode actif ; barre du transport fidèle au son (« Son actif » ou « Son coupé » et sous-titres).
- **Ordinateur** (≥ 1024 px) : QCM, flashcards, résumés, Activités et Progrès en **deux colonnes**, avec un panneau latéral (progression de l'activité, contexte, adaptations en vigueur, raccourcis) ; **raccourcis** sur tout l'écran : 1–4 pour répondre, Espace pour retourner une carte, flèches.
- **Transport sur ordinateur** (dans le train, ≥ 960 px) : mêmes règles et mêmes couleurs, en deux colonnes : l'activité à faire en grand et Commencer à gauche, le contexte (Corriger), Pourquoi / Annuler, la durée conseillée, les réglages en vigueur et les raccourcis à droite ; **Entrée** = Commencer, **C** = Corriger, **P** = Pourquoi ?
- **« En transport »** plutôt que « Bus » partout où le lieu s'affiche (« bus, tram, train, taxi… » sous le bouton de « Où êtes-vous ? ») : le véhicule ne change pas l'adaptation.

**/demo : la console**
- Frise cliquable, lecture en **temps accéléré** (l'horloge du scénario défile, le moteur la lit à chaque minute), pause sur la proposition d'économie jusqu'à la réponse.
- Cartes P/U/E (valeur changée en jaune, douteuse en orange, estimée « ≈ »), contexte interprété, décision du moteur, journal ECA avec les mesures cachées (08:41:30).

**/app : l'écran de l'étudiant**
- **Ouverture** : présentation, création du profil, deux autorisations expliquées (position, micro), demandées seulement au clic.
- **Simulateur de capteurs** : chaque capteur réel ou simulé, heure réglable et accélérée (×10, ×60), terminal téléphone / tablette / ordinateur, **pannes** simulables (permission refusée, capteur muet, hors plage, contradiction), rejeu des scénarios S1 à S4.
- **Mon profil** : nom, photo, prochain cours, **matières suivies et date d'examen** de chacune, préférence visuel ou texte ; « Mes données » : exporter, importer, tout effacer.
- **Cinq matières** (Informatique pervasive, Théorie des graphes, Modélisation probabiliste, Réseaux, Test logiciel) : flashcards, QCM, résumés par chapitre, annales ; R5 suit l'examen le plus proche ; progrès séparés par matière.
- **Activités jouables** : flashcards (retournement 3D), QCM corrigé, résumé lu à voix haute (synthèse vocale), **annales d'examen** pour les cinq matières (deux sujets avec en-tête et barème, par parties de 20 min sur téléphone, chronomètre, pause et reprise, correction et note sur 20) ; « Mes flashcards » pour ajouter les siennes ; écran **Progrès** (par chapitre, scores, cartes à revoir, historique des séances).
- **Mes lieux** : maison, campus, bibliothèque, enregistrés par la position ou placés sur une **carte OpenStreetMap** (clic, glisser, recherche d'adresse), rayon réglable ; le lieu est ensuite reconnu tout seul.
- **Hors ligne** : application installable (service worker), matières et vidéos **téléchargeables** pour réviser sans réseau, « Réessayer » qui vérifie vraiment la connexion.
- **« Me le rappeler plus tard »** : après le cours, avant le prochain cours ou à une heure choisie ; la nuit (22:00–06:00), « demain 08:00 ». À l'heure dite (horloge simulée comprise, ×60), notification du navigateur et son court, **silencieux en salle de cours et en bibliothèque**, bandeau dans l'application si la notification est refusée. « Reprendre » ramène à la position exacte (« Flashcards · reprise à la carte 4 · 2 à revoir ») ; liste des rappels dans Mon profil. Quand rien ne tient dans le temps restant : rappel après le cours ou micro-activité d'une carte.
- **Vidéos de cours** (sept, d'environ une minute) : sous-titres, vitesses, reprise là où on s'était arrêté ; muettes et sous-titrées dans le bruit, avertissement en économie et en 4G, seules les vidéos téléchargées hors ligne. Pour ajouter les siennes : [`docs/videos.md`](docs/videos.md).

**/admin : les règles**
- Interrupteur par règle, formulaire « Nouvelle règle » avec aperçu « SI … ALORS … » (prérempli avec l'exemple R8 « Mode bibliothèque »).
- **Tester sur S1 / S2** : « 8 / 8 états conformes », écarts par heure, déclenchements et conflits de la nouvelle règle.
- Importer, exporter, revenir aux règles d'origine ; les autres onglets (/demo, /app) appliquent les changements aussitôt.

**Accessibilité** : vrais boutons, cibles tactiles ≥ 44 px, contraste ≥ 4,5:1, navigation au clavier, propositions et pastille de mode annoncées (`aria-live`, `role="status"`). Icônes SVG à trait, polices auto-hébergées (Archivo, IBM Plex Mono) : tout marche sans Internet, sauf la carte.

## Architecture

```
Source simulée (JSON) → Acquisition → Gestionnaire de contexte → Moteur de règles → Adaptation → IHM
                                              ▲                                                │
                                              └──── correction de l'étudiant (Annuler, confirmer) ┘
```

| Dossier (`src/app/`) | Rôle |
|---|---|
| `modele/` | Types partagés : contexte P/U/E, règles, scénarios, contenus, décision, données de l'étudiant |
| `context/` | Sources (lecteur de scénario, curseurs, navigateur), acquisition (plages, confiance), gestionnaire de contexte (interprétation, hystérésis, dernier état fiable), horloge unique |
| `engine/` | Moteur de règles ECA, adaptation (configuration d'écran, Pourquoi ?, Annuler, propositions), vérification des scénarios |
| `donnees/` | Base locale (IndexedDB, repli en mémoire) derrière un `Depot` unique, sauvegarde, téléchargements |
| `ui/` | Écrans de l'étudiant et modes visuels |
| `demo/`, `admin/` | Console de démonstration, administration des règles |

Données dans [`public/data/`](public/data) : `scenarios/` (S1 à S4), `rules.json`, `contenus/` (matières, activités, flashcards, QCM, annales, résumés, catalogues de vidéos), `videos/`.

Angular 22 (composants standalone, signals, TypeScript strict), CSS avec variables par mode, Leaflet pour la carte. Aucun framework de composants.

## Scénarios

| Scénario | Situation | Ce qu'il montre |
|---|---|---|
| **S1 « Trajet du matin »** (démo principale) | 08:30 → 08:58, de la maison à la salle de cours, téléphone, J-3 | R5, R1, R1b, R2, R3, hystérésis, contexte incertain, R6 : 8 états |
| **S2 « Bibliothèque »** | Ordinateur, calme, 2 h devant soi, J-10 | Écran d'ordinateur en deux colonnes, annales chronométrées |
| **S3 « Soir »** | 21:50 → 22:30 à la maison, J-1 | R7 déclenchée à 22:00 pile par l’horloge, mode soir |
| **S4 « Capteurs défaillants »** | Cafétéria, 12:10 → 12:14 | 140 dB rejetés, micro refusé, GPS « bus » à 0 km/h, correction de l'étudiant |

Chaque état d'un scénario porte son résultat attendu (`attendu`) ; les tests rejouent toute la chaîne et comparent (S1 : 8 / 8, S4 : 5 / 5).

## Lancer en local

```bash
npm install
npm start
```

Puis http://localhost:4200/demo, http://localhost:4200/app et http://localhost:4200/admin.

Tests (Vitest, dont le **tableau de validation du TD 6** : 36 situations rejouées dans toute la chaîne) :

```bash
npx ng test --watch=false
```

Build de production (avec le service worker) : `npx ng build`.

## Déploiement

Chaque push sur `main` lance [`.github/workflows/deploiement-pages.yml`](.github/workflows/deploiement-pages.yml) : tests (pas de mise en ligne si un test échoue), build avec le base-href du dépôt, copie de `index.html` en `404.html` (rechargement direct de /app, /demo et /admin), mise en ligne sur GitHub Pages.

## Limites et perspectives

- **Rappels sans serveur** : la notification est affichée par le navigateur lui-même ; l'application doit donc rester ouverte (un onglet en arrière-plan suffit). Un rappel dont l'heure est passée pendant que l'application était fermée sonne à la réouverture, et un rappel qui a sonné sans être repris revient en bandeau. **Perspective** : un serveur de notifications push (Web Push, clés VAPID) qui enverrait le rappel au service worker, application fermée ; le service worker gère déjà le clic (ouverture de l'écran « Reprendre »).
- **Un seul lieu « En transport »** : bus, tram, train et taxi ont la même adaptation. Un portable a rarement un GPS : sur ordinateur, le mode transport vient surtout de la confirmation de l'étudiant (« En transport » dans « Où êtes-vous ? », initiative utilisateur). **Perspective** : distinguer le véhicule quand il change l'adaptation : séances longues sur ordinateur dans le train, et aucun contenu pour qui conduit.
- **Capteurs simulés** par défaut (choix du sujet) ; dans /app, chaque capteur peut passer en réel (heure, terminal, batterie, réseau, position, micro, vitesse).

## Documents

- [`docs/maquettes/`](docs/maquettes) : maquettes des écrans (cahier Seyès, fiche bristol, signalétique de transport).
- [`docs/logo/`](docs/logo) : les trois pistes de logo proposées et les versions retenues.
- [`docs/videos.md`](docs/videos.md) : ajouter ou refaire une vidéo de cours (formats, sous-titres, catalogue, scripts de fabrication).
- [`CLAUDE.md`](CLAUDE.md) : brief détaillé du projet (modèle de contexte, règles, décisions, écrans).
