/**
 * « Mes lieux » (/app) : maison, campus et bibliothèque enregistrés depuis la position du navigateur, placés sur la
 * carte ou trouvés par leur adresse, reconnus ensuite quand la position tombe dans leur rayon (150 m par défaut,
 * réglable de 50 à 500 m). Fonctions pures.
 *
 * Confiance d'un lieu reconnu = 1 − précision / 300 m, au plus 0,95, quel que soit le rayon :
 * ± 30 m → 0,90 ; ± 90 m → 0,70 ; ± 120 m → 0,60 (seuil) ; ± 150 m → 0,50 ; ± 300 m et plus → pas de reconnaissance.
 * Deux lieux enregistrés dans le rayon, à des distances trop proches pour trancher (écart < précision) :
 * le plus proche est gardé, confiance × 0,6 (même pénalité qu'un désaccord entre deux sources).
 */

import { LIBELLES_LIEUX, PARAMETRES_CONTEXTE } from '../../modele';

export const LIEUX_PERSONNELS = ['maison', 'campus', 'bibliotheque'] as const;
export type LieuPersonnel = (typeof LIEUX_PERSONNELS)[number];

/** Rayon autour d'un lieu enregistré dans lequel la position le reconnaît (par défaut, réglable par lieu). */
export const RAYON_LIEU_M = 150;
export const RAYON_MIN_M = 50;
export const RAYON_MAX_M = 500;
export const PAS_RAYON_M = 25;

/** Au-delà de cette précision (± 300 m), la position ne reconnaît plus aucun lieu. */
export const PRECISION_LIMITE_M = 2 * RAYON_LIEU_M;

/** Comment le lieu a été enregistré : position du GPS, clic sur la carte ou adresse cherchée. */
export const ORIGINES_LIEU = ['position', 'carte', 'adresse'] as const;
export type OrigineLieu = (typeof ORIGINES_LIEU)[number];

/** Longueur maximale d'une adresse gardée avec le lieu. */
export const ADRESSE_MAX = 200;

/** Un GPS n'est jamais certain : seule la réponse de l'étudiant vaut 1. */
export const CONFIANCE_POSITION_MAX = 0.95;

export interface PositionGps {
  latitude: number;
  longitude: number;
  /** Rayon de précision donné par le navigateur, en mètres. */
  precisionM: number;
  /** Vitesse donnée par le GPS (m/s) ; null ou absente : le navigateur ne la connaît pas (ordinateur). */
  vitesseMs?: number | null;
}

export interface LieuEnregistre extends PositionGps {
  /** « 2026-12-07T08:30 », heure locale de l'enregistrement. */
  le: string;
  /** Rayon de reconnaissance ; absent : 150 m. */
  rayonM?: number;
  /** Absente : position du GPS (lieux d'avant la carte). */
  origine?: OrigineLieu;
  /** Adresse trouvée par la recherche (origine « adresse »). */
  adresse?: string;
}

export type MesLieux = Partial<Record<LieuPersonnel, LieuEnregistre>>;

export interface LieuReconnu {
  lieu: LieuPersonnel;
  distanceM: number;
  precisionM: number;
  confiance: number;
  /** Autre lieu enregistré dans le rayon, trop proche pour trancher. */
  ambigu: LieuPersonnel | null;
}

const RAYON_TERRE_M = 6_371_000;
const radians = (degres: number) => (degres * Math.PI) / 180;
const deuxDecimales = (x: number) => Math.round(x * 100) / 100;

