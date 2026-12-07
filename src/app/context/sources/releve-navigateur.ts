/**
 * Simulateur de capteurs de /app, en fonctions pures : mêmes réglages et mêmes lectures, même relevé.
 *
 * Chaque capteur est « réel » (lu dans le navigateur, ou dans « Mon profil » pour l'agenda) ou « simulé »
 * (réglé dans le panneau « Contexte »), et peut recevoir une panne simulée : permission refusée, capteur muet,
 * valeur hors plage, contradiction entre deux sources. L'acquisition et le gestionnaire de contexte les traitent
 * comme les pannes des scénarios (S4) : rien n'est contourné.
 *
 * | Capteur | Réel | Simulé |
 * |---|---|---|
 * | terminal | largeur et pointeur de l'écran | téléphone, tablette, PC |
 * | batterie | API Battery (Chrome, Edge), sinon inconnue | niveau et charge |
 * | réseau | navigator.onLine, type de connexion | Wi-Fi, 4G, aucun |
 * | heure | horloge du système | heure réglée, accélérée ×10 ou ×60 (horloge de SourceNavigateur) |
 * | lieu | « Mes lieux » (position) ; hors de vos lieux, le lieu manuel | lieu choisi |
 * | bruit | micro du navigateur, non étalonné (confiance 0,7) | dB |
 * | vitesse | vitesse donnée par le GPS (confiance 0,8) | km/h |
 * | temps disponible | jusqu'au prochain cours, sinon minuit | minutes |
 * | prochain cours, examen | « Mon profil » | heure, date |
 */

import {
  Appareil,
  Echantillon,
  LIEUX,
  Lieu,
  Mesure,
  PLAGES,
  RESEAUX,
  Reseau,
  Source,
  TERMINAUX,
  Terminal,
  ValeurVariable,
  VariableBrute,
} from '../../modele';
import { enSecondes, estHeure } from '../horloge';
import { LieuReconnu } from './mes-lieux';
import { Batterie, EcranNavigateur, ErreurMicro } from './navigateur';

export const CAPTEURS = ['terminal', 'batterie', 'reseau', 'heure', 'lieu', 'bruit', 'vitesse', 'temps', 'cours', 'examen'] as const;
export type Capteur = (typeof CAPTEURS)[number];

/** L'heure a son horloge (réelle ou simulée, accélérée) dans SourceNavigateur. */
export type CapteurReglable = Exclude<Capteur, 'heure'>;

export const PANNES = ['refus', 'muet', 'hors-plage', 'contradiction'] as const;
export type Panne = (typeof PANNES)[number];

export const LIBELLES_PANNES: Record<Panne, string> = {
  refus: 'permission refusée',
  muet: 'capteur muet',
  'hors-plage': 'valeur hors plage',
  contradiction: 'deux sources en désaccord',
};

/**
 * Pannes qui ont un sens pour chaque capteur. Le terminal et l'heure sont des valeurs du système, sans panne ;
 * le prochain cours ne peut pas être « muet » (pas de valeur = pas de cours) ; seuls le lieu, la vitesse
 * et le réseau ont une deuxième source pour les contredire.
 */
export const PANNES_POSSIBLES: Record<Capteur, readonly Panne[]> = {
  terminal: [],
  heure: [],
  batterie: ['refus', 'muet', 'hors-plage'],
  reseau: ['muet', 'hors-plage', 'contradiction'],
  lieu: ['refus', 'muet', 'hors-plage', 'contradiction'],
  bruit: ['refus', 'muet', 'hors-plage'],
  vitesse: ['refus', 'muet', 'hors-plage', 'contradiction'],
  temps: ['refus', 'muet', 'hors-plage'],
  cours: ['refus', 'hors-plage'],
  examen: ['refus', 'muet', 'hors-plage'],
};

/** Variables du relevé touchées par la panne d'un capteur (la batterie entraîne l'état de charge). */
const VARIABLES_DU_CAPTEUR: Record<CapteurReglable, VariableBrute[]> = {
  terminal: [],
  batterie: ['batterie', 'enCharge'],
  reseau: ['reseau'],
  lieu: ['lieu'],
  bruit: ['bruitDb'],
  vitesse: ['vitesseKmh'],
  temps: ['tempsDisponibleMin'],
  cours: ['prochainCours'],
  examen: ['examenJours'],
};

