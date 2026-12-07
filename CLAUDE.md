# Assistant de révision contextuel — brief projet

Projet du module IHM et informatique pervasive (M1, FST). Sujet 27.
Binôme : Mohamed Selim Louati, Nyhel Jdey.

## Contraintes
- Dépôt final : **mercredi 9 décembre, 23h59** (rapport + slides + lien Git public).
- Soutenance : vendredi 11 décembre, 10 min de présentation, **5 min de démo**, 5 min de questions.
- Le prof veut **l'interface sensible au contexte**, pas une application complète.
- **Capteurs simulés.** Données en **fichiers JSON**, pas de base de données, pas de back-end.
- La démo doit montrer clairement **les adaptations de l'IHM selon le contexte**.

## Stack
- Angular (dernière version stable, composants standalone, signals), TypeScript strict.
- Styles : CSS avec variables par mode (pas de framework de composants, pas de thème par défaut).
- Polices auto-hébergées (la démo doit marcher sans Internet) : Archivo (texte, axe de largeur), IBM Plex Mono (mesures).
- Icônes : SVG inline à trait. **Jamais d'émojis.**
- Tests : tests unitaires du moteur de règles (le tableau de validation du TD 6 devient des tests).
- Traitement **100 % local** dans le navigateur (justifié au TD 3 : réseau mobile instable, vie privée, réactivité). Seule exception, voulue et affichée : la carte de « Mes lieux » (tuiles OpenStreetMap, recherche d'adresse Nominatim ; seul le texte tapé part, les lieux restent dans le navigateur).
- Carte : Leaflet 1.9 (version ESM, `src/types/leaflet-esm.d.ts`), chargé à la demande avec sa feuille `leaflet.css` (construite à part, `inject: false`).

## Architecture (reprend le TD 3)

```
Source simulée (JSON) → Acquisition → Gestionnaire de contexte → Moteur de règles → Adaptation → IHM
                                              ▲                                                │
                                              └──── correction de l'étudiant (Annuler, confirmer) ┘
```

| Couche | Rôle |
|---|---|
| `modele/` | Types partagés (contexte P/U/E, règles, scénarios, contenus, décision, données de l'étudiant `suivi.ts`) et listes fermées (`as const`) ; `donnees.spec.ts` vérifie les JSON |
| `donnees/` | Base locale (étape 18, voir « Données de l'étudiant ») : `Depot` (`depot.ts`, classe abstraite et jeton d'injection, seule porte d'accès aux données) et son contrat (`contrat.ts` : 9 collections, format de sauvegarde) ; `DepotStockage` sur un `MoteurStockage` : `MoteurIndexedDb`, `MoteurMemoire`, `MoteurAvecSecours` ; `initialisation.ts` : contenu de départ et reprise des anciennes clés ; `sauvegarde.ts` : validation d'un import ; `canal.ts` : BroadcastChannel entre onglets ; `fournisseurs.ts` : quel dépôt pour quelle page ; `magasin-fichiers.ts` (Cache Storage ou mémoire) et `telechargements.ts` (`Telechargements`) : matières et vidéos gardées pour réviser sans réseau |
| `context/sources` | Lit un scénario JSON (frise temporelle), les curseurs manuels de la console ou le navigateur réel (/app) : `LecteurScenario`, `SourceManuelle`, `SourceNavigateur` (+ `releve-navigateur.ts` : fonctions pures du simulateur, pannes, terminal ; `navigateur.ts` : API du navigateur, micro), `ProfilEtudiant`, `ChargeurDonnees` ; `MatiereCourante` (`matiere-courante.ts`, fonctions pures dans `matieres.ts`) : liste de `matieres.json` et matière en cours ; `stockage.ts` : localStorage (réglages du panneau Contexte, anciennes clés relues une fois) ; `ReglesLocales` (`regles-locales.ts`) : règles en vigueur (rules.json ou version modifiée dans /admin, gardée dans le dépôt) ; `Localisation` (`localisation.ts`, fonctions pures dans `mes-lieux.ts`) : « Mes lieux » et suivi de la position ; `RechercheAdresse` (`recherche-adresse.ts`) : adresse → coordonnées (Nominatim) |
| `context/acquisition` | Normalise, rejette les valeurs hors plage (bruit 30–110 dB), calcule une confiance 0–1 |
| `context/context-manager` | Brut → interprété (« bruyant », « en déplacement »), état courant, hystérésis, dernier état fiable |
| `context/contexte.service.ts` | Branche une source sur acquisition + gestionnaire, expose le contexte en signaux. `context/rejeu.ts` rejoue un scénario sans minuterie (tests, « Tester sur S1 ») |
| `engine/rules-engine` | `MoteurRegles` : règles ECA lues depuis `rules.json` (événement, conditions, fronts), score et exclusions par activité, trace par règle (journal ECA, Pourquoi) |
| `engine/regles-edition.ts` | Fonctions pures de l'éditeur : validation stricte d'un rules.json (message qui dit où), activer, ajouter, supprimer, textes du tableau et « SI … ALORS … », `analyserRegle` (déclenchements et conflits d'une règle sur un scénario) |
| `engine/adaptation` | `configurer()` : décision → configuration d'écran et « Pourquoi ? ». `Adaptateur` : propositions, réponses de l'étudiant, Annuler, pause sur R2. `AdaptationService` : toute la chaîne en signaux pour l'application |
| `engine/verification.ts` | Rejoue un scénario dans toute la chaîne et compare chaque état à `attendu` (« 8 / 8 états conformes », tests et « Tester sur S1 ») ; option `reglesNonPrevues` : les déclenchements de règles ajoutées sont signalés à part (`nouvelles`), pas comptés comme écarts ; `td6-validation.spec.ts` : tableau du TD 6 |
| `ui/` | Écrans étudiant + 6 modes visuels. `ui/ecran-etudiant` (coque) ne dépend que d'`AdaptationService` et choisit l'écran : question (`ecran-question`, aussi « Modifier le contexte détecté »), fin de session, « Pourquoi ? », flashcards, transport, bureau (PC, `ecran-bureau`), standard (sert aussi au soir) ; propositions en bandeau en bas. Affiché dans le téléphone de /demo, et seul sur /app (`ui/app-etudiant`, avec `ui/panneau-contexte` (simulateur de capteurs, une `ligne-capteur` par capteur) et `ui/ecran-profil`). `ui/presentation.ts` : textes d'affichage ; `ui/trajet.ts` : frise de fin de session ; `ui/icone` : icônes SVG ; `ui/flashcards` : séance de 10 cartes ; `ui/annales` : annales chronométrées (`annales.ts` fonctions pures, `SessionAnnales` brouillon) ; `ui/contenus-revision.ts` : résumés, QCM et annales de la matière en cours, lus à la demande ; `ui/suivi` : `SuiviRevision` (cartes, réponses, QCM, annales, séances, progrès), `progres.ts` (fonctions pures), `DonneesEtudiant` (exporter, importer, tout effacer) ; `ui/ecran-progres`, `ui/ecran-activites`, `ui/ecran-mes-cartes` ; `ui/ouverture` : présentation, profil et permissions (`ecran-ouverture`), accueil court (`ecran-bienvenue`) ; `ui/photo` (recadrage, compression), `ui/avatar` ; `ui/choix-matieres` : matières suivies et date d'examen de chacune (ouverture et Mon profil) ; `ui/ecran-telechargements` : télécharger ou supprimer une matière ou une vidéo ; `ui/ecran-video` : lecteur vidéo (sous-titres, vitesse, reprise, adaptations) et `ui/video` (`videos.ts` fonctions pures : WebVTT, adaptations ; `PositionsVideo` : reprise) ; `ui/carte-lieux` : carte OpenStreetMap de Mes lieux (`moteur-carte.ts` : `FABRIQUE_CARTE`, `carte-leaflet.ts` : Leaflet) ; `ui/feuille-commune.css` : styles partagés de ces écrans (et leurs deux colonnes sur ordinateur) ; `ui/deux-colonnes.css`, `ui/panneau-lateral.css`, `ui/contexte-lateral` : panneau latéral des activités sur ordinateur ; `ui/clavier.ts` : raccourcis écoutés sur le document |
| `demo/` | Console de simulation (`console-demo`), journal ECA (`journal-eca.ts`), carte Décision et codes de la frise (`decision-resumee.ts`), cartes P/U/E (`valeurs-pue.ts`) ; `fournisseurs-demo.ts` : dépôt en mémoire et services de suivi propres à /demo |
| `admin/` | Administration des règles (`admin-regles`, route /admin) ; `formulaire-regle.ts` : brouillon du formulaire « Nouvelle règle » → `RegleEca` |

**Routes** (`app.routes.ts`) : `/demo` = console + téléphone (route par défaut, `/` et les adresses inconnues y mènent) ; `/app` = écran de l'étudiant seul, plein écran et responsive, sans console, branché sur la même chaîne avec la source « navigateur » (voir plus bas), précédé au premier lancement de la présentation et de la création du profil ; `/admin` = administration des règles (étape 17).

Dossiers de données (dans `public/`, servis tels quels par Angular sous `data/...`) : `public/data/scenarios/*.json` (liste dans `index.json`), `public/data/rules.json`, `public/data/contenus/*.json` (contenus d'Informatique pervasive : activités, flashcards, QCM, annales, résumés ; `matieres.json` : les 5 matières proposées et leurs fichiers), `public/data/contenus/<matière>/` (`graphes`, `probabilites`, `reseaux`, `test-logiciel` : activités, flashcards, QCM, résumés, vidéos), `public/data/videos/<matière>/` (vidéos MP4, sous-titres `.vtt`, affiches `.jpg` ; partie G).

## Modèle de contexte (P, U, E)

| Dimension | Variables |
|---|---|
| Plateforme (P) | terminal et taille d'écran, batterie (+ en charge), réseau (wifi, 4g, aucun) |
| Utilisateur (U) | temps disponible, échéance d'examen (jours), préférences, prochain cours |
| Environnement (E) | lieu, bruit (dB), vitesse (km/h), heure |

Chaque valeur a une **confiance**. Si confiance < 0,60 : **pas d'adaptation**, affichage sûr et demande de confirmation.

### Traitement des capteurs (acquisition et gestionnaire de contexte)

| Cas | Traitement |
|---|---|
| Valeur hors plage (ex. 140 dB) | Rejetée ; la dernière valeur fiable est reprise (« estimée »), confiance −10 % par minute |
| Capteur muet (GPS null dans le tunnel) | Dernière valeur fiable reprise, même décroissance ; abandonnée quand la confiance tombe à 0 |
| Permission refusée (micro) | Valeur inconnue, jamais estimée ; pas d'audio ; question « Lieu bruyant ? » |
| Deux sources en désaccord | Confiance × 0,6 (S1 à 08:53 : GPS 0,70 → 0,42) |
| GPS « bus » à vitesse nulle, sans être déjà dans le bus | Contradiction, confiance du lieu × 0,6 |
| Lieu fixe (`LIEUX_FIXES` : maison, salle, bibliothèque, cafétéria) avec vitesse > 15 km/h | Contradiction, confiance du lieu × 0,6 (Maison 0,90 → 0,54) : affichage sûr, « Où êtes-vous ? » (V30) |
| Correction de l'étudiant | Confiance 1, lieu et bruit **verrouillés** 10 min simulées (défaut) ou « jusqu'à ce que je change » (Déverrouiller) : les mesures de ces capteurs sont ignorées (journal « valeur capteur ignorée ») ; « calme » = 45 dB, « bruyant » = 70 dB. Effet **immédiat**, sans hystérésis : « Bus » fait entrer R1 sans attendre 30 s (champ `confirmation` de la règle, initiative utilisateur : « demandé par vous » dans Pourquoi ?), « Campus » dans le bus en fait sortir aussitôt, « Bruyant » déclenche R1b, « Calme » la retire (voir « Correction immédiate et verrouillage ») |

- **Confiance globale** = minimum des valeurs connues (une valeur inconnue est traitée à part : pas d'audio, question). Sous 0,60 : affichage sûr, pas d'audio, question sur le lieu.
- **Durées** mesurées sur l'historique de l'horloge simulée. Les règles à durée ou à hystérésis (R1) n'entrent et ne sortent que si le contexte est fiable : dans S1, la sortie de R1 est bloquée à 08:53 et faite à 08:55.
- Réglages : `PARAMETRES_CONTEXTE` dans `modele/contexte.ts`.
- **Lecteur** : un état visible toutes les `intervalleS` secondes ; entre deux états, l'horloge défile (pas de 100 ms) et chaque mesure cachée part quand l'horloge atteint son heure ; sauter à un état rejoue depuis le début. `mettreEnAttente()` et `reprendre()` servent à la pause sur R2, déclenchée par `AdaptationService`.
- **Horloge unique** (`context/horloge-application.ts`, `HorlogeApplication`) : l'heure de la source branchée (`maintenant()` du lecteur dans /demo, du simulateur dans /app, la date venant du système). Le moteur, l'écran, les chronomètres (annales PC et téléphone, QCM, résumé, flashcards) et les dates des séances la lisent tous : accélérée ×60, le chronomètre avance d'une minute par seconde. Dans /demo, en pause, l'heure s'arrête.
- **Relevés « heure seule »** : en lecture, le lecteur envoie l'heure à chaque minute pleine entre deux états (`EvenementSource` de type `heure`) ; `GestionnaireContexte.avancerHeure()` reprend le dernier contexte avec la nouvelle heure (`horlogeSeule`, sans historique ni durée) et seul l'événement « heure mise à jour » se produit. R7 se déclenche à 22:00 pile (S3), R6 à 08:57 (S1). Le rejeu et la vérification n'en envoient pas : S1 reste à 8 / 8. Une proposition n'expire (vaut « Plus tard ») qu'au deuxième état visible après son apparition : R6 apparue à 08:57 reste à l'écran à 08:58.
- **Simulateur de /app** : relevés à la seconde, et calés sur chaque minute simulée (×60 : 22:00:00 exactement).
- **Curseurs manuels** : l'horloge simulée avance d'1 s par seconde réelle (accélérable ×10, ×60 dans /app), pour que « pendant 30 s » s'écoule aussi en manuel.

## Règles ECA (rules.json, modifiables sans toucher au code)

| ID | Événement | Condition | Action | Type | Initiative | Poids |
|---|---|---|---|---|---|---|
| R1 « En déplacement » | vitesse mise à jour | vitesse > 15 pendant 30 s (ou confirmation « Bus ») | mode transport : une colonne, gros boutons, activités courtes, annales exclues | présentation + interaction | système | +40 flashcards |
| R1b « Lieu bruyant » | bruit mis à jour | bruit ≥ 70 | son coupé, activités visuelles (audio exclu) | présentation + contenu | système | +20 flashcards |
| R2 | batterie mise à jour | batterie < 20 ∧ non chargé | proposer mode économie | présentation | mixte | — |
| R3 | réseau modifié | réseau = aucun | contenus téléchargés seuls | contenu | système | — |
| R4 | réponse à « Combien de temps avez-vous ? » | temps ≤ 20 min | séance courte (10 cartes) | contenu | utilisateur | +30 |
| R5 | ouverture accueil | examen ≤ 3 j | annales en tête, badge J-n | contenu | système | +30 annales et QCM |
| R6 | heure mise à jour | cours dans ≤ 3 min | sauvegarder, proposer reprise | fonctionnalité | système | — |
| R7 | heure mise à jour | heure entre 22:00 et 06:00 (22:00 ≤ h ou h < 06:00) ∧ lieu = maison | mode soir | présentation + contenu | système | +20 |

- **Types d'adaptation** (cours) : 5 types, **présentation, contenu, navigation, interaction, fonctionnalité** (`TYPES_ADAPTATION` dans `modele/regles.ts`). Une règle en combine un ou plusieurs (colonne Type). Le contexte incertain (CONF) est affiché « Contenu + interaction » : pas de contenu adapté, et une question à l'étudiant.
- **R1 et R1b indépendantes** : 90 km/h à 30 dB = transport avec le son ; 0 km/h à 82 dB = standard, son coupé, audio exclu (« Remettre le son » annule R1b) ; 25 km/h à 82 dB = les deux.
- **Hystérésis R1** : sortie seulement si vitesse < 5 km/h pendant 2 min.
- **Opérateur `entre`** (heure seulement) : « HH:MM-HH:MM », plage qui peut passer minuit ; dans /admin, deux champs heure.
- **Score** : chaque règle déclenchée ajoute son poids à une activité ; la plus haute est recommandée, la 2e est l'alternative. Une activité peut être **exclue** (durée > temps disponible, audio si bruit fort, en ligne si hors ligne).
- **Bonus de terminal** : `rules.json` contient aussi un bonus de base par terminal (mobile : +20 flashcards, tablette : +20 résumé), affiché dans le détail du score de l'écran Pourquoi. Terminaux : `mobile`, `tablette`, `pc` (`TERMINAUX`).
- **Bonus de préférence** : `bonusPreference` dans `rules.json` (visuel : +10 flashcards, texte : +10 résumé), selon la préférence de « Mon profil ».
- **Égalité** : une activité soutenue par une règle passe devant un simple bonus de terminal, puis l'ordre de `activites.json` départage.
- **Versions courtes** : une activité peut avoir une version courte (annales partie 1 : 20 min, QCM rapide : 5 min). L'exclusion « durée > temps disponible » se base sur la version la plus courte ; le mode transport propose la version courte.
- Toute adaptation forte a **Pourquoi ?** (règle + valeurs + score) et **Annuler**.

### Fonctionnement du moteur et de l'adaptation

- **Déclenchement** : une règle sans durée se déclenche quand son événement survient et que ses conditions sont vraies, puis reste active tant que ses conditions restent vraies (elle s'arrête d'elle-même). Les règles à durée (R1) suivent le gestionnaire de contexte.
- **Événements** : « X mis à jour » quand le capteur a renvoyé une valeur (pas une estimation) ; « heure mise à jour » à chaque relevé ; « réseau modifié » quand le réseau change ; « réponse à Combien de temps avez-vous ? » vient de l'étudiant ; « ouverture de l'accueil » au **premier contexte fiable** (si l'application s'ouvre dans un contexte incertain, l'accueil n'est adapté qu'après la confirmation).
- **Contexte incertain** (< 0,60) : état gelé, rien ne se déclenche ni ne s'arrête, aucun poids ni mode appliqué. Restent les exclusions de sécurité (audio, durée, hors ligne) et la contrainte hors ligne.
- **Exclusions** cumulées et affichées : « hors ligne », « bruit trop fort (82 dB) », « bruit inconnu : pas d'audio par sécurité », « mode économie : audio masqué », « 20 min > 18 min », « R7 : mode soir ».
- **Propositions** (une seule à l'écran, dans cet ordre) : « Où êtes-vous ? » (contexte incertain), reprise (R6), économie (R2), « Lieu bruyant ? » (micro refusé). Économie et « Lieu bruyant ? » s'affichent en **bandeau** en bas de l'écran, après la question en cours, sans l'interrompre (correction de V02) ; « Où êtes-vous ? » s'ouvre en fenêtre au-dessus de l'écran en cours (voir « Fenêtres ») ; la fin de session remplace l'écran. Une proposition R2 ou R6 restée sans réponse quand la frise passe à l'état suivant vaut « Plus tard » (cas d'un saut ; en lecture, la frise attend). « Ignorer » masque une confirmation tant que la même question se pose.
- **Annuler** : seulement pour transport, soir, séance courte, annales en tête, affichage complet ; l'effet (mode et poids) disparaît jusqu'à la fin de la règle, qui peut ensuite se redéclencher.
- **Mode économie** accepté : dure tant que R2 reste active ; son coupé, audio masqué.
- **Pourquoi ?** explique la règle la plus récente et la plus forte qui a un effet visible (R2 refusée n'en a pas), sinon « Contexte incertain » ou « Classement par défaut ».
- **Scénarios** : `attendu` décrit l'état après les gestes de l'étudiant de cet instant (`actions` : signaler, annuler, répondre). Toujours vérifiés : `declenchees`, `terminees`, `affichageSur`, `proposition` ; les autres champs (mode, recommandée, exclues, raisons, scores…) seulement s'ils sont écrits.

## Scénario S1 « Trajet du matin » (démo principale)

| t | Heure | Lieu | Valeurs clés | Règle | Écran |
|---|---|---|---|---|---|
| 0 s | 08:30 | Maison | 35 dB, wifi, 22 %, J-3 | R5 | Standard |
| 5 s | 08:38 | Rue | 65 dB, 5 km/h, 4g, 22 min libres | aucune | Standard (stable) : variation non significative, les annales (20 min) restent en tête |
| 10 s | 08:42 | Bus | 25 km/h, 82 dB | R1 (R1b dès la mesure cachée de 08:41:30) | Transport, son coupé |
| 15 s | 08:45 | Bus | batterie 19 % | R2 | Proposition économie |
| 20 s | 08:48 | Tunnel | réseau aucun, GPS null | R3 | Hors ligne |
| 25 s | 08:50 | Feu rouge | 3 km/h depuis 40 s | hystérésis | Transport maintenu |
| 30 s | 08:53 | Campus ? | GPS campus ≠ wifi maison, confiance 0,42 | incertain | Confirmation |
| 35 s | 08:58 | Salle | cours à 09:00 | R6 | Fin de session |

Autres scénarios : S2 bibliothèque (PC, calme, 2 h, J-10), S3 soir (22:30, J-1), S4 capteurs défaillants (ci-dessous).

## Scénario S4 « Capteurs défaillants » (cas d'erreur, `scenario_s4_erreurs.json`)

| t | Heure | Situation | Traitement attendu |
|---|---|---|---|
| 0 s | 12:10 | Cafétéria, tout fonctionne (75 dB, Wi-Fi) | Contexte fiable (0,90) |
| 5 s | 12:11 | Bruit à 140 dB | Hors plage, rejeté ; 75 dB repris (confiance 0,81) |
| 10 s | 12:12 | Micro refusé (bruit null) | Bruit inconnu, pas d'audio par sécurité, question « Lieu bruyant ? » |
| 15 s | 12:13 | GPS « bus » alors que la vitesse vaut 0 | Contradiction (lieu 0,54), affichage sûr, questions lieu et ambiance |
| 20 s | 12:14 | L'étudiant répond « Calme, cafétéria » | Lieu et bruit à confiance 1, adaptation normale |

Chaque état est un test (`gestionnaire-contexte.spec.ts`) ; les attentes sont aussi écrites dans le JSON (`attendu.contexte`). Le rejeu complet (`verification.spec.ts`) vérifie en plus l'écran : à l'état 3, l'audio est retiré (« bruit inconnu ») et l'écran pose « Lieu bruyant ? » ; il revient à l'état 5 (« calme » = 45 dB).

## Tableau de validation du TD 6 (`engine/td6-validation.spec.ts`)

36 lignes, une situation chacune, rejouées dans toute la chaîne.

- **V01–V04 : copie du TD 6** (situation, problème, correction) : V01 S1 Bus, texte et son coupé (aucun problème) ; V02 S2 Batterie, proposer le mode éco (le pop-up coupait la question en cours → bandeau après la question) ; V03 S1 Arrêt au feu, rester en transport (oscillation → hystérésis) ; V04 GPS imprécis, aucune adaptation (faux positif → confiance ≥ 0,6, sinon confirmation).
- **V05–V29 : reconstruites à partir de ce brief** : R1 (durée, bruit, sortie), R2 (en charge, « Activer »), R3 (perte et retour du réseau), R4 (avec et sans appui), R5 (J-3, J-4, annales trop longues), R6, R7 (maison, bibliothèque), confiance 0,42 puis correction, exclusions audio, égalités, Annuler, règle décochée, PC. À compléter avec le reste de la feuille du TD 6 si besoin.
- **V30–V34 (partie A)** : Maison à 77 km/h → contradiction et « Où êtes-vous ? » ; confirmation « Bus » → transport sans attendre 30 s ; micro refusé puis « Bruyant » → R1b tout de suite ; 82 dB puis « Calme » → R1b retirée ; 04:00 à la maison → mode soir.
- **V35–V36 (correction avant gel, partie 3)** : dans le bus à 25 km/h, « Campus, calme » → sortie du transport tout de suite (R1 et R1b terminées, sans hystérésis) ; contexte fixé « jusqu'à ce que je change » : le GPS « bus » est ignoré, mais batterie 19 % et réseau aucun déclenchent R2 et R3.

## Décisions prises (5 décembre)
1. **Durées sur l'horloge simulée.** « Pendant 30 s », « depuis 40 s », « pendant 2 min » se calculent sur l'heure du scénario (08:30 → 08:58), jamais sur le temps réel de lecture. S1 garde ses 8 états visibles et ajoute **2 ou 3 mesures cachées au maximum** (par ex. 08:41:30 pour que R1 tienne 30 s, 08:55 pour la sortie de R1). Elles n'apparaissent pas dans la frise, seulement dans le journal ECA.
2. **R5** donne +30 aux deux activités d'entraînement à l'examen : annales et QCM. Si les annales sont exclues (trop longues), le QCM garde son bonus.
3. **Bonus de terminal** dans `rules.json` (voir Règles ECA), pour expliquer le « mobile +20 » de l'écran Pourquoi.
4. **Mise en page deux colonnes = terminal PC**, pas une règle. R8 (lieu = bibliothèque ∧ bruit ≤ 45 dB → affichage complet) n'est pas dans `rules.json` au départ : c'est l'exemple créé en direct dans l'éditeur de règles.
5. **R2 en lecture automatique** : la frise se met en **pause** sur l'état R2 avec un message visible dans la console (en attente de la réponse de l'étudiant) et **reprend après le clic** sur Activer ou Plus tard. Les états suivants affichent « éco » seulement si l'étudiant a accepté.
6. **Données dans `public/data/`** (et non `src/assets/`), conformément au CLI Angular actuel.

## Design (voir `docs/maquettes/`)
Direction : **cahier Seyès et fiche bristol**, signalétique de transport. Interdits : dégradés violets, verre flou, émojis, cartes à bordure gauche colorée.

| Mode | Fond | Texte | Accent |
|---|---|---|---|
| Standard | #FBFBF8 (lignes Seyès #AFC6EA, marge rouge #E5484D) | #16181D | bleu Bic #1F4FD1 |
| Transport | #0A0A0A | #FFFFFF | jaune #FFD60A |
| Économie | proposition en feuille claire, puis animations coupées | | |
| Hors ligne | hachures #1F1F23 sur #111113 | #A9A9B2 | |
| Soir | #17130F | #F1E7DA | ambre #F5A524 |
| Console de démo | #0E1013, cartes #15181D | #E8EAED | #8FB0FF |

Cibles tactiles ≥ 44 px, contraste ≥ 4,5:1, vrais `<button>`.

Mise en œuvre : variables dans `src/styles/modes.css`. Thème par l'attribut `data-mode` (`standard`, `transport`, `soir`, `console`) et modificateurs combinables `data-economie` (animations coupées) et `data-hors-ligne` (classe `.indisponible` hachurée). Motifs papier : classes `.seyes` et `.bristol`. Les composants n'utilisent que les variables. **Animations** : fondu des couleurs au changement de mode (`.transition-mode`, `--duree-mode`), apparition de chaque nouvel écran (`apparition-ecran`), feuilles qui montent (`montee-feuille`), retournement 3D de la flashcard (`--duree-retournement`) ; toutes les durées passent à 0 sous `data-economie` (et avec `prefers-reduced-motion`). Polices dans `src/styles/fonts/` (licences OFL jointes), déclarées dans `src/styles/polices.css`.

## Console de démo (/demo, `docs/maquettes/Main.dc.html`)
- Frise cliquable : le code de chaque état vient d'un rejeu sans geste (R5, stable, R1, R2, R3, HYS, CONF, R6 pour S1). **En avant**, la lecture continue et garde les réponses de l'étudiant ; **en arrière**, le scénario est rejoué depuis le début.
- Carte Décision, par priorité : CONF (incertain) > règle déclenchée > HYS (sortie de R1 en attente) > fin de règle (R1↓) > DUR (durée de R1 en cours) > ACQ (anomalie de capteur) > ETU (contexte confirmé par l'étudiant) > « — ». Une règle qui s'arrête parce que sa valeur est devenue inconnue (micro refusé : fin de R1b, S4 à 12:12) laisse la place à ACQ. Un relevé « heure seule » sans règle déclenchée ni terminée ne change pas la carte.
- Journal ECA : chaque relevé, mesures cachées comprises (heure à la seconde, ex. 08:41:30), et chaque geste de l'étudiant (`AdaptationService.deroulement`). Badges : règle jaune, alerte orange (ACQ, CONF), sortie et rien gris, étudiant bleu.
- Valeurs P/U/E : jaune si la valeur a changé depuis l'état précédent de la frise, orange sous le seuil de confiance, « ≈ » pour une valeur estimée.
- Pause sur R2 : message dans la carte de lecture, bouton « En attente » ; la réponse sur le téléphone relance la lecture.
- **Horloge en temps accéléré** : l'horloge du lecteur (la seule de l'application, voir « Horloge unique »). En lecture, l'heure défile de l'état courant au suivant pendant `intervalleS` (pas de 100 ms), avec la mention « TEMPS ACCÉLÉRÉ · ×96 jusqu'à 08:38 » (facteur = écart / intervalle) ; le moteur la lit à chaque minute (relevés « heure seule », visibles dans le journal seulement s'ils déclenchent quelque chose). En pause, l'heure s'arrête où elle est et la lecture reprend au même rythme ; un clic dans la frise affiche l'heure de l'état.

## Écran seul /app (étape 13 bis)
- **Simulateur de capteurs** (panneau « Contexte » repliable en haut de /app, `SourceNavigateur`) : un relevé **chaque seconde** et aussitôt à chaque réglage ; toute modification est réévaluée au relevé suivant, seules les durées voulues (R1 30 s, hystérésis 2 min) gardent un délai. Chaque capteur est **réel** (navigateur) ou **simulé** (valeur du panneau, confiance 0,9) :

| Capteur | Réel | Simulé |
|---|---|---|
| Heure | horloge du système | heure réglée (Régler), qui avance ensuite ; ×1, ×10, ×60 dans les deux cas |
| Terminal | largeur < 768 px ou tactile → téléphone ; tactile avec petit côté ≥ 600 px → tablette ; sinon ordinateur | Téléphone (390×844), Tablette (820×1180), Ordinateur (1440×900) |
| Batterie, en charge | API Battery (Chrome, Edge), sinon inconnue (confiance 0) | curseur + case « en charge » |
| Réseau | `navigator.onLine` + type de connexion (inconnu → Wi-Fi à 0,8) | Wi-Fi, 4G, aucun |
| Lieu | « Mes lieux » (≤ 150 m), sinon le menu manuel | menu |
| Bruit | micro (`getUserMedia`, RMS → dBFS + 110, borné 30–110, moyenne des 4 dernières lectures), confiance 0,7 | curseur (simulé par défaut) |
| Vitesse | `coords.speed` du GPS, confiance 0,8 | curseur (simulé par défaut) |
| Temps disponible, prochain cours, examen | « Mon profil » (minutes jusqu'au cours, sinon minuit ; jours jusqu'à l'examen de la matière en cours) | curseur, heure, date |

- **Pannes simulables** (menu « Panne » de chaque ligne, ligne bordée orange) : permission refusée (valeur inconnue, jamais estimée), capteur muet (valeur null, dernière valeur fiable reprise), valeur hors plage (140 dB, 130 %, « gare », « 5g », 300 km/h, −10 min, 25:00, 400 j : rejetée par l'acquisition), contradiction entre deux sources (lieu, vitesse, réseau : le Wi-Fi contredit, confiance × 0,6). Pas de panne pour l'heure ni le terminal. Les pannes ne sont **jamais enregistrées** ; « Retirer les N pannes ».
- **Horloge** : réelle ou simulée, `base + temps réel écoulé × accélération`. Régler l'heure ou revenir à l'heure du système rouvre la session (l'heure ne recule jamais dans une session) ; passer minuit aussi (l'échéance d'examen change). Changer de terminal ou de date d'examen rouvre la session (R5 se joue à l'ouverture de l'accueil).
- **Pastille** toujours visible dans la barre du panneau, même replié : « Téléphone · Standard », « Tablette (simulé) · Soir », « Ordinateur · Standard · deux colonnes », « Téléphone · Transport (maintenu) · hors ligne », « Ordinateur · Affichage sûr »… (`role="status"`). Résumé à côté : « 08:30 · Téléphone · Wi-Fi · maison ×60 · 1 panne » (masqué sous 480 px).
- Micro et suivi GPS de la vitesse démarrent seulement quand on passe le capteur en « réel » (permission demandée à ce moment-là) et s'arrêtent en repassant en simulé. Retour sur l'onglet (`visibilitychange`) : relevé immédiat.
- **Tablette** : colonne de 900 px dans /app, bonus +20 résumé.
- Enregistré dans localStorage `revision-contexte.capteurs` : `{ reels, valeurs }` (l'ancien format `{ lieu, bruitDb, vitesseKmh }` est relu).
- **Mémoire** : pour une source en temps réel, un relevé identique aux deux précédents (sans geste, sans déclenchement ni fin de règle) remplace le dernier dans l'historique et le déroulement : le journal ne grossit pas d'une ligne par seconde.

- Le panneau sert aussi à rejouer un scénario (S1 à S4) à la place du navigateur, puis à revenir au navigateur. La réponse à « Où êtes-vous ? » y est reprise.
- **Mon profil** (bouton Profil de l'accueil) : nom, photo, prochain cours, matières suivies et date d'examen de chacune, préférence visuel ou texte, puis « Mes données ». Enregistré dans la base locale (collection `profils`), rien n'est envoyé ; l'enregistrement rouvre la session.
- **Mes lieux** (carte de Mon profil) : maison, campus, bibliothèque, chacun avec « Utiliser ma position actuelle » (`navigator.geolocation`, permission demandée à ce moment-là), un rayon réglable et « Oublier » ; au-dessus, la carte (partie F). Enregistré aussitôt dans la base locale (collection `lieux` : latitude, longitude, précision, date, et s'il y a lieu `rayonM`, `origine` carte ou adresse, `adresse`), jamais envoyé. Message selon la précision (faible au-delà de ± 120 m, inutilisable au-delà de ± 300 m) ou l'erreur (permission refusée, position introuvable, délai, navigateur sans géolocalisation).
  - **Reconnaissance** (`reconnaitreLieu`) : lieu enregistré le plus proche dans son rayon (150 m par défaut, réglable de 50 à 500 m par pas de 25 m, `bornerRayon`) ; confiance = 1 − précision / 300 m, au plus 0,95 (± 30 m → 0,90 ; ± 120 m → 0,60 ; ± 150 m → 0,50, donc « Où êtes-vous ? »). Deux lieux dans le rayon dont l'écart de distance est plus petit que la précision : le plus proche, confiance × 0,6.
  - **Suivi** (`watchPosition`) seulement si un lieu est enregistré et que la source navigateur tourne : sans lieu, aucune demande de permission à l'ouverture. Un relevé part aussitôt quand le lieu reconnu ou sa confiance change. Permission retirée : plus de position ; GPS lent : la dernière position reste.
  - Sans permission, hors de vos lieux ou position trop imprécise : le lieu reste celui du panneau. Le panneau affiche une ligne « Position » (« Maison à 12 m · ± 18 m · confiance 0,94 », « hors de vos lieux (maison à 1,1 km) · lieu manuel », « permission refusée · lieu manuel »…) et remplace le menu Lieu par « Maison · par la position » quand le lieu est reconnu.
- **Réessayer** (accueil et transport hors ligne, /app seulement) : si le navigateur se dit en ligne, requête HEAD sans cache vers `data/rules.json` (4 s max) ; message « Toujours hors ligne · vérifié à HH:MM » ou retour en ligne.
- **Fin de session** : frise « Votre trajet en N adaptations » construite depuis `AdaptationService.deroulement` (changements de mode, économie, hors ligne, séance courte), dans /app comme dans /demo.
- Quand le mode change (transport, soir…), un écran d'information ouvert (Pourquoi, contexte, profil) se referme sur l'accueil ; les flashcards en cours restent.

## Partie A : écrans communs à /demo et /app
- **« Combien de temps avez-vous ? »** (`ui/ecran-temps`, remplace « J'ai peu de temps ») : bouton « Combien de temps ? » dans les écrans standard, transport et PC ; 5, 10, 15 ou 20 min (la plus proche du temps détecté mise en avant), ligne « Détecté : … » ou « Votre dernière réponse : … ». `AdaptationService.declarerTemps(m)` corrige `tempsDisponibleMin` (confiance 1, décompté ensuite avec l'horloge), reclasse et signale R4. Un bandeau de retour s'affiche **toujours** (`retourTemps` dans `ui/presentation.ts`) : « Avec 10 min : … en tête · séance courte de 10 cartes · 1 activité trop longue mise de côté. » ou « Avec 15 min : rien ne change, … reste en tête. ». Sur ordinateur : fenêtre centrée, 4 colonnes.
- **« Où êtes-vous ? »** (`ui/ecran-question`) : tout l'écran défile d'un bloc (le haut n'est jamais coupé), partie « Affichage sûr » plus courte sur un petit écran. Présélection d'après les mesures : « Calme » sous 70 dB, « Bruyant » dès 70 dB, rien si le bruit est inconnu (« Mesuré : 39 dB » sous les boutons) ; le lieu mesuré seulement s'il est sûr. Sur ordinateur (conteneur ≥ 760 px) : capteurs à gauche (valeur, source, confiance, valeurs douteuses en orange) et motif du doute, question en carte à droite.
- **« Corriger »** dans l'écran transport : ouvre « Modifier le contexte détecté » (« Calme » retire R1b sans quitter le bus). Sous-titre du transport selon le bruit : « Trajet détecté : écran simplifié, activités courtes. » ou « … dans un lieu bruyant : écran simplifié, son coupé. ».
- **Pastille** (`pastilleEcran`) : « Affichage sûr » dès que « Où êtes-vous ? » ou la correction du contexte est à l'écran ; « deux colonnes » seulement si l'écran affiché l'est (pas pour Pourquoi, flashcards, activité, profil, activités, progrès, mes cartes, Combien de temps).
- **Mises en page d'ordinateur** (requêtes de conteneur, aux couleurs du mode) : accueil standard et soir (≥ 1000 px : deux colonnes), « Où êtes-vous ? » (≥ 760 px), fin de session (≥ 900 px : carte et boutons à gauche, trajet à droite, ou « Votre session » s'il n'y a pas eu d'adaptation), transport et écrans d'une colonne centrés (760 px au plus).
- **Titre du transport** : taille selon la largeur et le mot le plus long (`--lettres`, entre 30 et 66 px) : « FLASHCARDS » tient en 390 px.
- Mémoire bornée (`MEMOIRE_MAX` = 2000 relevés) pour une session longue ; minutes avant le cours arrondies au-dessus.

## Écrans à produire
1. Console de démo : console à gauche, téléphone (390×844) à droite, lecture de la frise, journal ECA. **Fait (étape 12)**.
2. Étudiant : standard, transport, flashcards (retourner, je sais / à revoir), pourquoi (score), économie, hors ligne, incertain, fin de session, soir. **Fait (étape 13)** : économie en bandeau, hors ligne dans l'écran transport (panneau hachuré, « Indisponible sans réseau ») et dans l'accueil, soir = accueil aux couleurs du soir. Toutes les activités sont jouables (plus de « contenu non simulé ») : voir « Activités jouables ».
   **Étape 13 bis** : /app (écran seul, source navigateur, panneau Contexte, Mon profil, Réessayer, frise du trajet).
3. PC bibliothèque (deux colonnes, raccourcis clavier). **Fait (étape 16)**, voir plus bas.
4. Administration des règles (activer/désactiver, ajouter, exporter rules.json). **Fait (étape 17)**, voir plus bas.
5. Données de l'étudiant : base locale, Progrès réels, Mes flashcards, profil avec photo, ouverture de /app. **Fait (étape 18)**, voir plus bas.

## Fidélité aux maquettes (étape 15)
Économie, hors ligne, incertain, fin de session et soir repris des maquettes (`EcranEconomie`, `EcranHorsLigne`, `EcranIncertain`, `EcranFinSession`, `EcranSoir`) :
- **Économie** : batterie et pourcentage en grand, badge « R2 · INITIATIVE MIXTE », colonnes « Ce qui change » / « Ce qui reste », note « Le système propose, vous décidez ».
- **Hors ligne** (transport) : « Depuis HH:MM · tunnel probable », bloc « DISPONIBLE HORS LIGNE » (grand bouton COMMENCER ou REPRENDRE, activité téléchargée), « INDISPONIBLE SANS RÉSEAU » avec la ligne « Synchronisation ».
- **Incertain** : message qui nomme les deux sources (« Le GPS indique le campus, mais le Wi-Fi indique la maison »), 4 lieux puis « Autre lieu », « Autour de vous » toujours posé, puce « Lieu ? ».
- **Fin de session** : coche pleine « Progression sauvegardée », carte « Session du trajet · 08:42 → 08:58 », cartes à revoir, cloche sur le bouton principal.
- **Soir** : « MODE SOIR · ÉCRAN CHAUD », « Dernière ligne droite. » (« Il est tard. » de 00:00 à 06:00), « N idées à relire avant de dormir » (tirées de `resumes.json`), « Pause conseillée à HH:MM » (toutes les 25 min depuis le début du mode soir), sans barre de progression ; voir « Mode soir sans texte figé ».
- **Écarts assumés** : pas d'assombrissement derrière le bandeau économie (V02 : il ne doit pas interrompre) ; Pourquoi ? et Annuler restent dans les écrans hors ligne et soir (toute adaptation forte en a).

## Écran PC (étape 16, `ui/ecran-bureau`, maquette `BureauBibliotheque.dc.html`)
- Affiché quand `affichageBureau(configuration)` (`ui/presentation.ts`) : terminal PC (mise en page deux colonnes), mode standard, contexte fiable. Dans /demo avec S2 (le téléphone devient un cadre d'ordinateur), dans /app sur grand écran sans tactile. Le soir, le transport et le contexte incertain gardent leurs écrans.
- **Colonne principale** : quand les annales sont recommandées, l'épreuve (`app-epreuve-annales`, voir « Annales ») : choix du sujet, sujet complet (version courte : partie 1), chronomètre, correction ; sinon l'activité recommandée. Autres activités en dessous.
- **Colonne de droite** : plan du temps disponible (`planDuTemps` : activité, pause 10 min si ≥ 20 min restent, correction), progression par chapitre (rouge sous 50 %), raccourcis.
- **Brouillon** : `SessionAnnales` (voir « Annales ») ; automatique 1,5 s après la dernière frappe, Ctrl+S, à la pause et à la fermeture de l'écran.
- **Clavier** : Alt+→ / Alt+← (questions) et Ctrl+S (ou Cmd+S) quand les annales sont affichées ; F bascule le mode concentration (colonne de droite et bandeau masqués), ignoré dans un champ de saisie.

## Administration des règles (étape 17, `admin/admin-regles`, maquette `AdminRegles.dc.html`)
- **Tableau** : R1, R1b, R2 à R7 (rules.json n'a pas de R0), plus les règles ajoutées (étiquette « ajoutée », bouton Supprimer). Interrupteur `role="switch"` par règle ; une règle coupée est grisée avec l'étiquette « désactivée ». Barre de chiffres : règles, actives, dernier test, seuil, modifications.
- **Nouvelle règle** : nom, événement, conditions (variable, opérateur, valeur ; lieu, réseau, oui/non : seulement = et ≠), action, types d'adaptation, initiative, poids et activité visée ; aperçu « SI … ALORS … » ; erreurs listées sous le formulaire. Prérempli avec l'exemple R8 « Mode bibliothèque » (lieu mis à jour : lieu = bibliothèque ∧ bruit ≤ 45 dB → affichage complet, présentation, système, +20 annales) tant qu'aucune règle ne porte ce nom.
- **Tester sur S1 / S2** : `verifierScenario` avec les règles en vigueur et le brouillon s'il est valide ; les règles ajoutées et le brouillon sont des `reglesNonPrevues`. Affiche « N / 8 états conformes », les écarts par heure, et pour le brouillon `analyserRegle` : « R8 (brouillon) : déclenchée 1 fois (14:00), aucun conflit avec R1–R7 ». Conflit = action identique ou incompatible (transport, soir, affichage complet), ou règle qui exclut l'activité visée. Le dernier test est refait à chaque changement de règles. R1 désactivée : S1 tombe à 4 / 8 (08:42, 08:45, 08:48, 08:50) ; R1b reste active, les flashcards gardent la tête (40 au lieu de 80).
- **Importer** : fichier validé par `validerFichierRegles` ; refusé = règles inchangées, avec la raison. **Exporter** : télécharge le rules.json en vigueur (pour le rendre définitif, remplacer `public/data/rules.json`). **Revenir aux règles d'origine** : confirmation dans la page, puis efface la version locale.
- **Enregistrement** : base locale, collection `regles` (une ligne par règle) et `parametres` (le reste de rules.json et une copie de l'original) ; rules.json y est copié au premier lancement. Si rules.json change (nouvelle version publiée) et que les règles n'ont pas été modifiées, la nouvelle version est reprise. Une version enregistrée invalide est ignorée.
- **Application immédiate** : /demo et /app lisent `ReglesLocales` ; dans le même onglet à l'ouverture de la page, dans un autre onglet par BroadcastChannel (`donnees/canal.ts`). /demo reconfigure et rejoue le scénario jusqu'à l'état courant ; /app reconfigure et rouvre la session (navigateur ou scénario).
- **Console /demo** : liens « Écran seul (/app) » et « Règles (/admin) » ; pastille « Règles modifiées · R1 désactivée » (lien vers /admin) quand les règles diffèrent de rules.json.
- **Écarts assumés** : navigation Règles / Console de démo / Écran étudiant (pas de pages Scénarios ni Contenus) ; ligne désactivée en couleur atténuée plutôt qu'en opacité (contraste) ; en plus de la maquette : « Tester sur S2 », « Revenir aux règles d'origine », Supprimer pour une règle ajoutée, champs « Type d'adaptation » et « Activité visée ».

## Données de l'étudiant (étape 18, `donnees/`, `ui/suivi`)
- **Dépôt** : la seule porte d'accès aux données. `Depot` offre une `Collection` par type (`lister`, `lire`, `ajouter`, `modifier`, `enregistrer`, `supprimer`, `remplacer`, tout asynchrone), plus `exporter`, `importer` et `effacerTout`. 9 collections : `profils`, `flashcards` (du cours et `origine: 'etudiant'`), `etatsCartes` (sue ou à revoir, dernière réponse), `resultatsQcm`, `resultatsAnnales`, `sessions` (avec mode, lieu, terminal), `lieux`, `regles`, `parametres` (reste de rules.json, brouillon des annales).
- **Remplacer par une API** : écrire `DepotApi extends Depot` (fetch, même contrat) et le fournir dans `donnees/fournisseurs.ts` à la place de `depotDuNavigateur()` ; écrans et services ne changent pas.
- **Moteur** : IndexedDB, base « revision-contexte », un magasin par collection ; import et remplacement des règles en une seule transaction (tout passe ou rien). IndexedDB refusé (navigation privée stricte) : mémoire (`MoteurAvecSecours`), les données ne survivent pas à la page.
- **Initialisation** : chaque collection au premier accès, une seule fois (magasin interne « initialisation ») : flashcards depuis `flashcards.json`, règles depuis `rules.json`, et ce que l'ancienne version gardait dans localStorage (`revision-contexte.profil`, `.lieux`, `.regles`, `.annales`), repris une fois sans effacer les anciennes clés. Un fichier injoignable : retenté au prochain accès. `revision-contexte.capteurs` (simulateur) reste dans localStorage.
- **/demo isolé** : la route fournit `FOURNISSEURS_DEMONSTRATION` (`demo/fournisseurs-demo.ts`) : dépôt en mémoire, espace « demonstration », recréé à chaque ouverture, avec ses propres `SuiviRevision`, `SeanceFlashcards` et `SessionAnnales`. La progression reste celle de l'étudiant fictif (`activites.json`, 57 %). Seules les règles sont partagées (`ReglesLocales`, comme avant). Conséquence : le brouillon des annales de /demo ne survit plus à un rechargement.
- **Ouverture de /app** (`AppEtudiant.phase` : chargement, présentation, bienvenue, application). Premier lancement : 3 diapositives (« Passer la présentation »), puis « Votre profil » (nom obligatoire, photo, prochain cours, matières et dates d'examen), puis « Deux autorisations, si vous voulez » : position (enregistrer Maison, Campus ou Bibliothèque) et micro, chacune expliquée, demandée seulement au clic ; rien n'est demandé au navigateur avant. Lancements suivants : « Bonjour, Selim » et le rappel (« Réseaux : examen dans 3 jours · cours à 10:00 », l'examen le plus proche), 1,6 s ou Continuer (`DUREE_BIENVENUE_MS`, 0 dans les tests).
- **Photo** (`ui/photo`) : recadrée au centre, 256 × 256, JPEG dont la qualité baisse jusqu'à ~60 ko (`PHOTO_MAX_CARACTERES`), fichier de plus de 20 Mo refusé avant lecture ; sans photo, avatar aux initiales.
- **Matières** (partie C, `ui/choix-matieres`) : 5 matières dans `public/data/contenus/matieres.json` (`pervasive`, `graphes`, `probabilites`, `reseaux`, `test-logiciel`). Profil : `matieres` (au moins une, Informatique pervasive par défaut, la dernière ne se retire pas) et `examens` (date par matière suivie, facultative) ; un ancien profil avec `dateExamen` la donne à Informatique pervasive (`validerProfil`, initialisation, import). **Matière en cours** (`matiereEnCours`) : choisie dans Activités, sinon l'examen à venir le plus proche, sinon la première suivie ; la source navigateur en tire `examenJours` (R5). /demo reste sur Informatique pervasive. Le choix fait dans Activités n'est pas enregistré : au lancement suivant, l'examen le plus proche reprend la main.
- **Contenus par matière** (partie D) : chaque matière a 10 flashcards, 10 questions de QCM (QCM rapide = 5), un résumé d'une page par chapitre (4 chapitres), un catalogue (QCM, flashcards, résumé audio du ch. 1, résumé express du ch. 2) et un catalogue de vidéos (`videos.json`, partie G) ; chaque matière a aussi ses annales (`<matière>/annales.json`, deux sujets, voir « Annales » ; `fichiers.annales` null reste possible : pas d'annales). `matieres.json` donne les chemins (`fichiers`, relatifs à `data/contenus/`, vérifiés par `cheminContenu`). Identifiants uniques entre matières (`tg-`, `mp-`, `rx-`, `tl-`, questions `rx-q01`…) ; vérifié par `matieres-donnees.spec.ts`.
- **Changement de matière** (/app) : `AppEtudiant` suit `MatiereCourante.courante()` ; il lit le catalogue de la matière, la passe à `ContenusRevision.choisirMatiere` (résumés, QCM, annales relus ; réponse d'une matière quittée ignorée), reconfigure le moteur (mêmes règles : les poids visent des types d'activité) et rouvre la session : l'accueil de la nouvelle matière, R5 rejoué. Les cartes du cours d'une matière sont copiées dans la base à sa première ouverture (`SuiviRevision.ajouterCartesDuCours`, aussi après un import). Contenus illisibles : message, la matière précédente reste.
- **L'accueil le dit** : titre « Examen de réseaux dans » (`examenDe`) avec le badge J-n, ligne « RX Réseaux · examen le plus proche de vos 3 matières » (ou « choisie dans Activités », « aucune date d'examen : la première de vos matières » ; rien avec une seule matière) ; PC : pastille « Réseaux · examen J-3 ». Dans un catalogue sans annales, R5 met le QCM en tête : « Ne plus mettre le QCM en tête », « Pourquoi le QCM en tête ? » (`libelleAnnuler`, `questionPourquoi`). Toutes les matières ont maintenant des annales : à égalité (+30 chacun), l'ordre du catalogue met les annales en tête.
- **Activités** : carte « Matière » (une par matière suivie, code, échéance, `aria-pressed`), motif dessous, « Revenir à l'examen le plus proche » après un choix. Choisir une matière rouvre l'accueil de cette matière.
- **Progrès séparés par matière** : `SuiviRevision` filtre cartes, états, résultats de QCM et d'annales et séances par `matiereDe(x)` (absent = Informatique pervasive) ; tout nouvel enregistrement porte `matiere`. Progrès et Mes flashcards nomment la matière dans l'en-tête (« PROGRÈS · RÉSEAUX »).
- **Mes données** (Mon profil, /app) : « Exporter une sauvegarde » (`revision-contexte-AAAA-MM-JJ.json` : `format`, `version` 1, `exporteeLe`, toutes les collections) ; « Importer une sauvegarde » (validée élément par élément par `sauvegarde.ts`, message qui dit où, 10 Mo au plus, refusée = rien ne change, acceptée = tout est relu) ; « Tout effacer » (confirmation dans la page, retour à la présentation).
- **Progrès** (`ecran-progres`, `progres.ts`) : par chapitre, éléments maîtrisés / éléments (flashcards dont la dernière réponse est « Je sais », questions de QCM dont la dernière réponse est juste) ; global = tous les éléments maîtrisés / tous les éléments, repris sur l'accueil (« N % révisé ») ; scores des QCM ; épreuves d'annales rendues (« 15/20 (3/4 pts) · 2/3 questions traitées · 18 min ») ; cartes à revoir (« Revoir cette carte ») ; historique des séances par jour, avec leur contexte. Une section vide le dit (« Aucun QCM terminé pour l'instant. »).
- **Mes flashcards** (`ecran-mes-cartes`, depuis Activités et Progrès) : ajouter (chapitre, question, réponse, exemple facultatif), modifier, supprimer (confirmation) ; les cartes du cours ne se modifient pas. Ordre d'une séance (`ordreDeSeance`) : à revoir (la plus ancienne d'abord), jamais vues (celles de l'étudiant d'abord), puis sues.
- **Aucun élément inactif** : barre Accueil, Activités, Progrès, Contexte, Profil ; chaque bouton mène quelque part (vérifié dans `ecrans-suivi.spec.ts`).
- **Tests** : `src/testing/depot.ts` (`fournirDepot`, `FauxCanal`, `servirSuivi`, `servirContenus` : tous les fichiers de `data/contenus/`, dans n'importe quel ordre) ; `src/testing/contenus.ts` (`FICHIERS_CONTENUS`) ; `depot-stockage.spec.ts` (même contrat sur la mémoire et sur IndexedDB, avec `fake-indexeddb`), `sauvegarde.spec.ts`, `progres.spec.ts`, `suivi-revision.spec.ts`, `photo.spec.ts`, `ecrans-suivi.spec.ts`, `ouverture.spec.ts` ; `app.spec.ts` vérifie l'isolement de /demo.

## Téléchargements et application hors ligne (partie E)
- **PWA** : `@angular/service-worker` (`provideServiceWorker` dans `app.config.ts`, build de production seulement), `ngsw-config.json`, `public/manifest.webmanifest` (`start_url` et `scope` relatifs : `./app`, `./`), icônes `public/icones/` (fiche Seyès sur bleu Bic, « R·C » en Archivo ; 192, 512, masquable 512, Apple 180, 32). Le service worker garde **en préchargement** l'application (JS, CSS, polices, icônes) et les données de base : `rules.json`, scénarios, `contenus/*.json` (matières et Informatique pervasive). /demo et /app marchent donc sans réseau après une première visite, aussi sous `/assistant-revision-contextuel/` (chemins du `ngsw.json` préfixés par le base-href). Une nouvelle version est prise au rechargement suivant (deux rechargements si l'onglet était ouvert).
- **Réessayer** passe outre le service worker (`ngsw-bypass=1`), sinon la copie hors ligne répondrait toujours.
- **Téléchargements** (`ui/ecran-telechargements`, carte dans Activités, /app seulement) : une ligne par matière, suivies d'abord ; Informatique pervasive « livrée avec l'application · toujours disponible » ; sinon « Non téléchargée · 6 fichiers », « Téléchargement… 2 / 6 », « Téléchargée le 07/12 à 08:42 · 16 ko » (Mettre à jour, Supprimer), « Incomplète ». Espace utilisé : total des téléchargements, `navigator.storage.estimate()` (tout le site) et persistance (`persist()` demandé après un premier téléchargement). Hors ligne (`configuration.horsLigne`, réseau réel ou simulé) : pas de bouton Télécharger. Section « Vidéos » en dessous (partie G).
- **`Telechargements`** (`donnees/telechargements.ts`) : `telecharger(matiere)` lit chaque fichier (`fichiersDeMatiere`, en-tête `ngsw-bypass`), vérifie le JSON, puis écrit tout dans le magasin : complet ou rien (« pas de réseau », « fichier abîmé »). `etatMatiere`, `disponibles(liste)`, `taille` (« 16 ko », « 1,2 Mo », « 2,6 Go »). **Magasin** (`MAGASIN_FICHIERS`) : Cache Storage `revision-contexte-telechargements` (date dans l'en-tête `x-telecharge-le`), mémoire sans Cache Storage (tests).
- **Lecture** : `ChargeurDonnees` lit le réseau d'abord, puis la copie téléchargée ; sans copie, l'erreur du réseau.
- **Matières hors ligne** : une matière dont le catalogue est illisible (hors ligne, non téléchargée) est écartée (`MatiereCourante.marquerIllisible`) ; `matiereEnCours` prend la plus proche des autres matières suivies (`remplace`), l'accueil dit « Réseaux n’est pas téléchargée : en attendant le réseau ». Au lancement, `ouvrirPremiereMatiere` essaie les matières suivies, puis Informatique pervasive. Elle revient avec l'événement `online`, un « Réessayer » réussi, son téléchargement ou un nouveau clic dans Activités. Activités hors ligne : seules les matières disponibles (et celle en cours) sont proposées, « Hors ligne : Théorie des graphes n’est pas téléchargée. »
- **Vérifié** sur un build `--base-href /assistant-revision-contextuel/` servi comme Pages : service worker actif sur ce chemin, Réseaux téléchargée, serveur arrêté puis rechargement de /app : l'application et Réseaux s'ouvrent ; Théorie des graphes (non téléchargée) est remplacée et l'accueil le dit.
- **Tests** : `telechargements.spec.ts` (fichiers, progression, complet ou rien, suppression, lecture de secours), `app-etudiant.spec.ts` (écran Téléchargements, matière illisible puis retour du réseau, réseau simulé « aucun »), `ouverture.spec.ts` (lancement hors ligne), `matieres.spec.ts`.

## Carte de Mes lieux (partie F, `ui/carte-lieux`)
- **OpenStreetMap** avec Leaflet, sans clé : tuiles `tile.openstreetmap.org`, attribution « © les contributeurs d’OpenStreetMap » visible. Leaflet et `leaflet.css` ne sont chargés qu'à l'ouverture de Mon profil (morceau à part, gardé par le service worker comme le reste).
- **Placer** : choisir Maison, Campus ou Bibliothèque (`aria-pressed`, le premier non enregistré d'abord), puis cliquer sur la carte, glisser le repère, ou « Placer … au centre » (clavier : la carte se déplace aux flèches, + et − pour zoomer). `Localisation.placer` : point exact (précision 0, origine `carte`), rayon gardé. Message « Campus placé sur la carte : reconnu dans un rayon de 150 m. » (accords dans `participe`).
- **Recherche d'adresse** (`RechercheAdresse`) : Nominatim (`format=jsonv2`, 5 résultats, français), au clic sur « Chercher » seulement, une requête par seconde au plus (règle d'usage) ; « Placer Bibliothèque ici » enregistre le point avec l'adresse (origine `adresse`, affichée en court : deux premières parties). Trop court, rien trouvé, sans réseau, 429 : un message, jamais d'exception.
- **Rayon** : curseur par lieu enregistré (50 à 500 m), cercle tiré sur la carte ; la confiance reste celle de la précision du GPS (± 30 m → 0,90).
- **Hors ligne** (`configuration.horsLigne`, réel ou simulé) : la carte et la recherche laissent place à « Hors ligne : pas de carte. … « Utiliser ma position actuelle » reste possible ». Tuiles qui n'arrivent pas : bandeau sur la carte, qui reste cliquable ; Leaflet introuvable : message, la recherche reste.
- **Couleurs** : classes posées par Leaflet (`repere-lieu`, `rayon-lieu`, `point-ici`) stylées par les variables du mode (bleu Bic le jour, ambre le soir) ; styles globaux préfixés par `.carte-lieux` (`ViewEncapsulation.None`).
- **Tests** : `FABRIQUE_CARTE` remplacée par une fausse carte (`carte-lieux.spec.ts` ; `src/testing/carte.ts` pour les écrans qui ouvrent Mon profil), `recherche-adresse.spec.ts`, `mes-lieux.spec.ts` (rayon, stockage), `source-navigateur.spec.ts` (placer, rayon élargi → lieu reconnu aussitôt).
- **Vérifié** dans le navigateur (position et micro remplacés par des faux) : carte chargée, maison placée au clic, campus trouvé par son adresse, rayon 300 m, réseau simulé « aucun » → message, téléphone 375 px.

## Vidéos (partie G, `ui/ecran-video`, `ui/video`)
- **Catalogue** : `videos.json` par matière (`fichiers.videos` de `matieres.json` ; `contenus/videos.json` pour Informatique pervasive) : `id` (préfixe de la matière), `titre`, `chapitre`, `resume`, `dureeS`, `fichier`, `sousTitres`, `affiche` (relatifs à `data/`, sous `videos/`, vérifiés par `cheminVideo`), `octets`. `fichier` null = « Vidéo à ajouter » (chemin attendu, renvoi à `docs/videos.md`), comme un fichier introuvable (erreur du lecteur) : jamais d'erreur affichée. Les vidéos ne sont pas des activités du moteur (`TYPES_ACTIVITE` inchangé : S1 reste à 8 / 8, S4 à 5 / 5).
- **Fichiers** : `public/data/videos/<matière>/<nom>.mp4` (H.264 + AAC, `faststart`), `.vtt`, `.jpg` ; 20 Mo au plus (`VIDEO_MAX_OCTETS`). Le service worker ne les garde pas : seulement Téléchargements.
- **Lecteur** (`EcranVideo`, vue `video` de la coque, ouvert depuis la section « Vidéos » d'Activités) : lecture, pause, reculer de 10 s, position, vitesses 0,75–1,5×, sous-titres (`lireVtt`, superposés au cadre 16:9), son ; clavier Espace ou K, ← → (5 s), C (sous-titres), M (son). Source : la copie téléchargée (URL d'objet), sinon `data/videos/…?ngsw-bypass=1`.
- **Reprise** (`PositionsVideo`) : base locale, collection `parametres`, `video:<id>` (secondes, durée, vue, date) ; enregistrée toutes les 5 s, à la pause et à la fin ; reprise au-delà de 5 s (« Reprise à 0:42, là où vous vous étiez arrêté. » · Recommencer), « vue en entier » à 3 s de la fin (repart du début). /demo a la sienne, en mémoire (`FOURNISSEURS_DEMONSTRATION`) ; Mes données la relit après un import.
- **Adaptations** (`adaptationVideo`, fonctions pures) : son interdit d'après les raisons d'exclusion du moteur (`interdictionAudio` : bruit ≥ 70 dB, bruit inconnu, contexte incertain, économie) → muet, sous-titres affichés et la raison (« Son coupé : bruit trop fort (82 dB). Sous-titres affichés. »), « Remettre le son » reste possible ; économie → avertissement, vidéo masquée, « Regarder quand même, en muet » ; 4G et vidéo non téléchargée → avertissement avec la taille, `preload="none"` ; hors ligne → seules les vidéos téléchargées se lisent (les autres grisées dans Activités, « indisponible sans réseau »).
- **Téléchargements** : section « Vidéos » (matières suivies) : « Non téléchargée · 2,3 Mo », « Téléchargement… 45 % », « Téléchargée le 07/12 à 08:42 · 2,4 Mo » (Supprimer). Vidéo, sous-titres et affiche, tout ou rien ; refusée au-delà de 20 Mo ou si les sous-titres ne commencent pas par `WEBVTT`. Résumé : « 1 matière et 1 vidéo téléchargées pour réviser sans réseau. »
- **Vidéos fournies** (7) : fabriquées par `scripts/videos/fabriquer.py` à partir de leur texte exact (`scripts/videos/textes/<matière>.json`) : diapositives 1280 × 720 dessinées avec Pillow aux couleurs du mode standard (Seyès, bristol, bleu Bic, Archivo et IBM Plex Mono), une phrase = un WAV de la voix française de Windows (`voix.ps1`, System.Speech, « Microsoft Hortense Desktop » ; `dit` = prononciation, `texte` = sous-titre), montage ffmpeg (H.264 still image + AAC), sous-titres calés sur la durée réelle de chaque phrase, `dureeS` et `octets` reportés dans le catalogue. Informatique pervasive : « Le contexte U/P/E » (ch. 8, 68 s), « Les règles ECA » (ch. 11, 63 s), « Hystérésis et confiance » (ch. 10, 61 s), environ 2,2 Mo chacune ; une par autre matière : parcours en largeur et en profondeur, chaînes de Markov, fenêtre de congestion TCP, classes d'équivalence (48 à 54 s). Mode d'emploi pour ajouter ses vidéos : `docs/videos.md`.
- **Tests** : `videos.spec.ts` (chemins, durée, WebVTT, adaptations, positions), `ecran-video.spec.ts` (S1 maison, bus 82 dB en 4G, économie, tunnel, « Vidéo à ajouter », clavier), `telechargements.spec.ts` (progression, trop lourde, sous-titres abîmés), `matieres-donnees.spec.ts` (catalogues de toutes les matières ; sous-titres des 3 vidéos relus : `.vtt` importés en texte, loader `text` d'angular.json, `src/types/textes.d.ts`), `app-etudiant.spec.ts` (Téléchargements).

## Git
- Branche `main` toujours prête pour la démo, branches courtes `feat/...`, fusion chaque jour.
- Commits : `feat:`, `fix:`, `docs:`, `test:`. Les deux membres committent.
- README : description, GIF de la démo, liens /demo, /app, /admin, adaptations, captures, fonctionnalités, schéma d'architecture, scénarios, `npm install` puis `npm start`. GIF et captures dans `docs/captures/` (Chrome headless sur le build de production, S1 rejoué dans /demo et /app).
- Tag `v1.0` le mercredi avant 20h.

## Déploiement (étape 14)
- **GitHub Pages** : https://selimtech2004-fst.github.io/assistant-revision-contextuel/ (/demo et /app). Réglage unique du dépôt : Settings > Pages > Source = « GitHub Actions ».
- `.github/workflows/deploiement-pages.yml`, à chaque push sur `main` (ou à la main, onglet Actions) : `npm ci`, tests (pas de mise en ligne si un test échoue), `ng build --base-href <base_path>/` (base_path donné par `configure-pages` : `/assistant-revision-contextuel`), copie de `index.html` en `404.html`, puis `deploy-pages`.
- **Rechargement direct** de /app ou /demo : Pages ne trouve pas le fichier et sert `404.html`, qui est l'application ; le routeur affiche la bonne page (statut HTTP 404, sans effet visible). Une fois le service worker installé, c'est lui qui sert `index.html` pour ces adresses (aussi hors ligne).
- **Chemins** : toujours relatifs au `<base href>` (`data/...`, `href="app"`, `href="demo"`) ; jamais de `/` en tête.
- En local sous Git Bash, `--base-href "/..."` est converti en chemin Windows : préfixer par `MSYS_NO_PATHCONV=1`.

## Ordre de travail
1. Squelette Angular + structure des dossiers + JSON (scénarios, règles, contenus).
2. Gestionnaire de contexte + moteur de règles + tests.
3. Console de démo fonctionnelle (même sans beau design).
4. Écrans étudiant et 6 modes.
5. Éditeur de règles, cas d'erreur, finitions, déploiement (GitHub Pages).

## Annales (correction avant gel, partie 1 : `ui/annales`, `ui/annales/epreuve-annales`)
- **Sujets** : `annales.json` de chaque matière (`FichierAnnales` : `activite`, `sujets`) ; deux sujets par matière, « Session principale 2025 » et « Rattrapage 2024 », chacun avec un en-tête d'examen (durée, documents non autorisés, calculatrice, barème sur 20) et 3 à 5 exercices (`nature` : cours, calcul, étude de cas, vrai ou faux justifié, tableau ; `schema` facultatif, lignes à chasse fixe). Questions (`TYPES_QUESTION_ANNALE`) : `ouverte` (corrigé type + `bareme` de critères), `numerique` (`reponse`, `tolerance`, `unite`), `choix` (une bonne réponse), `vrai-faux` (choix corrigé `pointsChoix` + justification au barème), `tableau` (cellules `texte` données, `nombre` avec tolérance, `accepte` : textes acceptés sans casse ni accents). Points des questions = 20, durées = durée du sujet, aucune question de plus de 20 min : vérifié par `annales.spec.ts` pour les 5 matières, avec le corrigé qui obtient tous les points automatiques.
- **Calculs** (`annales.ts`, fonctions pures) : `partiesDuSujet` (parties de 20 min au plus, une question n'est jamais coupée), `epreuve(sujet, partie)`, `lireNombre` (virgule, espaces, signe −), `corrigerQuestion` (fermé : automatique ; ouvert : critères cochés), `noteSur20` (au quart de point).
- **Épreuve** (`EpreuveAnnales`, `disposition` téléphone ou bureau) : choix du sujet (en-tête, « Commencé : 3/11 questions · 12 min passées », dernière note ; Commencer, Reprendre, Recommencer) ; sur téléphone, en transport ou en version courte, choix d'une partie (« Partie 1 · Ex. 1 · 16 min · 4 pts », note de la partie). Puis l'épreuve : chronomètre à rebours sur l'horloge de l'application (×60 : une minute par seconde), **Pause** (chronomètre arrêté, brouillon enregistré, « Reprendre l'épreuve »), onglets des questions (en cours, rédigée, à faire), énoncé de l'exercice rappelé à sa première question, « Rendre la copie ». Correction : verdict des questions fermées (« Faux · Attendu : mixte »), corrigé type, grille à cocher, total et note sur 20 ; « Enregistrer ma note » (`SuiviRevision.terminerAnnales`) : la note va dans Progrès et dans la séance.
- **Reprise** : `SessionAnnales`, base locale, réglage `brouillon-annales` (version 2 : un brouillon par sujet, réponses partagées entre le sujet complet et ses parties, question affichée, secondes passées par épreuve `complet`, `p1`…, dernière épreuve ouverte). Quitter l'écran met en pause et enregistre ; on reprend à la même question avec le temps restant. Un brouillon de l'ancienne version (une seule épreuve) est laissé de côté.
- **Exclusions inchangées** : R1 exclut toujours les annales en transport ; la version courte (20 min) sert l'exclusion « durée > temps disponible ». Les annales des matières téléchargeables sont `enLigne: false` (lisibles hors ligne une fois téléchargées) ; celles d'Informatique pervasive restent `enLigne: true` (S1 inchangé).

## Fenêtres et barre du transport (correction avant gel, partie 2)
- **Fenêtres** : « Où êtes-vous ? » (question du système ou « Corriger »), « Combien de temps ? » et « Pourquoi ? » s'ouvrent au-dessus de l'écran en cours (`EcranEtudiant.fenetre`, `vueFond`) : cet écran reste affiché derrière, assombri par `--voile` et inerte (`.plan[inert]`), jamais un écran factice. La fenêtre prend les couleurs du **mode actif** (`data-mode` de `.fenetre` : standard, transport noir et jaune, soir brun et ambre) ; hors ligne, bande hachurée en haut de la feuille (`modes.css`). Téléphone : feuille qui monte du bas ; ordinateur (≥ 760 px) : fenêtre centrée (« Où êtes-vous ? » : carte des capteurs à gauche, question à droite). Un clic sur le voile ou Échap ferme « Pourquoi ? », « Combien de temps ? » et « Corriger » ; la question du système attend une réponse. Le focus va dans la feuille à l'ouverture.
- **Bandeaux** (économie, « Lieu bruyant ? ») : aux couleurs du mode actif aussi, sans voile (V02).
- **Barre du bas du transport** : l'état réel du son. Bus et calme : « Son actif », haut-parleur ; son coupé (bruit ≥ 70 dB, bruit inconnu, économie) : « Son coupé », haut-parleur barré, et « Sous-titres ». Les icônes portent `data-icone` (tests).

## Mode soir sans texte figé (correction avant gel, partie 4)
- **Selon l'heure simulée** (`ui/ecran-standard`) : avant minuit « Dernière ligne droite. » (« Révision du soir. » sans examen proche), « Recommandé ce soir », « Il est tard et l'examen est demain : … », « Demain matin : QCM rapide de 5 min » ; de 00:00 à 06:00 « Il est tard. », « Recommandé cette nuit », « Il est 01:20 et l'examen est demain : … », « Ce matin : … ». La version courte proposée est la plus brève du catalogue (`versionCourte`, hors activités en ligne).
- **Pause conseillée** : toutes les 25 min (`PERIODE_PAUSE_MIN`) depuis le début du mode soir (`debutDuMode(deroulement, 'soir')`, passé par la coque en `debutSoir`), passage de minuit compris (`pauseConseillee` dans `ui/presentation.ts`) : mode soir depuis 22:00 → 22:25, puis 22:50 ; S3 (22:30) → 22:55.
- **« Prévu hier soir »** (`ui/prevu-matin`) : le soir, la proposition est enregistrée (`PrevuMatin`, base locale, `parametres` « prevu-matin » : activité, titre, durée, heure ; une seule, pas réécrite la même nuit). De jour (06:00–22:00), le jour même ou le lendemain d'une proposition de soirée (seulement le jour même après minuit), `app-carte-prevu` en tête de l'accueil (téléphone et PC) : « PRÉVU HIER SOIR · QCM rapide 5 min · Commencer / Ignorer » (« Prévu cette nuit » après minuit). Commencer ouvre la version courte (`commencer(id, true)` de la coque), les deux boutons la retirent. Absente si l'activité n'est pas dans le catalogue de la matière en cours. /demo : S3 puis S1 la montre (dépôt en mémoire, `FOURNISSEURS_DEMONSTRATION`) ; Mes données la relit après un import.
- **Plan du temps** (PC) : au plus 2 h (`PLAN_MAX_MIN` = 120 dans `planDuTemps`) : avec 979 min avant minuit, « Plan des 2 heures à venir » : annales 90, pause 10, correction 20 ; aucune étape de plus de 120 min. « classées pour 16 h 19 » (`dureeCourte`) sur l'accueil.
- **Tests** : `prevu-matin.spec.ts` (nuit, visibilité, base locale), `presentation.spec.ts` (pause, début du mode, puce du verrou), `annales.spec.ts` (plan de 979 min), `activites.spec.ts` (S3 puis S1 : carte, Commencer → QCM rapide 5 questions ; 01:20 : « Il est tard », Ignorer).

## Correction immédiate et verrouillage (correction avant gel, partie 3)
- **Sans hystérésis** : l'hystérésis ne concerne que les capteurs. Une correction qui rend fausses les conditions de `confirmation` d'une règle maintenue (R1 : lieu = bus) la fait sortir aussitôt (`Transition.parEtudiant`, motif « contexte corrigé par l'étudiant (lieu = bus : non) : sortie immédiate, sans hystérésis ») et l'empêche d'entrer tant que la valeur reste fixée (`maintenus.R1.parEtudiant`, verdict « tenue à l'écart », pas de DUR). Si les capteurs permettaient déjà la sortie (S1 à 08:53), c'est une sortie ordinaire. Correction au même instant que l'entrée (« Campus » à 08:42) : le relevé est retraité, R1 n'entre pas ; le journal l'écrit comme une sortie.
- **« Pendant »** dans « Où êtes-vous ? » : « 10 min » (défaut) ou « Jusqu'à ce que je change » (`Correction.verrou` : `10-min`, `jusqu-a-changement`). Message « votre réponse s'applique tout de suite ».
- **Verrouillage** (`GestionnaireContexte`) : seuls le lieu et le bruit corrigés sont figés ; une mesure valide qui dit autre chose est ignorée et notée (`ContexteInterprete.ignorees` : variable, valeur, source, valeur gardée). Batterie, réseau, heure, vitesse suivent leurs capteurs et déclenchent leurs règles. Fin : 10 min après la correction, `deverrouiller()`, ou une nouvelle réponse ; « jusqu'à ce que je change » n'expire jamais. `ContexteInterprete.verrou` : variables, depuis, `jusqua` (« 08:52 », null sans limite).
- **Puce** « Contexte fixé par vous · Campus · calme · jusqu'à 08:52 · Déverrouiller » en haut de l'écran (`.verrou`, `role="status"`, `texteVerrou` dans `ui/presentation.ts`, icône `verrou`), aux couleurs du mode. **Déverrouiller** : `AdaptationService.deverrouiller()` (geste `deverrouiller`), les capteurs reprennent la main (dans le bus, R1 revient aussitôt).
- **/app** : changer le lieu ou le bruit à la main dans le panneau, c'est « je change » : `Echantillon.deverrouiller` lève le verrou de cette variable au relevé suivant (le GPS ou le micro réels restent ignorés).
- **Journal ECA** : « Réponse de l'étudiant · lieu = campus · ambiance = calme → confiance 1, fixé 10 min (jusqu'à 08:52), appliqué tout de suite » ; « Capteur ignoré · valeur capteur ignorée : contexte fixé par l'utilisateur (GPS : bus ; lieu gardé : campus · micro : 82 dB ; bruit gardé : 45 dB) » (une fois par nouvelle valeur) ; « Contexte déverrouillé ». Carte Décision ETU : « Confiance 1, fixé jusqu'à 08:52 : appliqué tout de suite ».
- **Tests** : `gestionnaire-contexte.spec.ts` (verrou 10 min, sans limite puis Déverrouiller, batterie et réseau pendant le verrou, sortie immédiate de R1 et retour à la fin du verrou), `journal-eca.spec.ts`, `ecran-etudiant.spec.ts` (puce, Déverrouiller), TD 6 V35–V36.

## Activités jouables (`ui/ecran-qcm`, `ui/ecran-resume`, `ui/ecran-annales`, `ui/audio`)
- **QCM** (`qcm.json`, 10 questions du cours ; QCM rapide = 5) : correction immédiate avec explication, score final, liste « À revoir ». Clavier : 1–4 ou A–D, flèche droite ou Entrée.
- **Résumé** (`resumes.json`, une page par chapitre 8 à 13) : suit le mode (gros texte en transport, couleurs du soir), pages précédente / suivante, ← →.
- **Écoute** : même page lue par `speechSynthesis` (`SyntheseNavigateur`, `LecteurVocal`) : une phrase par énoncé, paragraphe lu surligné, lecture, pause (= coupe et redit la phrase), vitesses 0,75–1,5×. Interdite d'après les raisons d'exclusion du moteur (`estRaisonAudio`, `interdictionAudio`) : bruit fort ou inconnu, contexte incertain, mode économie ; une lecture en cours s'arrête avec la raison.
- **Annales sur téléphone** : mêmes sujets que sur PC, par parties de 20 min au plus, une question par écran (voir « Annales »).
- `ui/activite-commune.css` : styles partagés des trois écrans.

## Ordinateur : deux colonnes et raccourcis (correction avant gel, partie 5)
- **QCM réparé** : l'écran était centré deux fois (coque à 760 px + marges calculées sur toute la largeur) : il restait ~80 px, la question disparaissait et « CHOISISSEZ UNE RÉPONSE » était écrasé. Marges fixes (`activite-commune.css`), la coque seule centre : 760 px dès 800 px de conteneur ; dès 1024 px, QCM, flashcards, résumé (express et audio), Activités et Progrès vont jusqu'à 1240 px (`ecran-etudiant.css`, qui met aussi `.vue` en ligne pour les trois premiers).
- **Panneau latéral** (≥ 1024 px, `@container coque`) : le contenu de l'activité dans `.colonne`, à côté `aside.panneau` de 300 px (`deux-colonnes.css` ; sur téléphone `.colonne` en `display: contents` et panneau masqué : rien ne change). QCM : répondues, justes, à revoir, une case par question (juste, fausse barrée, en cours) ; flashcards : sues, à revoir, restantes, une case par carte, liste des cartes à revoir ; résumé : sommaire des chapitres (`aria-current`, clic = page), « 4 chapitres lus sur 6 ». Puis `app-contexte-lateral` : puces du contexte (`pucesContexte`), adaptations en vigueur (`adaptationsEnVigueur` : mode, son coupé, hors ligne, économie, affichage sûr) et raccourcis de l'écran (`<kbd>`). Couleurs du mode (transport, soir).
- **Activités et Progrès** : `.corps.deux-colonnes` (`feuille-commune.css`) avec `.col-contenu` et `.col-laterale` ; Activités : catalogue et vidéos à gauche, matière, Mes flashcards, Téléchargements et contexte (`.seulement-large`) à droite ; Progrès : chapitres et cartes à revoir à gauche, QCM, annales et historique à droite. Sur téléphone, l'ordre d'une colonne est gardé.
- **Raccourcis** sur tout le document (`(document:keydown)`, `ui/clavier.ts` : ignorés dans un champ, avec Ctrl, Alt ou Cmd, ou sous une fenêtre `[inert]`) : QCM 1–4 ou A–D, → ou Entrée ; flashcards Espace (retourner ; sur un bouton, Espace l'active déjà), ← à revoir, → je sais ; résumé ← → ; écoute Espace = lecture ou pause.
- **Vérifié dans le navigateur** à 390 et 1440 px : /app (QCM, flashcards, résumé, écoute, Activités, Progrès, bureau S2, transport, « Pourquoi ? », « Où êtes-vous ? » avec « Pendant », puce du verrou, bandeau économie, incertain, soir, « Prévu hier soir ») et /demo S2 (cadre d'ordinateur, panneau du QCM). Tests : `deux-colonnes.spec.ts`.
