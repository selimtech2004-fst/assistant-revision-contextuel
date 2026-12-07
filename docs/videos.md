# Vidéos de cours : ajouter les vôtres

Chaque matière peut proposer de courtes vidéos (Activités, section « Vidéos »). Le lecteur a la lecture, la pause, la vitesse (0,75× à 1,5×), des sous-titres WebVTT et la reprise à l'endroit où l'on s'était arrêté (position gardée dans la base locale du navigateur). Il s'adapte au contexte comme le reste de l'application (voir plus bas).

Une vidéo prévue mais sans fichier s'affiche « Vidéo à ajouter », avec le chemin attendu. Ce n'est pas une erreur : l'application continue de marcher.

## 1. Déposer les fichiers

Rangez les fichiers sous `public/data/videos/<matière>/` (`pervasive`, `graphes`, `probabilites`, `reseaux`, `test-logiciel`) :

| Fichier | Format | Remarque |
|---|---|---|
| `nom.mp4` (ou `nom.webm`) | MP4 H.264 + AAC, ou WebM VP9 + Opus | **moins de 20 Mo** (au-delà, le téléchargement hors ligne est refusé). 1280 × 720 suffit. |
| `nom.vtt` | WebVTT, UTF-8 | sous-titres, obligatoires : ils remplacent le son dans un lieu bruyant |
| `nom.jpg` | JPEG | affiche, montrée avant la lecture (facultative, mais conseillée) |

Les noms : minuscules, chiffres et tirets seulement (`regles-eca.mp4`). Tout autre chemin est refusé (`cheminVideo`).

Pour convertir une vidéo quelconque au bon format (ffmpeg : `winget install Gyan.FFmpeg`) :

```powershell
ffmpeg -i ma-video.mov -vf "scale=1280:-2" -c:v libx264 -crf 23 -preset slow -c:a aac -b:a 96k -movflags +faststart public/data/videos/reseaux/congestion-tcp.mp4
```

`-movflags +faststart` place l'index au début du fichier : la lecture commence avant la fin du chargement.

## 2. Écrire les sous-titres

Un fichier texte qui commence par `WEBVTT`, puis une réplique par bloc (deux lignes de 42 caractères au plus) :

```
WEBVTT

1
00:00:00.500 --> 00:00:04.200
La fenêtre de congestion limite
ce que TCP envoie sans accusé.

2
00:00:04.400 --> 00:00:08.900
Elle double à chaque aller-retour,
jusqu'au seuil.
```

Les balises (`<i>`, `<v Nom>`) sont acceptées et retirées à l'affichage. Un fichier qui ne commence pas par `WEBVTT` est refusé au téléchargement (« sous-titres abîmés »).

## 3. Décrire la vidéo dans le catalogue de la matière

Le catalogue est `public/data/contenus/videos.json` pour Informatique pervasive et `public/data/contenus/<matière>/videos.json` pour les autres (chemin donné par `matieres.json`, champ `fichiers.videos`) :

```json
{
  "videos": [
    {
      "id": "rx-v1",
      "titre": "TCP : la fenêtre de congestion",
      "chapitre": 4,
      "resume": "Démarrage lent, évitement de congestion : comment TCP règle son débit.",
      "dureeS": 75,
      "fichier": "videos/reseaux/congestion-tcp.mp4",
      "sousTitres": "videos/reseaux/congestion-tcp.vtt",
      "affiche": "videos/reseaux/congestion-tcp.jpg",
      "octets": 3120000
    }
  ]
}
```

| Champ | Rôle |
|---|---|
| `id` | unique dans toute l'application (préfixe de la matière : `ip-`, `tg-`, `mp-`, `rx-`, `tl-`) ; sert aussi à garder la position de reprise |
| `chapitre` | un chapitre de la matière (`activites.json`) |
| `dureeS` | durée en secondes, affichée avant le chargement |
| `fichier`, `sousTitres`, `affiche` | chemins relatifs à `public/data/` ; `null` tous les trois = « Vidéo à ajouter » |
| `octets` | taille du fichier vidéo, annoncée sur réseau mobile et dans Téléchargements ; `null` si inconnue (« cette vidéo consomme vos données ») |

`npm test` vérifie chaque catalogue (`matieres-donnees.spec.ts`) : chapitre existant, chemins valides, taille sous 20 Mo, identifiants uniques.

## 4. Ce que fait l'application

| Contexte | Lecteur |
|---|---|
| Bruit ≥ 70 dB, bruit inconnu (micro refusé) ou contexte incertain | son coupé, sous-titres affichés, raison donnée (« Son coupé : bruit trop fort (82 dB) ») ; « Remettre le son » reste possible |
| Mode économie accepté | avertissement, vidéo masquée ; « Regarder quand même, en muet » |
| Réseau mobile (4G), vidéo non téléchargée | avertissement avec la taille, rien n'est chargé avant le clic sur Lecture |
| Hors ligne | seules les vidéos téléchargées se lisent ; les autres sont grisées dans Activités |

**Téléchargements** (Activités, puis Téléchargements, /app seulement) : une ligne par vidéo des matières suivies, avec sa taille. Le téléchargement garde la vidéo, ses sous-titres et son affiche dans le navigateur (Cache Storage), tout ou rien. Les vidéos ne sont pas gardées d'office par le service worker : seulement celles que l'étudiant télécharge.

**Clavier** : Espace ou K (lecture, pause), ← → (5 s), C (sous-titres), M (son).

## 5. Refaire les vidéos fournies

Les trois vidéos d'Informatique pervasive (« Le contexte U/P/E », « Les règles ECA », « Hystérésis et confiance ») sont fabriquées à partir de leur texte exact, `scripts/videos/textes/pervasive.json` :

```powershell
python scripts/videos/fabriquer.py scripts/videos/textes/pervasive.json
```

Le script dessine les diapositives 1280 × 720 aux couleurs de l'application (Pillow, polices du projet), fait dire chaque phrase par la voix française de Windows (`scripts/videos/voix.ps1`, System.Speech), monte le tout avec ffmpeg (H.264 + AAC), écrit les sous-titres à partir du texte, calés sur la durée réelle de chaque phrase, puis met à jour `dureeS` et `octets` dans le catalogue.

- Prérequis : Windows avec une voix française (« Microsoft Hortense Desktop »), Python 3 avec Pillow (`pip install pillow`), ffmpeg.
- Une seule vidéo : `--seulement ip-v2`. Débit de la voix : `--vitesse 1` (de -10 à 10). Garder les images et les WAV : `--garder`.
- Dans un texte, `texte` est ce qui s'affiche en sous-titre, `dit` (facultatif) ce que la voix prononce (« 0,60 » est dit « zéro virgule soixante »). `montre` donne le nombre d'éléments visibles pendant la phrase ; `surligne`, les lignes de code mises en avant.
- Types de diapositives : `titre`, `puces`, `cartes`, `chaine`, `code`, `barres`, `jauge`, `courbe`.

Pour une autre matière, créez `scripts/videos/textes/<matière>.json` sur le même modèle (`matiere`, `entete`, `videos`) : le catalogue de la matière est mis à jour de la même façon.