/** Valeur impossible envoyée par un capteur « hors plage » : l'acquisition la rejette. */
export const VALEURS_HORS_PLAGE: Partial<Record<VariableBrute, ValeurVariable>> = {
  batterie: 130,
  reseau: '5g',
  lieu: 'gare',
  bruitDb: 140,
  vitesseKmh: 300,
  tempsDisponibleMin: -10,
  prochainCours: '25:00',
  examenJours: 400,
};

/** Deuxième source qui contredit la première (« le GPS indique le campus, le Wi-Fi la maison »). */
const SECONDE_SOURCE: Partial<Record<VariableBrute, Source>> = { lieu: 'wifi', vitesseKmh: 'wifi', reseau: 'wifi' };

export interface ValeursSimulees {
  terminal: Terminal;
  batterie: number;
  enCharge: boolean;
  reseau: Reseau;
  lieu: Lieu;
  bruitDb: number;
  vitesseKmh: number;
  tempsDisponibleMin: number;
  /** « HH:MM » ; null : pas de cours. */
  prochainCours: string | null;
  /** « AAAA-MM-JJ » ; null : pas d'examen. */
  dateExamen: string | null;
}

export interface ReglagesCapteurs {
  /** true : lu dans le navigateur (ou « Mon profil ») ; false : valeur simulée. */
  reels: Record<CapteurReglable, boolean>;
  valeurs: ValeursSimulees;
  /** Pannes simulées en cours (jamais enregistrées : un rechargement les retire). */
  pannes: Partial<Record<CapteurReglable, Panne>>;
}

export const VALEURS_PAR_DEFAUT: ValeursSimulees = {
  terminal: 'mobile',
  batterie: 80,
  enCharge: false,
  reseau: 'wifi',
  lieu: 'maison',
  bruitDb: 45,
  vitesseKmh: 0,
  tempsDisponibleMin: 60,
  prochainCours: null,
  dateExamen: null,
};

/** Par défaut, tout ce que le navigateur sait lire est réel ; le bruit et la vitesse sont simulés (pas de micro ni de GPS demandés à l'ouverture). */
export const REELS_PAR_DEFAUT: Record<CapteurReglable, boolean> = {
  terminal: true,
  batterie: true,
  reseau: true,
  lieu: true,
  bruit: false,
  vitesse: false,
  temps: true,
  cours: true,
  examen: true,
};

export const REGLAGES_PAR_DEFAUT: ReglagesCapteurs = { reels: REELS_PAR_DEFAUT, valeurs: VALEURS_PAR_DEFAUT, pannes: {} };

/** Confiance des capteurs d'environnement simulés (comme un GPS ou un micro en bon état). */
export const CONFIANCE_SIMULEE = 0.9;
/** Micro du navigateur : non étalonné, le niveau en dB n'est qu'une estimation. */
export const CONFIANCE_MICRO = 0.7;
/** Vitesse donnée par le GPS du navigateur. */
export const CONFIANCE_VITESSE_GPS = 0.8;

/** Sous cette largeur, sans pointeur tactile, le terminal est un téléphone. */
export const LARGEUR_MOBILE = 768;
/** Écran tactile dont le petit côté atteint cette taille : une tablette (un téléphone couché reste un téléphone). */
export const PETIT_COTE_TABLETTE = 600;

/** Écran prêté au terminal simulé. */
export const DIMENSIONS_TERMINAUX: Record<Terminal, { largeur: number; hauteur: number }> = {
  mobile: { largeur: 390, hauteur: 844 },
  tablette: { largeur: 820, hauteur: 1180 },
  pc: { largeur: 1440, hauteur: 900 },
};

/** État du micro (bruit réel). */
export type LectureMicro = { etat: 'attente' } | { etat: 'mesure'; db: number } | { etat: 'erreur'; erreur: ErreurMicro };

export interface LectureNavigateur {
  /** Heure de l'horloge (réelle, ou simulée et accélérée). */
  maintenant: Date;
  reseau: { valeur: Reseau; confiance: number };
  batterie: Batterie | null;
  /** Micro, quand le bruit est réel. */
  micro?: LectureMicro | null;
  /** Vitesse donnée par le GPS (km/h) quand la vitesse est réelle ; null : le GPS n'en donne pas (ordinateur). */
  vitesseGps?: number | null;
}

