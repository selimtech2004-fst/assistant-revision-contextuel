/**
 * « Me le rappeler plus tard » : quand sonner (après le cours, avant le prochain cours, à une heure choisie), ce qu'il
 * faut reprendre, et la plage de repos (22:00–06:00 : pas de rappel la nuit, il passe à 08:00). Fonctions pures, sur
 * l'horloge de l'application (simulée et accélérée dans /demo et dans le panneau Contexte).
 */

import { Lieu } from '../../modele';
import { dateLocale, ecartJours } from '../../context/sources/releve-navigateur';
import { horodatage } from '../../donnees/depot-stockage';
import { estNuit } from '../prevu-matin/prevu-matin';

export const CHOIX_RAPPEL = ['apres-cours', 'avant-cours', 'heure', 'demain-matin'] as const;
export type ChoixRappel = (typeof CHOIX_RAPPEL)[number];

/** Un cours dure 1 h 30 : « après le cours » sonne 90 min après son début. */
export const DUREE_COURS_MIN = 90;
/** « Avant mon prochain cours » : 15 min avant. */
export const AVANCE_AVANT_COURS_MIN = 15;
/** Un rappel qui tomberait dans la plage de repos (22:00–06:00) sonne à 08:00. */
export const HEURE_APRES_REPOS = '08:00';
/** Lieux où l'on ne fait pas de bruit : notification silencieuse, pas de son. */
export const LIEUX_SILENCIEUX: readonly Lieu[] = ['salle', 'bibliotheque'];
/** Réglage de la base locale (collection « parametres ») qui garde les rappels. */
export const PARAMETRE_RAPPELS = 'rappels';

/** Ce que « Reprendre » rouvre, à la position exacte. */
export interface Reprise {
  /** Séance de cartes (à sa carte), une activité du catalogue, ou l'accueil. */
  vue: 'flashcards' | 'activite' | 'accueil';
  activite: string | null;
  /** « Flashcards » */
  titre: string;
  /** « reprise à la carte 4 · 2 à revoir » */
  position: string;
  /** Séance de cartes figée au moment du rappel : cartes, carte courante, réponses déjà données. */
  seance?: { cartes: string[]; index: number; reponses: boolean[] };
}

export interface Rappel {
  id: string;
  /** Quand sonner (« AAAA-MM-JJTHH:MM:SS », horloge de l'application). */
  le: string;
  choix: ChoixRappel;
  /** Déplacé hors de la plage de repos. */
  reporte: boolean;
  reprise: Reprise;
  /** Programmé à (horloge de l'application). */
  cree: string;
  /** prevu : en attente ; sonne : l'heure est passée, la reprise attend l'étudiant. */
  etat: 'prevu' | 'sonne';
}

/** Une option de la fenêtre « Me le rappeler ». */
export interface OptionRappel {
  choix: ChoixRappel;
  libelle: string;
  /** « vers 10:30 », « demain 08:45 », « aucun cours prévu » */
  detail: string;
  disponible: boolean;
}

export interface HeureRappel {
  date: Date;
  /** L'heure demandée tombait dans la plage de repos : elle passe à 08:00. */
  reporte: boolean;
}

function minutes(heure: string): number {
  const [h, m] = heure.split(':').map(Number);
  return h * 60 + m;
}

/** Ce jour-là (décalé de `jours`) à « HH:MM ». */
function a(maintenant: Date, heure: string, jours = 0): Date {
  const [h, m] = heure.split(':').map(Number);
  return new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate() + jours, h, m, 0, 0);
}

function ajouterMinutes(d: Date, n: number): Date {
  return new Date(d.getTime() + n * 60_000);
}

