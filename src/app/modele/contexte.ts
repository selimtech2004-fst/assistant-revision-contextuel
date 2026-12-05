/**
 * Modèle de contexte (P, U, E). Chaque valeur brute a une source et une confiance.
 * Les listes « as const » servent à la fois de types et de listes pour l'interface (menus, validation).
 */

export const SOURCES = ['systeme', 'gps', 'wifi', 'micro', 'agenda', 'etudiant'] as const;
export type Source = (typeof SOURCES)[number];

export const TERMINAUX = ['mobile', 'pc'] as const;
export type Terminal = (typeof TERMINAUX)[number];

export const RESEAUX = ['wifi', '4g', 'aucun'] as const;
export type Reseau = (typeof RESEAUX)[number];

export const LIEUX = ['maison', 'rue', 'bus', 'campus', 'salle', 'bibliotheque'] as const;
export type Lieu = (typeof LIEUX)[number];

/** Plages acceptées par l'acquisition : une valeur hors plage est rejetée. */
export const PLAGES = {
  bruitDb: { min: 30, max: 110 },
  vitesseKmh: { min: 0, max: 130 },
  batterie: { min: 0, max: 100 },
  tempsDisponibleMin: { min: 0, max: 1440 },
  examenJours: { min: 0, max: 365 },
} as const;

/** Une valeur renvoyée par un capteur simulé. `valeur: null` = capteur muet (ex. GPS dans un tunnel). */
export interface Mesure<T> {
  valeur: T | null;
  source: Source;
  /** Confiance de 0 à 1. */
  confiance: number;
  /** Une autre source qui contredit celle-ci (ex. GPS « campus », Wi-Fi « maison »). */
  conflit?: { source: Source; valeur: T };
}

/** Plateforme (P), hors terminal qui est fixé par le scénario. */
export interface Plateforme {
  batterie: Mesure<number>;
  enCharge: Mesure<boolean>;
  reseau: Mesure<Reseau>;
}

/** Utilisateur (U). */
export interface Utilisateur {
  tempsDisponibleMin: Mesure<number>;
  examenJours: Mesure<number>;
  /** Heure du prochain cours « HH:MM », ou null s'il n'y en a pas avant demain. */
  prochainCours: Mesure<string>;
}

/** Environnement (E). L'heure est celle de l'horloge simulée de l'échantillon. */
export interface Environnement {
  lieu: Mesure<Lieu>;
  bruitDb: Mesure<number>;
  vitesseKmh: Mesure<number>;
}

export interface Appareil {
  terminal: Terminal;
  largeur: number;
  hauteur: number;
}

export interface Preferences {
  audio: boolean;
  animations: boolean;
}

/** Contexte brut à un instant : ce que renvoient les capteurs simulés. */
export interface ContexteBrut {
  /** Horloge simulée « HH:MM:SS ». */
  heure: string;
  plateforme: Plateforme;
  utilisateur: Utilisateur;
  environnement: Environnement;
}

/** Variables utilisables dans les conditions des règles. `minutesAvantCours` est calculée. */
export const VARIABLES = [
  'vitesseKmh',
  'bruitDb',
  'lieu',
  'heure',
  'batterie',
  'enCharge',
  'reseau',
  'tempsDisponibleMin',
  'examenJours',
  'minutesAvantCours',
] as const;
export type Variable = (typeof VARIABLES)[number];

export type ValeurVariable = number | string | boolean | null;

export interface Conflit {
  variable: Variable;
  lectures: { source: Source; valeur: ValeurVariable }[];
}

/** Contexte interprété : produit par le gestionnaire de contexte, lu par le moteur de règles. */
export interface ContexteInterprete {
  heure: string;
  terminal: Terminal;
  valeurs: Record<Variable, ValeurVariable>;
  confiances: Record<Variable, number>;
  confianceGlobale: number;
  /** confianceGlobale ≥ seuil (0,60) : sinon aucune adaptation, affichage sûr. */
  fiable: boolean;
  /** Libellés lisibles : « En déplacement », « Bruyant », « Examen proche »… */
  etiquettes: string[];
  /** Variables reprises du dernier état fiable parce que le capteur est muet. */
  estimees: Variable[];
  conflits: Conflit[];
}