/** Terminal réel : tactile → téléphone, ou tablette si le petit côté atteint 600 px ; sinon étroit → téléphone, large → PC. */
export function appareilDe(ecran: EcranNavigateur): Appareil {
  const petitCote = Math.min(ecran.largeur, ecran.hauteur);
  const terminal: Terminal = ecran.tactile
    ? petitCote >= PETIT_COTE_TABLETTE
      ? 'tablette'
      : 'mobile'
    : ecran.largeur < LARGEUR_MOBILE
      ? 'mobile'
      : 'pc';
  return { terminal, largeur: ecran.largeur, hauteur: ecran.hauteur };
}

/** Terminal du relevé : celui de l'écran, ou le terminal simulé avec un écran à sa taille. */
export function appareilRegle(reglages: ReglagesCapteurs, ecran: EcranNavigateur): Appareil {
  if (reglages.reels.terminal) return appareilDe(ecran);
  const terminal = reglages.valeurs.terminal;
  return { terminal, ...DIMENSIONS_TERMINAUX[terminal] };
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

const deux = (n: number) => String(n).padStart(2, '0');

/** « HH:MM:SS » à l'heure locale. */
export function heureLocale(d: Date): string {
  return `${deux(d.getHours())}:${deux(d.getMinutes())}:${deux(d.getSeconds())}`;
}

/** « AAAA-MM-JJ » à l'heure locale. */
export function dateLocale(d: Date): string {
  return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
}

/** Jours entiers entre aujourd'hui et la date (« AAAA-MM-JJ ») ; null si elle est passée ou à plus d'un an. */
export function joursJusqua(date: string, maintenant: Date): number | null {
  const jours = ecartJours(date, maintenant);
  return jours >= 0 && jours <= PLAGES.examenJours.max ? jours : null;
}

/** Jours entre aujourd'hui et une date « AAAA-MM-JJ », négatif si elle est passée (NaN si elle est illisible). */
export function ecartJours(date: string, maintenant: Date): number {
  const [a, m, j] = date.split('-').map(Number);
  const cible = new Date(a, m - 1, j).getTime();
  const aujourdhui = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate()).getTime();
  // Arrondi : un passage à l'heure d'été ne fait pas perdre un jour.
  return Math.round((cible - aujourdhui) / 86_400_000);
}

/**
 * Niveau sonore estimé à partir de l'amplitude efficace du micro (0 à 1). Sans étalonnage : −80 dBFS (pièce calme)
 * → 30 dB, −40 dBFS (conversation proche) → 70 dB ; borné à la plage de l'acquisition (30–110 dB).
 */
export function dbDepuisAmplitude(rms: number): number {
  const dbfs = 20 * Math.log10(Math.max(rms, 1e-6));
  return Math.round(Math.min(PLAGES.bruitDb.max, Math.max(PLAGES.bruitDb.min, dbfs + 110)));
}

const OBJET = (x: unknown): Record<string, unknown> => (typeof x === 'object' && x !== null ? (x as Record<string, unknown>) : {});
const dans = (x: unknown, min: number, max: number): x is number => typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max;
const estDate = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);

/**
 * Réglages enregistrés dans le navigateur, vérifiés un par un (une valeur abîmée reprend sa valeur par défaut).
 * Accepte l'ancien format du panneau ({ lieu, bruitDb, vitesseKmh }). Les pannes ne sont jamais reprises.
 */
