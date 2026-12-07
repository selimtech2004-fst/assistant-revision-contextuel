/** Scénarios de démonstration (public/data/scenarios/*.json). */

import { ActionEtudiant, ModeVisuel, TypeProposition } from './adaptation';
import {
  Appareil,
  ContexteBrut,
  Correction,
  Preferences,
  Question,
  ValeurVariable,
  Variable,
  VariableBrute,
} from './contexte';

/** Ce que le gestionnaire de contexte doit produire à cet instant. */
export interface AttenduContexte {
  fiable?: boolean;
  /** « variable:code », ex. « bruitDb:hors-plage ». */
  anomalies?: string[];
  estimees?: Variable[];
  inconnues?: Variable[];
  questions?: Question[];
  audioInterdit?: boolean;
  valeurs?: Partial<Record<Variable, ValeurVariable>>;
  confiances?: Partial<Record<Variable, number>>;
}

/**
 * Résultat attendu à un instant (après les gestes de l'étudiant de cet instant),
 * vérifié par les tests et par « Tester sur S1 ».
 * Toujours vérifiés : declenchees, terminees (absent = aucune), affichageSur (absent = non),
 * proposition (absent = aucune). Les autres champs ne sont vérifiés que s'ils sont écrits.
 */
export interface Attendu {
  declenchees: string[];
  terminees?: string[];
  mode?: ModeVisuel;
  horsLigne?: boolean;
  affichageSur?: boolean;
  proposition?: TypeProposition;
  /** Bandeau (sans interrompre la question en cours) ou écran entier. */
  affichageProposition?: 'bandeau' | 'ecran';
  son?: boolean;
  economie?: boolean;
  seanceCourte?: boolean;
  miseEnPage?: 'une-colonne' | 'deux-colonnes';
  /** « J-3 », ou null pour vérifier qu'il n'y a pas de badge. */
  badgeExamen?: string | null;
  /** Identifiant de l'activité recommandée (null : aucune ne convient). */
  recommandee?: string | null;
  alternative?: string | null;
  /** Ensemble exact des activités exclues. */
  exclues?: string[];
  /** Raison d'exclusion attendue (extrait du texte) par activité, ex. { "audio-ch8": "bruit inconnu" }. */
  raisons?: Record<string, string>;
  /** Score attendu par activité. */
  scores?: Record<string, number>;
  contexte?: AttenduContexte;
}

/**
 * Un relevé de tous les capteurs à une heure simulée.
 * Visible : un état de la frise (avec `t`). Caché : mesure intermédiaire qui ne sert
 * qu'aux durées (« pendant 30 s », « pendant 2 min ») et n'apparaît que dans le journal.
 */
export interface Echantillon extends ContexteBrut {
  /** Texte court pour la frise et le journal (« Bus, tunnel »). */
  libelle: string;
  /** Seconde de lecture de l'état visible ; absent pour une mesure cachée. */
  t?: number;
  cachee?: boolean;
  /** Pourquoi cette mesure cachée existe. */
  note?: string;
  /** Relevé « heure seule » envoyé par le lecteur entre deux états (jamais écrit dans un scénario JSON). */
  horloge?: boolean;
  /** Phrase affichée sous le téléphone pendant la démo. */
  legende?: string;
  /** Réponse de l'étudiant à cet instant, appliquée avant le traitement du relevé. */
  correction?: Correction;
  /**
   * Variables que l'étudiant vient de changer lui-même (menu Lieu ou curseur Bruit du panneau de /app) : c'est
   * « je change », le verrou posé par « Où êtes-vous ? » est levé sur elles avant le traitement.
   */
  deverrouiller?: VariableBrute[];
  /** Gestes de l'étudiant à cet instant, appliqués après la décision (ex. appui sur « J'ai peu de temps »). */
  actions?: ActionEtudiant[];
  attendu?: Attendu;
}

export interface Scenario {
  id: string;
  nom: string;
  description: string;
  appareil: Appareil;
  preferences: Preferences;
  /** Secondes de lecture entre deux états visibles. */
  intervalleS: number;
  /** Triés par heure. */
  echantillons: Echantillon[];
}

/** Entrée de public/data/scenarios/index.json. */
export interface ReferenceScenario {
  id: string;
  nom: string;
  fichier: string;
}
