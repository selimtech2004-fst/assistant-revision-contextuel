/** Écran PC (maquette BureauBibliotheque) : fonctions pures pour le sujet, le chronomètre et le plan de travail. */

import { QuestionAnnale, SujetAnnales } from '../../modele';

/** Version courte (« partie 1 ») : les premières questions tant que leur durée tient dans `dureeMin`. */
/** Rafraîchissement des chronomètres : l'horloge peut être accélérée (×60 : un quart de minute par pas). */
export const PAS_CHRONO_MS = 250;

export function questionsDuSujet(sujet: SujetAnnales, dureeMin: number | null): QuestionAnnale[] {
  if (dureeMin === null || dureeMin >= sujet.dureeMin) return sujet.questions;
  const retenues: QuestionAnnale[] = [];
  let total = 0;
  for (const q of sujet.questions) {
    if (total + q.dureeMin > dureeMin) break;
    retenues.push(q);
    total += q.dureeMin;
  }
  return retenues.length ? retenues : sujet.questions.slice(0, 1);
}

/** 4360 → « 01:12:40 » */
export function chrono(secondes: number): string {
  const s = Math.max(0, Math.floor(secondes));
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, '0')).join(':');
}

/** 90 → « 1 h 30 », 120 → « 2 h », 45 → « 45 min » */
export function dureeCourte(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** 120 → « 2 heures », 90 → « 1 h 30 », 45 → « 45 minutes » : pour les phrases. */
export function dureeLongue(minutes: number): string {
  if (minutes < 60) return `${minutes} minute${minutes > 1 ? 's' : ''}`;
  if (minutes % 60) return dureeCourte(minutes);
  const h = minutes / 60;
  return `${h} heure${h > 1 ? 's' : ''}`;
}

/** « 14:00:00 » + 95 s → « 14:01 » */
export function ajouterSecondes(heure: string, secondes: number): string {
  const [h, m, s = 0] = heure.split(':').map(Number);
  const total = (((h * 3600 + m * 60 + s + Math.floor(secondes)) % 86400) + 86400) % 86400;
  return `${String(Math.floor(total / 3600)).padStart(2, '0')}:${String(Math.floor((total % 3600) / 60)).padStart(2, '0')}`;
}

/** « Proposez **deux règles ECA** » → texte normal et passages en gras (sans HTML). */
export function enParties(texte: string): { texte: string; gras: boolean }[] {
  return texte
    .split('**')
    .map((t, i) => ({ texte: t, gras: i % 2 === 1 }))
    .filter((p) => p.texte);
}

export interface EtapePlan {
  heure: string;
  libelle: string;
  dureeMin: number;
}

/**
 * Plan du temps disponible : l'activité, une pause de 10 min, puis la correction et les points faibles.
 * 120 min d'annales de 90 min à 14:00 → 14:00 annales (90), 15:30 pause (10), 15:40 correction (20).
 */
export function planDuTemps(debut: string, tempsMin: number, activite: { libelle: string; dureeMin: number }, suite: string): EtapePlan[] {
  const plan: EtapePlan[] = [];
  let ecoule = 0;
  const ajouter = (libelle: string, dureeMin: number) => {
    plan.push({ heure: ajouterSecondes(debut, ecoule * 60), libelle, dureeMin });
    ecoule += dureeMin;
  };
  ajouter(activite.libelle, Math.min(activite.dureeMin, tempsMin));
  const reste = tempsMin - ecoule;
  if (reste >= 20) {
    ajouter('Pause', 10);
    ajouter(suite, reste - 10);
  } else if (reste > 0) {
    ajouter(suite, reste);
  }
  return plan;
}