export function validerReglages(brut: unknown): ReglagesCapteurs {
  const b = OBJET(brut);
  const v = 'valeurs' in b ? OBJET(b['valeurs']) : b;
  const r = OBJET(b['reels']);
  const d = VALEURS_PAR_DEFAUT;
  const valeurs: ValeursSimulees = {
    terminal: TERMINAUX.includes(v['terminal'] as Terminal) ? (v['terminal'] as Terminal) : d.terminal,
    batterie: dans(v['batterie'], 0, 100) ? v['batterie'] : d.batterie,
    enCharge: typeof v['enCharge'] === 'boolean' ? v['enCharge'] : d.enCharge,
    reseau: RESEAUX.includes(v['reseau'] as Reseau) ? (v['reseau'] as Reseau) : d.reseau,
    lieu: LIEUX.includes(v['lieu'] as Lieu) ? (v['lieu'] as Lieu) : d.lieu,
    bruitDb: dans(v['bruitDb'], PLAGES.bruitDb.min, PLAGES.bruitDb.max) ? v['bruitDb'] : d.bruitDb,
    vitesseKmh: dans(v['vitesseKmh'], PLAGES.vitesseKmh.min, PLAGES.vitesseKmh.max) ? v['vitesseKmh'] : d.vitesseKmh,
    tempsDisponibleMin: dans(v['tempsDisponibleMin'], 0, PLAGES.tempsDisponibleMin.max) ? v['tempsDisponibleMin'] : d.tempsDisponibleMin,
    prochainCours: estHeure(v['prochainCours']) ? (v['prochainCours'] as string).slice(0, 5) : null,
    dateExamen: estDate(v['dateExamen']) ? v['dateExamen'] : null,
  };
  const reels = Object.fromEntries(
    Object.entries(REELS_PAR_DEFAUT).map(([c, defaut]) => [c, typeof r[c] === 'boolean' ? r[c] : defaut]),
  ) as Record<CapteurReglable, boolean>;
  return { reels, valeurs, pannes: {} };
}

/** Ce qui est gardé dans le navigateur : les modes et les valeurs, pas les pannes. */
export function reglagesAEnregistrer(r: ReglagesCapteurs): Pick<ReglagesCapteurs, 'reels' | 'valeurs'> {
  return { reels: r.reels, valeurs: r.valeurs };
}

/** Prochain cours encore à venir aujourd'hui, sinon null. */
export function coursAVenir(cours: string | null, secondes: number): string | null {
  return cours && enSecondes(cours) > secondes ? cours : null;
}

/** Temps disponible réel : minutes entières jusqu'au cours, ou jusqu'à minuit s'il n'y en a plus. */
export function minutesDisponibles(cours: string | null, secondes: number): number {
  const fin = cours ? enSecondes(cours) : 24 * 3600;
  return Math.min(PLAGES.tempsDisponibleMin.max, Math.floor((fin - secondes) / 60));
}

/** Autre valeur, donnée par la deuxième source (contradiction). */
function autreValeur(variable: VariableBrute, valeur: ValeurVariable): ValeurVariable {
  switch (variable) {
    case 'lieu':
      return valeur === 'maison' ? 'campus' : 'maison';
    case 'vitesseKmh':
      return typeof valeur === 'number' && valeur > 5 ? 0 : 25;
    case 'reseau':
      return valeur === 'aucun' ? 'wifi' : valeur === 'wifi' ? 'aucun' : 'wifi';
    default:
      return valeur;
  }
}

/** Applique la panne simulée à une mesure : l'acquisition la traitera comme une vraie panne. */
export function appliquerPanne(variable: VariableBrute, m: Mesure<ValeurVariable>, panne: Panne): Mesure<ValeurVariable> {
  switch (panne) {
    case 'refus':
      return { valeur: null, source: m.source, confiance: 0, refus: true };
    case 'muet':
      return { valeur: null, source: m.source, confiance: 0 };
    case 'hors-plage':
      return variable in VALEURS_HORS_PLAGE ? { ...m, valeur: VALEURS_HORS_PLAGE[variable]! } : m;
    case 'contradiction': {
      const source = SECONDE_SOURCE[variable];
      return source && m.valeur !== null ? { ...m, conflit: { source, valeur: autreValeur(variable, m.valeur) } } : m;
    }
  }
}

/** Ce que « Mon profil » donne au relevé : le prochain cours et l'examen de la matière en cours. */
export interface AgendaEtudiant {
  /** « HH:MM » ; null : pas de cours. */
  prochainCours: string | null;
  /** « AAAA-MM-JJ » de la matière en cours ; null : pas de date. */
  dateExamen: string | null;
}

/**
 * Un relevé complet. Le prochain cours n'est gardé que s'il est encore à venir aujourd'hui ;
 * le temps disponible réel court jusqu'à lui, ou jusqu'à minuit s'il n'y en a plus.
 */
