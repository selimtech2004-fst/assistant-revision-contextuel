/** Sorties du moteur de règles et de la couche d'adaptation. */

import {
  ContexteInterprete,
  Correction,
  Question,
  Source,
  StatutValeur,
  Terminal,
  ValeurVariable,
  Variable,
} from './contexte';
import { TypeActivite } from './contenus';
import { Evenement, Initiative, TypeAdaptation } from './regles';

export interface DetailScore {
  /** « R1 », « R5 »…, le terminal (« mobile », « pc ») ou la préférence du profil (« visuel », « texte »). */
  origine: string;
  /** « Mode transport », « Examen proche », « mobile », « préférence visuel »… */
  libelle: string;
  nature: 'regle' | 'terminal' | 'preference';
  points: number;
}

export interface ScoreActivite {
  activiteId: string;
  titre: string;
  type: TypeActivite;
  /** Version proposée : courte en mode transport ou quand la version complète ne tient pas dans le temps libre. */
  version: 'complete' | 'courte';
  /** Durée de la version proposée. */
  dureeMin: number;
  score: number;
  details: DetailScore[];
  /** Au moins un point vient d'une règle (et pas seulement du bonus de terminal). */
  soutenue: boolean;
  /** Règle « en tête » annulée par l'étudiant (« R5 ») : l'activité passe après les autres (sauf si une autre règle la soutient). */
  ecarteePar?: string;
  exclue: boolean;
  /** Ex. « 20 min > 18 min », « bruit trop fort (82 dB) », « hors ligne ». */
  raisonsExclusion: string[];
}

export const VERDICTS = [
  'declenchee',
  'active',
  'terminee',
  'annulee',
  'en-attente',
  'sans-evenement',
  'gelee',
  'inactive',
  'desactivee',
] as const;
/**
 * declenchee : vient de s'activer ; active : déjà active, le reste ; terminee : vient de s'arrêter ;
 * annulee : active, mais l'étudiant a annulé son effet ; en-attente : conditions vraies, durée pas encore atteinte ;
 * sans-evenement : conditions vraies, mais son événement n'a pas eu lieu (ex. pas d'appui sur « J'ai peu de temps ») ;
 * gelee : contexte incertain, aucune nouvelle adaptation ; inactive : une condition est fausse ;
 * desactivee : décochée dans rules.json.
 */
export type Verdict = (typeof VERDICTS)[number];

export interface ConditionEvaluee {
  /** « vitesse > 15 km/h » */
  texte: string;
  variable: Variable;
  valeur: ValeurVariable;
  vraie: boolean;
}

/** Ce que le moteur a vérifié pour une règle à cet instant (journal ECA, écran « Pourquoi ? »). */
export interface TraceRegle {
  regle: string;
  nom: string;
  evenement: Evenement;
  evenementSurvenu: boolean;
  conditions: ConditionEvaluee[];
  verdict: Verdict;
  /** Phrase courte : « conditions vraies depuis 30 s », « contexte incertain : état gelé »… */
  motif: string;
  /** Heure de déclenchement si la règle est active. */
  depuis: string | null;
}

/** Résultat du moteur pour un contexte interprété. */
export interface Decision {
  heure: string;
  /** Événements survenus à cet instant (capteurs, ouverture de l'accueil, appui de l'étudiant). */
  evenements: Evenement[];
  /** Règles déclenchées à cet instant (front montant). */
  declenchees: string[];
  /** Règles dont l'effet prend fin à cet instant. */
  terminees: string[];
  /** Règles dont l'effet est en cours (hors annulées). */
  actives: string[];
  /** Règles actives dont l'étudiant a annulé l'effet. */
  annulees: string[];
  /** Une trace par règle de rules.json. */
  traces: TraceRegle[];
  /** Activités triées : la 1re est recommandée, la 2e est l'alternative, les exclues à la fin. */
  classement: ScoreActivite[];
  recommandee: string | null;
  alternative: string | null;
  /** Confiance sous le seuil : aucune adaptation appliquée, affichage sûr. */
  bloquee: boolean;
}

export const MODES_VISUELS = ['standard', 'transport', 'soir'] as const;
export type ModeVisuel = (typeof MODES_VISUELS)[number];

export const TYPES_PROPOSITION = ['economie', 'reprise', 'confirmation-lieu', 'confirmation-ambiance'] as const;
/**
 * economie : R2, initiative mixte (la frise attend la réponse) ; reprise : R6, cours imminent ;
 * confirmation-lieu : « Où êtes-vous ? » (contexte incertain) ; confirmation-ambiance : « Lieu bruyant ? » (micro refusé).
 */
