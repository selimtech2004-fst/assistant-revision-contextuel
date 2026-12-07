/** Règles ECA (public/data/rules.json), modifiables sans toucher au code. */

import { StyleApprentissage, Terminal, Variable } from './contexte';
import { TypeActivite } from './contenus';

export const EVENEMENTS = [
  'vitesse-mise-a-jour',
  'bruit-mis-a-jour',
  'lieu-mis-a-jour',
  'batterie-mise-a-jour',
  'reseau-modifie',
  'heure-mise-a-jour',
  'ouverture-accueil',
  'appui-peu-de-temps',
] as const;
export type Evenement = (typeof EVENEMENTS)[number];

/** `entre` : plage horaire « 22:00-06:00 » (heure seulement), qui peut passer minuit. */
export const OPERATEURS = ['<', '<=', '>', '>=', '=', '!=', 'entre'] as const;
export type Operateur = (typeof OPERATEURS)[number];

/** Actions connues de la couche d'adaptation. */
export const ACTIONS = [
  'mode-transport',
  'couper-son',
  'proposer-economie',
  'contenus-hors-ligne',
  'seance-courte',
  'annales-en-tete',
  'sauvegarder-proposer-reprise',
  'mode-soir',
  'affichage-complet',
] as const;
export type Action = (typeof ACTIONS)[number];

/**
 * Actions qui mettent des activités en tête du classement. Les annuler (« Ne plus mettre les annales en tête ») fait
 * passer ces activités après les autres, sauf si une autre règle appliquée les soutient : un simple bonus (terminal,
 * préférence) ne les ramène pas en tête.
 */
export const ACTIONS_EN_TETE: readonly Action[] = ['annales-en-tete'];

/** Les 5 types d'adaptation du cours. */
export const TYPES_ADAPTATION = ['presentation', 'contenu', 'navigation', 'interaction', 'fonctionnalite'] as const;
export type TypeAdaptation = (typeof TYPES_ADAPTATION)[number];

export const INITIATIVES = ['systeme', 'mixte', 'utilisateur'] as const;
export type Initiative = (typeof INITIATIVES)[number];

export interface Condition {
  variable: Variable;
  operateur: Operateur;
  /** Nombre, booléen, chaîne (lieu, réseau), heure « HH:MM » ou plage « HH:MM-HH:MM » (opérateur `entre`). */
  valeur: number | string | boolean;
}

export interface Poids {
  type: TypeActivite;
  points: number;
}

export interface RegleEca {
  id: string;
  nom: string;
  active: boolean;
  evenement: Evenement;
  /** Toutes les conditions doivent être vraies (ET). */
  conditions: Condition[];
  /** Les conditions doivent tenir ce nombre de secondes (horloge simulée). */
  pendantS?: number;
  /** Hystérésis : condition de sortie distincte de la condition d'entrée. */
  sortie?: { conditions: Condition[]; pendantS: number };
  /**
   * Confirmation de l'étudiant : si sa réponse (« Où êtes-vous ? ») rend ces conditions vraies, la règle à durée
   * entre tout de suite, sans attendre `pendantS` (initiative de l'utilisateur). Ex. R1 : lieu = bus.
   */
  confirmation?: Condition[];
  action: Action;
  typesAdaptation: TypeAdaptation[];
  initiative: Initiative;
  poids: Poids[];
  /** Types d'activités exclus tant que la règle est active. */
  exclut?: TypeActivite[];
  /** Phrase affichée dans « Pourquoi ? ». */
  explication: string;
}

export interface Seuils {
  bruitBruyantDb: number;
  bruitCalmeDb: number;
  vitesseDeplacementKmh: number;
  vitesseArretKmh: number;
  tempsCourtMin: number;
  examenProcheJours: number;
  batterieFaible: number;
  coursImminentMin: number;
}

export interface Exclusions {
  dureeSuperieureAuTemps: boolean;
  audioSiBruitDbAuMoins: number;
  enLigneSiHorsLigne: boolean;
}

export interface BonusTerminal {
  terminal: Terminal;
  type: TypeActivite;
  points: number;
}

/** Bonus donné par la préférence de « Mon profil » (ex. visuel : +10 aux flashcards). */
export interface BonusPreference {
  style: StyleApprentissage;
  type: TypeActivite;
  points: number;
}

export interface FichierRegles {
  version: number;
  seuilConfiance: number;
  /** Seuils d'interprétation (brut → « bruyant », « en déplacement »…). */
  seuils: Seuils;
  exclusions: Exclusions;
  bonusTerminal: BonusTerminal[];
  /** Absent d'un ancien rules.json : pas de bonus de préférence. */
  bonusPreference?: BonusPreference[];
  regles: RegleEca[];
}