export function releveNavigateur(
  l: LectureNavigateur,
  reglages: ReglagesCapteurs,
  agenda: AgendaEtudiant,
  lieuReconnu: LieuReconnu | null = null,
): Echantillon {
  const { reels, valeurs, pannes } = reglages;
  const heure = heureLocale(l.maintenant);
  const s = enSecondes(heure);
  const cours = coursAVenir(reels.cours ? agenda.prochainCours : valeurs.prochainCours, s);
  const tempsReel = minutesDisponibles(cours, s);
  const dateExamen = reels.examen ? agenda.dateExamen : valeurs.dateExamen;
  const examen = dateExamen ? joursJusqua(dateExamen, l.maintenant) : null;
  const b = reels.batterie ? l.batterie : { niveau: valeurs.batterie, enCharge: valeurs.enCharge };

  const mesures: Record<VariableBrute, Mesure<ValeurVariable>> = {
    batterie: { valeur: b?.niveau ?? null, source: 'systeme', confiance: b ? 1 : 0 },
    enCharge: { valeur: b?.enCharge ?? null, source: 'systeme', confiance: b ? 1 : 0 },
    reseau: reels.reseau
      ? { valeur: l.reseau.valeur, source: 'systeme', confiance: l.reseau.confiance }
      : { valeur: valeurs.reseau, source: 'systeme', confiance: 1 },
    tempsDisponibleMin: { valeur: reels.temps ? tempsReel : valeurs.tempsDisponibleMin, source: 'agenda', confiance: 1 },
    examenJours: { valeur: examen, source: 'agenda', confiance: 1 },
    prochainCours: { valeur: cours, source: 'agenda', confiance: 1 },
    lieu:
      reels.lieu && lieuReconnu
        ? { valeur: lieuReconnu.lieu, source: 'gps', confiance: lieuReconnu.confiance }
        : { valeur: valeurs.lieu, source: 'gps', confiance: CONFIANCE_SIMULEE },
    bruitDb: reels.bruit ? mesureMicro(l.micro ?? { etat: 'attente' }) : { valeur: valeurs.bruitDb, source: 'micro', confiance: CONFIANCE_SIMULEE },
    vitesseKmh: reels.vitesse
      ? { valeur: l.vitesseGps ?? null, source: 'gps', confiance: l.vitesseGps == null ? 0 : CONFIANCE_VITESSE_GPS }
      : { valeur: valeurs.vitesseKmh, source: 'gps', confiance: CONFIANCE_SIMULEE },
  };

  for (const [capteur, panne] of Object.entries(pannes) as [CapteurReglable, Panne | undefined][]) {
    if (!panne || !PANNES_POSSIBLES[capteur].includes(panne)) continue;
    for (const v of VARIABLES_DU_CAPTEUR[capteur]) {
      // La charge n'a pas de valeur impossible : seul le niveau de batterie sort de la plage.
      if (panne === 'hors-plage' && v === 'enCharge') continue;
      mesures[v] = appliquerPanne(v, mesures[v], panne);
    }
  }

  const m = mesures as Record<VariableBrute, Mesure<never>>;
  return {
    heure,
    libelle: 'Navigateur',
    plateforme: { batterie: m.batterie, enCharge: m.enCharge, reseau: m.reseau },
    utilisateur: { tempsDisponibleMin: m.tempsDisponibleMin, examenJours: m.examenJours, prochainCours: m.prochainCours },
    environnement: { lieu: m.lieu, bruitDb: m.bruitDb, vitesseKmh: m.vitesseKmh },
  };
}

/** Micro réel : mesure, permission refusée (jamais estimée), ou rien encore (en attente de la permission). */
function mesureMicro(micro: LectureMicro): Mesure<ValeurVariable> {
  switch (micro.etat) {
    case 'mesure':
      return { valeur: micro.db, source: 'micro', confiance: CONFIANCE_MICRO };
    case 'erreur':
      return micro.erreur === 'refusee'
        ? { valeur: null, source: 'micro', confiance: 0, refus: true }
        : { valeur: null, source: 'micro', confiance: 0 };
    case 'attente':
      return { valeur: null, source: 'micro', confiance: 0 };
  }
}
