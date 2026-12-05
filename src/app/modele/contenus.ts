/** Contenus de révision (public/data/contenus/*.json). */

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

export interface Resume {
  activite: string;
  titre: string;
  chapitre: number;
  idees: string[];
  paragraphes: string[];
}