export type TypeProposition = (typeof TYPES_PROPOSITION)[number];

/** Question ou proposition affichée à l'étudiant, en attente de sa réponse. */
export interface Proposition {
  type: TypeProposition;
  regle: string | null;
  titre: string;
  message: string;
  /** Questions posées par une confirmation (lieu, ambiance). */
  questions: Question[];
  /**
   * bandeau : s'affiche en bas de l'écran quand la question en cours est terminée, sans l'interrompre
   * (économie, « Lieu bruyant ? ») ; ecran : remplace l'écran (« Où êtes-vous ? », fin de session).
   */
  affichage: 'bandeau' | 'ecran';
  /** Libellés des deux boutons. */
  accepter: string;
  refuser: string;
  /** La lecture automatique de la frise attend la réponse (initiative mixte). */
  bloquante: boolean;
}

export interface ValeurExpliquee {
  variable: Variable;
  /** « Vitesse » */
  libelle: string;
  /** « 25 km/h » */
  texte: string;
  valeur: ValeurVariable;
  source: Source;
  confiance: number;
  statut: StatutValeur;
}

/** Contenu de l'écran « Pourquoi ? ». */
export interface Explication {
  /** null : contexte incertain ou classement par défaut. */
  regle: string | null;
  titre: string;
  /** Heure de déclenchement de la règle. */
  depuis: string | null;
  initiative: Initiative | null;
  typesAdaptation: TypeAdaptation[];
  phrase: string;
  /** Conditions de la règle, à relier par « ET ». */
  si: string[];
  /** « 30 s » pour une règle à durée. */
  pendant: string | null;
  alors: string | null;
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
  terminal: Terminal;
  activiteRecommandee: string | null;
  alternative: string | null;
  /** Ex. « J-3 », ou null. */
  badgeExamen: string | null;
  seanceCourte: boolean;
  /** Question ou proposition à afficher (une seule à la fois). */
  proposition: Proposition | null;
  /** Règles dont l'effet peut être annulé par le bouton Annuler. */
  annulables: string[];
  pourquoi: Explication;
}

/** Ce que l'étudiant peut faire depuis l'écran (aussi utilisable dans un scénario JSON). */
export type ActionEtudiant =
  /** Ex. appui sur « J'ai peu de temps », retour à l'accueil. */
  | { type: 'signaler'; evenement: Evenement }
  /** Bouton Annuler d'une adaptation forte. */
  | { type: 'annuler'; regle: string }
  /** Réponse à une proposition : Activer / Plus tard, Confirmer / Ignorer… */
  | { type: 'repondre'; proposition: TypeProposition; accepte: boolean };

/** Geste reçu par l'application : une action, ou une correction du contexte (« Où êtes-vous ? », « Lieu bruyant ? »). */
export type GesteEtudiant =
  | ActionEtudiant
  | { type: 'corriger'; correction: Correction }
  /** « Déverrouiller » : le lieu et l'ambiance fixés par l'étudiant suivent de nouveau leurs capteurs. */
  | { type: 'deverrouiller' };

/** Un pas complet de la chaîne : contexte, décision du moteur, configuration d'écran. */
export interface EtapeAssistant {
  contexte: ContexteInterprete;
  decision: Decision;
  configuration: ConfigurationInterface;
  /** Message à afficher dans la console si la lecture doit s'arrêter (ex. proposition R2). */
  pause: string | null;
  /** La réponse attendue est arrivée (ou l'attente a expiré) : la lecture peut reprendre. */
  reprendre: boolean;
}

/** regle : déclenchement ; sortie : fin d'une règle ; aucune : rien ne change ; alerte : capteur ou confiance ; etudiant : geste de l'étudiant. */
export const NATURES_JOURNAL = ['regle', 'sortie', 'aucune', 'alerte', 'etudiant'] as const;
export type NatureJournal = (typeof NATURES_JOURNAL)[number];

/** Ligne du journal ECA de la console (ex. « 08:42 R1 Mode transport — vitesse > 15 ∧ bruit ≥ 70 »). */
export interface EntreeJournal {
  heure: string;
  /** « R1 », « R1↓ », « HYS », « DUR », « CONF », « ACQ », « ETU », « — » */
  code: string;
  nature: NatureJournal;
  titre: string;
  detail: string;
}