function hhmm(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Hors de la plage de repos : une heure de nuit passe au 08:00 suivant (le lendemain avant minuit, le jour même après). */
export function horsRepos(date: Date): HeureRappel {
  const heure = hhmm(date);
  if (!estNuit(heure)) return { date, reporte: false };
  return { date: a(date, HEURE_APRES_REPOS, minutes(heure) >= 12 * 60 ? 1 : 0), reporte: true };
}

/**
 * Quand sonner : après le cours (début + 1 h 30 ; un cours déjà fini : celui du lendemain), avant le prochain cours
 * (15 min avant ; trop proche ou commencé : le lendemain), à l'heure choisie (passée : le lendemain), demain 08:00.
 * null : pas de cours connu, ou heure manquante.
 */
export function heureDuRappel(
  choix: ChoixRappel,
  maintenant: Date,
  cours: string | null,
  heureChoisie: string | null = null,
): HeureRappel | null {
  const maintenantMin = minutes(hhmm(maintenant));
  let date: Date;
  switch (choix) {
    case 'apres-cours': {
      if (!cours) return null;
      const fin = minutes(cours) + DUREE_COURS_MIN;
      date = ajouterMinutes(a(maintenant, cours, fin <= maintenantMin ? 1 : 0), DUREE_COURS_MIN);
      break;
    }
    case 'avant-cours': {
      if (!cours) return null;
      const rappel = minutes(cours) - AVANCE_AVANT_COURS_MIN;
      date = ajouterMinutes(a(maintenant, cours, rappel <= maintenantMin ? 1 : 0), -AVANCE_AVANT_COURS_MIN);
      break;
    }
    case 'heure': {
      if (!heureChoisie || !/^\d{2}:\d{2}$/.test(heureChoisie)) return null;
      date = a(maintenant, heureChoisie, minutes(heureChoisie) <= maintenantMin ? 1 : 0);
      break;
    }
    case 'demain-matin':
      // Demain 08:00 ; après minuit, « demain » est ce matin.
      return { date: a(maintenant, HEURE_APRES_REPOS, maintenantMin < 6 * 60 ? 0 : 1), reporte: false };
  }
  return horsRepos(date);
}

/** « aujourd'hui à 10:30 », « demain à 08:00 », « le 09/12 à 08:00 » */
export function texteQuand(date: Date, maintenant: Date): string {
  const jours = ecartJours(dateLocale(date), maintenant);
  const heure = hhmm(date);
  if (jours === 0) return `aujourd’hui à ${heure}`;
  if (jours === 1) return `demain à ${heure}`;
  return `le ${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')} à ${heure}`;
}

/** La demande arrive pendant la plage de repos (22:00–06:00) : « Demain 08:00 » est proposé en premier. */
export function enRepos(maintenant: Date): boolean {
  return estNuit(hhmm(maintenant));
}

/** Les options de la fenêtre, avec l'heure qu'elles donneraient. */
export function optionsDeRappel(maintenant: Date, cours: string | null): OptionRappel[] {
  const detail = (choix: ChoixRappel) => {
    const h = heureDuRappel(choix, maintenant, cours);
    if (!h) return cours ? '' : 'aucun cours prévu';
    const quand = texteQuand(h.date, maintenant);
    return h.reporte ? `${quand} (plage de repos)` : quand;
  };
  const options: OptionRappel[] = [
    { choix: 'apres-cours', libelle: 'Après le cours', detail: detail('apres-cours'), disponible: !!cours },
    { choix: 'avant-cours', libelle: 'Avant mon prochain cours', detail: detail('avant-cours'), disponible: !!cours },
    { choix: 'heure', libelle: 'À une heure choisie', detail: 'l’heure de votre choix', disponible: true },
  ];
  if (enRepos(maintenant)) {
    const demain = heureDuRappel('demain-matin', maintenant, cours)!;
    options.unshift({ choix: 'demain-matin', libelle: `Demain ${HEURE_APRES_REPOS}`, detail: texteQuand(demain.date, maintenant), disponible: true });
  }
  return options;
}

/** « reprise à la carte 4 · 2 à revoir » */
export function positionFlashcards(index: number, total: number, aRevoir: number): string {
  const carte = index >= total ? 'séance terminée' : `reprise à la carte ${index + 1}`;
  return aRevoir ? `${carte} · ${aRevoir} à revoir` : carte;
}

/** Salle de cours, bibliothèque : notification silencieuse et pas de son. */
export function lieuSilencieux(lieu: unknown): boolean {
  return LIEUX_SILENCIEUX.includes(lieu as Lieu);
}

/** Rappel à programmer (identifiant tiré de l'heure de création). */
export function nouveauRappel(choix: ChoixRappel, heure: HeureRappel, reprise: Reprise, maintenant: Date): Rappel {
  const cree = horodatage(maintenant);
  return {
    id: `rappel-${cree.replace(/\D/g, '')}-${Math.random().toString(36).slice(2, 6)}`,
    le: horodatage(heure.date),
    choix,
    reporte: heure.reporte,
    reprise,
    cree,
    etat: 'prevu',
  };
}

/** L'heure du rappel est passée. */
export function aSonner(r: Rappel, maintenant: Date): boolean {
  return r.etat === 'prevu' && r.le <= horodatage(maintenant);
}

/** Date d'un horodatage « AAAA-MM-JJTHH:MM:SS » (heure locale). */
export function dateDe(le: string): Date {
  const [j, h] = le.split('T');
  const [a, m, d] = j.split('-').map(Number);
  const [hh, mm, ss] = h.split(':').map(Number);
  return new Date(a, m - 1, d, hh, mm, ss || 0);
}

/** Liste relue de la base : les éléments mal formés sont écartés. */
export function validerRappels(brut: unknown): Rappel[] {
  if (!Array.isArray(brut)) return [];
  return brut.filter((r): r is Rappel => {
    if (typeof r !== 'object' || r === null) return false;
    const x = r as Record<string, unknown>;
    const reprise = x['reprise'] as Record<string, unknown> | undefined;
    return (
      typeof x['id'] === 'string' &&
      typeof x['le'] === 'string' &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(x['le']) &&
      CHOIX_RAPPEL.includes(x['choix'] as ChoixRappel) &&
      (x['etat'] === 'prevu' || x['etat'] === 'sonne') &&
      typeof reprise === 'object' &&
      reprise !== null &&
      typeof reprise['titre'] === 'string' &&
      typeof reprise['position'] === 'string'
    );
  });
}
