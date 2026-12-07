/**
 * Données de l'étudiant gardées dans le dépôt (donnees/) : profil, flashcards (celles du cours et les siennes),
 * réponses aux cartes, résultats de QCM et d'annales, historique des séances, lieux, règles et réglages.
 * Chaque enregistrement a un identifiant texte `id` ; les dates sont en heure locale, « 2026-12-06T08:42:10 ».
 */

import { RegleEca } from './regles';
import { Profil, Terminal } from './contexte';
import { Flashcard, TypeActivite } from './contenus';
import { ModeVisuel } from './adaptation';

export interface Enregistrement {
  id: string;
}

export interface ProfilEnregistre extends Profil, Enregistrement {}

/** `cours` : flashcards.json (lecture seule pour l'étudiant) ; `etudiant` : carte créée dans « Mes flashcards ». */
export const ORIGINES_CARTE = ['cours', 'etudiant'] as const;
export type OrigineCarte = (typeof ORIGINES_CARTE)[number];

export interface CarteEnregistree extends Flashcard {
  origine: OrigineCarte;
  /** Création ou dernière modification par l'étudiant ; null pour une carte du cours. */
  modifieeLe: string | null;
}

/** Dernière réponse à une carte (`id` = identifiant de la carte). */
export interface EtatCarte extends Enregistrement {
  /** « Je sais » (true) ou « À revoir » (false). */
  su: boolean;
  le: string;
  /** Nombre de fois où la carte a été vue. */
  vues: number;
}

export interface ReponseQcmEnregistree {
  /** Identifiant de la question (qcm.json). */
  question: string;
  chapitre: number;
  juste: boolean;
}

export interface ResultatQcm extends Enregistrement {
  /** Matière du QCM ; absente : Informatique pervasive (résultats d'avant les matières). */
  matiere?: string;
  le: string;
  titre: string;
  /** QCM rapide (version courte). */
  courte: boolean;
  reponses: ReponseQcmEnregistree[];
}

export interface ResultatAnnales extends Enregistrement {
  /** Matière du sujet ; absente : Informatique pervasive. */
  matiere?: string;
  le: string;
  titre: string;
  /** Partie 1 seulement (version courte). */
  courte: boolean;
  questions: number;
  repondues: number;
  /** Temps passé sur l'épreuve, en secondes. */
  dureeS: number;
  /** Sujet (« ip-2025 ») et partie (null : sujet complet) ; absents : épreuve d'avant les sujets corrigés. */
  sujet?: string;
  partie?: number | null;
  /** Points obtenus (correction automatique et auto-évaluation) sur le total de l'épreuve, et note sur 20. */
  points?: number;
  total?: number;
  note20?: number;
}

/** Une séance de révision terminée (flashcards, QCM, annales, lecture ou écoute d'un résumé) et son contexte. */
export interface SessionRevision extends Enregistrement {
  /** Matière révisée ; absente : Informatique pervasive. */
  matiere?: string;
  debut: string;
  fin: string;
  activite: TypeActivite;
  titre: string;
  /** « 7/10 cartes retenues », « 8/10 bonnes réponses », « 2 pages lues »… */
  resultat: string;
  /** Mode de l'écran à la fin de la séance. */
  mode: ModeVisuel;
  lieu: string | null;
  terminal: Terminal | null;
}

/** Lieu de « Mes lieux » (`id` : maison, campus, bibliotheque). */
export interface LieuEnregistreDepot extends Enregistrement {
  latitude: number;
  longitude: number;
  precisionM: number;
  le: string;
  /** Rayon de reconnaissance (50 à 500 m) ; absent : 150 m. */
  rayonM?: number;
  /** « position » (GPS), « carte » (clic) ou « adresse » (recherche) ; absente : position. */
  origine?: 'position' | 'carte' | 'adresse';
  adresse?: string;
}

/** Règle ECA telle que l'éditeur la garde (`id` : R1, R2…, R8 ajoutée). */
export type RegleEnregistree = RegleEca & Enregistrement;

/** Réglage nommé : brouillon des annales, en-tête de rules.json, présentation vue… */
export interface Parametre extends Enregistrement {
  valeur: unknown;
}