/** Distance à vol d'oiseau (formule de haversine), en mètres. */
export function distanceM(a: PositionGps, b: PositionGps): number {
  const dLat = radians(b.latitude - a.latitude);
  const dLon = radians(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * RAYON_TERRE_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Confiance donnée à la position selon sa précision ; 0 : trop imprécise pour reconnaître un lieu. */
export function confiancePosition(precisionM: number): number {
  return deuxDecimales(Math.max(0, Math.min(CONFIANCE_POSITION_MAX, 1 - precisionM / PRECISION_LIMITE_M)));
}

/** Rayon ramené entre 50 et 500 m, par pas de 25 m. */
export function bornerRayon(rayonM: number): number {
  if (!Number.isFinite(rayonM)) return RAYON_LIEU_M;
  return Math.min(RAYON_MAX_M, Math.max(RAYON_MIN_M, Math.round(rayonM / PAS_RAYON_M) * PAS_RAYON_M));
}

/** Rayon de reconnaissance d'un lieu enregistré. */
export const rayonDe = (lieu: Pick<LieuEnregistre, 'rayonM'>): number => lieu.rayonM ?? RAYON_LIEU_M;

/** Lieux enregistrés, du plus proche au plus loin. */
export function parDistance(position: PositionGps, lieux: MesLieux): { lieu: LieuPersonnel; distanceM: number }[] {
  return LIEUX_PERSONNELS.flatMap((lieu) => {
    const point = lieux[lieu];
    return point ? [{ lieu, distanceM: Math.round(distanceM(position, point)) }] : [];
  }).sort((a, b) => a.distanceM - b.distanceM);
}

/** Le lieu enregistré dans le rayon duquel se trouve la position ; null : hors de vos lieux, ou position trop imprécise. */
export function reconnaitreLieu(position: PositionGps, lieux: MesLieux): LieuReconnu | null {
  const confiance = confiancePosition(position.precisionM);
  const [premier, second] = parDistance(position, lieux).filter((l) => l.distanceM <= rayonDe(lieux[l.lieu]!));
  if (!premier || confiance <= 0) return null;
  const ambigu = second && second.distanceM - premier.distanceM < position.precisionM ? second.lieu : null;
  return {
    lieu: premier.lieu,
    distanceM: premier.distanceM,
    precisionM: Math.round(position.precisionM),
    confiance: ambigu ? deuxDecimales(confiance * PARAMETRES_CONTEXTE.penaliteConflit) : confiance,
    ambigu,
  };
}

/** « 42 m », « 1,2 km » */
export function texteDistance(metres: number): string {
  return metres < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toFixed(1).replace('.', ',')} km`;
}

/** « Faculté des Sciences de Tunis, Rue Bechir Salem Belkheria, El Manar, …, Tunisie » → les deux premières parties. */
export function adresseCourte(adresse: string): string {
  return adresse
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 2)
    .join(', ');
}

/** « Maison », « Bibliothèque » */
export function nomLieu(lieu: LieuPersonnel): string {
  const nom = LIBELLES_LIEUX[lieu];
  return nom.charAt(0).toUpperCase() + nom.slice(1);
}

/** Garde les lieux valides du stockage (coordonnées dans les plages, précision positive) ; un rayon, une origine
 * ou une adresse abîmés sont retirés (rayon par défaut, origine « position »), le lieu reste. */
export function validerLieux(brut: unknown): MesLieux {
  const entree = (typeof brut === 'object' && brut !== null ? brut : {}) as Record<string, unknown>;
  const nombre = (x: unknown, min: number, max: number): x is number =>
    typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;
  const lieux: MesLieux = {};
  for (const lieu of LIEUX_PERSONNELS) {
    const p = entree[lieu] as Record<string, unknown> | null | undefined;
    if (
      p &&
      nombre(p['latitude'], -90, 90) &&
      nombre(p['longitude'], -180, 180) &&
      nombre(p['precisionM'], 0, 100_000) &&
      typeof p['le'] === 'string'
    ) {
      const point: LieuEnregistre = { latitude: p['latitude'], longitude: p['longitude'], precisionM: p['precisionM'], le: p['le'] };
      if (nombre(p['rayonM'], RAYON_MIN_M, RAYON_MAX_M)) point.rayonM = p['rayonM'];
      if (ORIGINES_LIEU.includes(p['origine'] as OrigineLieu)) point.origine = p['origine'] as OrigineLieu;
      if (typeof p['adresse'] === 'string' && p['adresse'].trim()) point.adresse = p['adresse'].trim().slice(0, ADRESSE_MAX);
      lieux[lieu] = point;
    }
  }
  return lieux;
}
