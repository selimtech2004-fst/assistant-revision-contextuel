/** Scénarios de démonstration (public/data/scenarios/*.json). */

import { TypeProposition, ModeVisuel } from './adaptation';
import { Appareil, ContexteBrut, Preferences } from './contexte';

/** Résultat attendu à un instant, vérifié par les tests et par « Tester sur S1 ». */
export interface Attendu {
  declenchees: string[];
  terminees?: string[];
  mode?: ModeVisuel;
  horsLigne?: boolean;
  affichageSur?: boolean;
  proposition?: TypeProposition;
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
  /** Phrase affichée sous le téléphone pendant la démo. */
  legende?: string;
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
