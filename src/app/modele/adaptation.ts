/** Sorties du moteur de règles et de la couche d'adaptation. */

import { Source, ValeurVariable } from './contexte';

export interface DetailScore {
  /** « R1 », « R5 », « mobile »… */
  origine: string;
  points: number;
}

export interface ScoreActivite {
  activiteId: string;
  score: number;
  details: DetailScore[];
  exclue: boolean;
  /** Ex. « 25 min > 18 min », « bruit trop fort », « hors ligne ». */
  raisonExclusion?: string;
}

/** Résultat du moteur pour un échantillon de contexte. */
export interface Decision {
  heure: string;
  /** Règles déclenchées à cet instant (front montant). */
  declenchees: string[];
  /** Règles dont l'effet prend fin à cet instant. */
  terminees: string[];
  /** Règles dont l'effet est en cours. */
  actives: string[];
  /** Activités triées : la 1re est recommandée, la 2e est l'alternative, les exclues à la fin. */
  classement: ScoreActivite[];
  recommandee: string | null;
  alternative: string | null;
  /** Confiance sous le seuil : aucune adaptation appliquée. */
  bloquee: boolean;
}

export const MODES_VISUELS = ['standard', 'transport', 'soir'] as const;
export type ModeVisuel = (typeof MODES_VISUELS)[number];

export const TYPES_PROPOSITION = ['economie', 'reprise', 'confirmation-lieu'] as const;
export type TypeProposition = (typeof TYPES_PROPOSITION)[number];

/** Adaptation en attente d'une réponse de l'étudiant (initiative mixte). */
export interface Proposition {
  type: TypeProposition;
  regle: string | null;
  message: string;
}

export interface ValeurExpliquee {
  libelle: string;
  valeur: ValeurVariable;
  source: Source;
  confiance: number;
}

/** Contenu de l'écran « Pourquoi ? ». */
export interface Explication {
  regle: string;
  phrase: string;
  valeurs: ValeurExpliquee[];
  classement: ScoreActivite[];
}

/** Configuration d'interface appliquée par l'IHM. */
export interface ConfigurationInterface {
  mode: ModeVisuel;
  economie: boolean;
  horsLigne: boolean;
  /** Contexte incertain : écran simple, sans son, en attente de confirmation. */
  affichageSur: boolean;
  son: boolean;
  miseEnPage: 'une-colonne' | 'deux-colonnes';
  activiteRecommandee: string | null;
  alternative: string | null;
  /** Ex. « J-3 », ou null. */
  badgeExamen: string | null;
  seanceCourte: boolean;
  proposition: Proposition | null;
  pourquoi: Explication | null;
}

export const NATURES_JOURNAL = ['regle', 'sortie', 'aucune', 'alerte'] as const;
export type NatureJournal = (typeof NATURES_JOURNAL)[number];

/** Ligne du journal ECA de la console (ex. « 08:42 R1 Mode transport — vitesse > 15 ∧ bruit ≥ 70 »). */
export interface EntreeJournal {
  heure: string;
  /** « R1 », « HYS », « CONF », « ACQ », « — »… */
  code: string;
  nature: NatureJournal;
  titre: string;
  detail: string;
}
