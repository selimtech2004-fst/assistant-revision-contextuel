/** Contenus de révision (public/data/contenus/*.json), rangés par matière (matieres.json). */

/** Matière par défaut : celle des scénarios de /demo et des anciens profils (contenus à la racine de contenus/). */
export const MATIERE_PAR_DEFAUT = 'pervasive';

/** Fichiers d'une matière, relatifs à data/contenus/ ; `annales` null : pas de sujet d'annales. */
export interface FichiersMatiere {
  activites: string;
  flashcards: string;
  qcm: string;
  resumes: string;
  annales: string | null;
  /** Vidéos de la matière (videos.json) ; absent ou null : pas de vidéo. */
  videos?: string | null;
}

export interface Matiere {
  id: string;
  nom: string;
  /** Deux lettres pour les pastilles (« IP », « TG »). */
  code: string;
  /** Ce qu'on y révise, en une ligne. */
  description: string;
  fichiers: FichiersMatiere;
}

/** Informatique pervasive : contenus à la racine de contenus/ (ceux de /demo et des scénarios). */
export const MATIERE_PERVASIVE: Matiere = {
  id: MATIERE_PAR_DEFAUT,
  nom: 'Informatique pervasive',
  code: 'IP',
  description: 'Contexte, IHM adaptative, règles ECA, capteurs et confiance.',
  fichiers: {
    activites: 'activites.json',
    flashcards: 'flashcards.json',
    qcm: 'qcm.json',
    resumes: 'resumes.json',
    annales: 'annales.json',
    videos: 'videos.json',
  },
};

/**
 * Vidéo d'une matière (videos.json), lue dans l'écran Vidéo. Les fichiers sont sous public/data/videos/ (MP4 H.264
 * ou WebM, moins de 20 Mo), les chemins relatifs à data/. Sans fichier : « Vidéo à ajouter », sans erreur.
 */
export interface Video {
  id: string;
  titre: string;
  chapitre: number | null;
  /** Ce qu'on y apprend, en une phrase. */
  resume: string;
  /** Durée annoncée, en secondes (avant que le fichier soit lu). */
  dureeS: number;
  /** « videos/pervasive/contexte-upe.mp4 » ; null : vidéo à ajouter. */
  fichier: string | null;
  /** Sous-titres WebVTT (« videos/pervasive/contexte-upe.vtt ») ; null : sans sous-titres. */
  sousTitres: string | null;
  /** Image affichée avant la lecture (JPEG ou PNG) ; null : aucune. */
  affiche: string | null;
  /** Taille de la vidéo en octets, affichée avant le téléchargement ; null : inconnue. */
  octets: number | null;
}

export interface CatalogueVideos {
  videos: Video[];
}

/** Matière d'un résultat, d'une séance ou d'une carte enregistrés (absente : d'avant les matières). */
export function matiereDe(element: { matiere?: string }): string {
  return element.matiere ?? MATIERE_PAR_DEFAUT;
}

export interface ListeMatieres {
  matieres: Matiere[];
}

export const TYPES_ACTIVITE = ['annales', 'qcm', 'flashcards', 'audio', 'resume'] as const;
export type TypeActivite = (typeof TYPES_ACTIVITE)[number];

export interface Chapitre {
  numero: number;
  titre: string;
  /** Progression de l'étudiant, en pourcentage. */
  progression: number;
}

export interface VersionCourte {
  titre: string;
  dureeMin: number;
  detail: string;
}

export interface Activite {
  id: string;
  type: TypeActivite;
  titre: string;
  chapitre: number | null;
  dureeMin: number;
  detail: string;
  /** Demande le réseau (exclue hors ligne). */
  enLigne: boolean;
  /** Contient du son (exclue si le bruit est fort). */
  audio: boolean;
  /** Version proposée quand le temps manque ou en mode transport. */
  versionCourte?: VersionCourte;
}

export interface CatalogueActivites {
  chapitres: Chapitre[];
  /** L'ordre sert à départager deux activités à égalité. */
  activites: Activite[];
}

export interface Flashcard {
  id: string;
  /** Matière de la carte ; absente : Informatique pervasive (cartes d'avant les matières). */
  matiere?: string;
  chapitre: number;
  question: string;
  reponse: string;
  exemple: string;
}

export interface PaquetFlashcards {
  activite: string;
  cartes: Flashcard[];
}

export interface QuestionAnnale {
  numero: number;
  chapitre: number;
  points: number;
  dureeMin: number;
  enonce: string;
}

export interface SujetAnnales {
  activite: string;
  titre: string;
  dureeMin: number;
  questions: QuestionAnnale[];
}

/** Une page de lecture par chapitre ; `activite` : l'activité qui l'ouvre (résumé express, résumé audio), sinon null. */
export interface Resume {
  activite: string | null;
  titre: string;
  chapitre: number;
  idees: string[];
  paragraphes: string[];
}

export interface QuestionQcm {
  id: string;
  chapitre: number;
  question: string;
  /** Quatre réponses possibles. */
  choix: string[];
  /** Indice de la bonne réponse dans `choix`. */
  bonne: number;
  /** Affichée juste après la réponse (correction immédiate). */
  explication: string;
}

export interface PaquetQcm {
  activite: string;
  /** Nombre de questions du « QCM rapide » (version courte) : les premières. */
  versionCourte: number;
  questions: QuestionQcm[];
}
