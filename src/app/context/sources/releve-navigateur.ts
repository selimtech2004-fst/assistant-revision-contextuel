/**
 * Relevé de la source « navigateur » (/app), en fonctions pures : mêmes lectures, même relevé.
 *
 * | Variable | D'où elle vient |
 * |---|---|
 * | terminal, heure, réseau, batterie | le vrai navigateur |
 * | lieu | « Mes lieux » si la position est dans un rayon enregistré (confiance selon la précision du GPS), sinon le panneau |
 * | lieu, bruit, vitesse | le panneau « Contexte » (capteurs simulés, confiance 0,9) |
 * | prochain cours, temps disponible, examen | « Mon profil » |
 */

import {
  Appareil,
  Echantillon,
  LIEUX,
  Lieu,
  PLAGES,
  Profil,
  Reseau,
  Terminal,
} from '../../modele';
import { enSecondes } from '../horloge';
import { LieuReconnu } from './mes-lieux';
import { Batterie, EcranNavigateur } from './navigateur';

/** Lieu, bruit et vitesse : ce qu'un navigateur ne mesure pas, réglé dans le panneau « Contexte ». */
export interface CapteursSimules {
  lieu: Lieu;
  bruitDb: number;
  vitesseKmh: number;
}

export const CAPTEURS_PAR_DEFAUT: CapteursSimules = { lieu: 'maison', bruitDb: 45, vitesseKmh: 0 };

/** Confiance donnée aux capteurs simulés du panneau (comme un GPS ou un micro en bon état). */
export const CONFIANCE_SIMULEE = 0.9;

/** Sous cette largeur, ou avec un pointeur tactile, le terminal est un téléphone. */
export const LARGEUR_MOBILE = 768;

export interface LectureNavigateur {
  maintenant: Date;
  reseau: { valeur: Reseau; confiance: number };
  batterie: Batterie | null;
}

export function appareilDe(ecran: EcranNavigateur): Appareil {
  const terminal: Terminal = ecran.tactile || ecran.largeur < LARGEUR_MOBILE ? 'mobile' : 'pc';
  return { terminal, largeur: ecran.largeur, hauteur: ecran.hauteur };
}

/**
 * Hors ligne si le navigateur le dit, ou si « Réessayer » n'a pas joint le serveur.
 * wifi ou ethernet → Wi-Fi ; cellular → 4G ; type inconnu (ordinateur, Firefox, Safari) → Wi-Fi supposé, confiance 0,8.
 */
export function reseauDe(
  enLigne: boolean,
  type: string | null,
  serveurJoignable: boolean | null,
): { valeur: Reseau; confiance: number } {
  if (!enLigne || serveurJoignable === false || type === 'none') return { valeur: 'aucun', confiance: 1 };
  if (type === 'cellular') return { valeur: '4g', confiance: 1 };
  if (type === 'wifi' || type === 'ethernet') return { valeur: 'wifi', confiance: 1 };
  return { valeur: 'wifi', confiance: 0.8 };
}

/** « HH:MM:SS » à l'heure locale. */
export function heureLocale(d: Date): string {
  const deux = (n: number) => String(n).padStart(2, '0');
  return `${deux(d.getHours())}:${deux(d.getMinutes())}:${deux(d.getSeconds())}`;
}

/** Jours entiers entre aujourd'hui et la date (« AAAA-MM-JJ ») ; null si elle est passée ou à plus d'un an. */
export function joursJusqua(date: string, maintenant: Date): number | null {
  const [a, m, j] = date.split('-').map(Number);
  const cible = new Date(a, m - 1, j).getTime();
  const aujourdhui = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate()).getTime();
  // Arrondi : un passage à l'heure d'été ne fait pas perdre un jour.
  const jours = Math.round((cible - aujourdhui) / 86_400_000);
  return jours >= 0 && jours <= PLAGES.examenJours.max ? jours : null;
}

export function validerCapteurs(brut: unknown): CapteursSimules {
  const c = (typeof brut === 'object' && brut !== null ? brut : {}) as Record<string, unknown>;
  const dans = (x: unknown, min: number, max: number) => typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;
  return {
    lieu: LIEUX.includes(c['lieu'] as Lieu) ? (c['lieu'] as Lieu) : CAPTEURS_PAR_DEFAUT.lieu,
    bruitDb: dans(c['bruitDb'], PLAGES.bruitDb.min, PLAGES.bruitDb.max) ? (c['bruitDb'] as number) : CAPTEURS_PAR_DEFAUT.bruitDb,
    vitesseKmh: dans(c['vitesseKmh'], PLAGES.vitesseKmh.min, PLAGES.vitesseKmh.max)
      ? (c['vitesseKmh'] as number)
      : CAPTEURS_PAR_DEFAUT.vitesseKmh,
  };
}

/**
 * Un relevé complet. Le prochain cours n'est gardé que s'il est encore à venir aujourd'hui ;
 * le temps disponible court jusqu'à lui, ou jusqu'à minuit s'il n'y en a plus.
 */
export function releveNavigateur(
  l: LectureNavigateur,
  capteurs: CapteursSimules,
  profil: Profil,
  lieuReconnu: LieuReconnu | null = null,
): Echantillon {
  const heure = heureLocale(l.maintenant);
  const s = enSecondes(heure);
  const cours = profil.prochainCours && enSecondes(profil.prochainCours) > s ? profil.prochainCours : null;
  const fin = cours ? enSecondes(cours) : 24 * 3600;
  const temps = Math.min(PLAGES.tempsDisponibleMin.max, Math.floor((fin - s) / 60));
  const examen = profil.dateExamen ? joursJusqua(profil.dateExamen, l.maintenant) : null;
  const b = l.batterie;
  return {
    heure,
    libelle: 'Navigateur',
    plateforme: {
      batterie: { valeur: b?.niveau ?? null, source: 'systeme', confiance: b ? 1 : 0 },
      enCharge: { valeur: b?.enCharge ?? null, source: 'systeme', confiance: b ? 1 : 0 },
      reseau: { valeur: l.reseau.valeur, source: 'systeme', confiance: l.reseau.confiance },
    },
    utilisateur: {
      tempsDisponibleMin: { valeur: temps, source: 'agenda', confiance: 1 },
      examenJours: { valeur: examen, source: 'agenda', confiance: 1 },
      prochainCours: { valeur: cours, source: 'agenda', confiance: 1 },
    },
    environnement: {
      lieu: lieuReconnu
        ? { valeur: lieuReconnu.lieu, source: 'gps', confiance: lieuReconnu.confiance }
        : { valeur: capteurs.lieu, source: 'gps', confiance: CONFIANCE_SIMULEE },
      bruitDb: { valeur: capteurs.bruitDb, source: 'micro', confiance: CONFIANCE_SIMULEE },
      vitesseKmh: { valeur: capteurs.vitesseKmh, source: 'gps', confiance: CONFIANCE_SIMULEE },
    },
  };
}
