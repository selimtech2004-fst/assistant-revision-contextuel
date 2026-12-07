/**
 * Modèle de contexte (P, U, E). Chaque valeur brute a une source et une confiance.
 * Les listes « as const » servent à la fois de types et de listes pour l'interface (menus, validation).
 */

export const SOURCES = ['systeme', 'gps', 'wifi', 'micro', 'agenda', 'etudiant'] as const;
export type Source = (typeof SOURCES)[number];

/** Téléphone, tablette (tactile, grand écran) ou ordinateur. */
export const TERMINAUX = ['mobile', 'tablette', 'pc'] as const;
export type Terminal = (typeof TERMINAUX)[number];

export const RESEAUX = ['wifi', '4g', 'aucun'] as const;
export type Reseau = (typeof RESEAUX)[number];

export const LIEUX = ['maison', 'rue', 'bus', 'campus', 'salle', 'bibliotheque', 'cafeteria'] as const;
export type Lieu = (typeof LIEUX)[number];

/** Lieux où l'on ne roule pas : y être à plus de 15 km/h est une contradiction (le lieu devient incertain). */
export const LIEUX_FIXES: readonly Lieu[] = ['maison', 'salle', 'bibliotheque', 'cafeteria'];

/** Ambiance déclarée par l'étudiant quand le micro ne peut pas mesurer le bruit. */
export const AMBIANCES = ['calme', 'bruyant'] as const;
export type Ambiance = (typeof AMBIANCES)[number];

/** Plages acceptées par l'acquisition : une valeur hors plage est rejetée. */
export const PLAGES = {
  bruitDb: { min: 30, max: 110, unite: 'dB' },
  vitesseKmh: { min: 0, max: 130, unite: 'km/h' },
  batterie: { min: 0, max: 100, unite: '%' },
  tempsDisponibleMin: { min: 0, max: 1440, unite: 'min' },
  examenJours: { min: 0, max: 365, unite: 'j' },
} as const;

/** Réglages de l'acquisition et du gestionnaire de contexte. */
export const PARAMETRES_CONTEXTE = {
  /** Une mesure contredite par une autre source voit sa confiance multipliée par ce facteur. */
  penaliteConflit: 0.6,
  /** Une valeur estimée (capteur muet, valeur rejetée) perd cette part de confiance par minute. */
  decroissanceParMinute: 0.1,
  /** Validité d'une correction de l'étudiant, en minutes d'horloge simulée. */
  dureeCorrectionMin: 10,
  /** Historique conservé pour mesurer les durées, en secondes d'horloge simulée. */
  historiqueMaxS: 3600,
} as const;

/** Une valeur renvoyée par un capteur simulé. `valeur: null` = capteur muet (ex. GPS dans un tunnel). */
export interface Mesure<T> {
  valeur: T | null;
  source: Source;
  /** Confiance de 0 à 1. */
  confiance: number;
  /** Une autre source qui contredit celle-ci (ex. GPS « campus », Wi-Fi « maison »). */
  conflit?: { source: Source; valeur: T };
  /** Permission refusée par l'étudiant (ex. micro) : aucune valeur n'est estimée à sa place. */
  refus?: boolean;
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

/** Préférence déclarée dans « Mon profil » : visuel (cartes, schémas) ou texte (résumés à lire). */
export const STYLES_APPRENTISSAGE = ['visuel', 'texte'] as const;
export type StyleApprentissage = (typeof STYLES_APPRENTISSAGE)[number];

export interface Preferences {
  audio: boolean;
  animations: boolean;
  /** Absente des scénarios : aucun bonus de préférence. */
  style?: StyleApprentissage;
}

/** Profil de l'étudiant (/app), enregistré dans la base locale : ce que l'agenda simulé donne dans les scénarios. */
export interface Profil {
  /** Prénom ou nom affiché à l'accueil (« Bonjour, Selim ») ; vide : pas encore saisi. */
  nom: string;
  /** Photo réduite et compressée (data URL JPEG, 256 × 256 au plus) ; null : pas de photo. */
  photo: string | null;
  /** Heure du prochain cours aujourd'hui, « HH:MM » ; null : pas de cours prévu. */
  prochainCours: string | null;
  /** Matières suivies (identifiants de matieres.json), au moins une ; la première sert par défaut. */
  matieres: string[];
  /** Date d'examen par matière suivie, « AAAA-MM-JJ » ; une matière sans date n'y figure pas. */
  examens: Record<string, string>;
  style: StyleApprentissage;
}

/** Contexte brut à un instant : ce que renvoient les capteurs simulés. */
export interface ContexteBrut {
  /** Horloge simulée « HH:MM:SS ». */
  heure: string;
  plateforme: Plateforme;
  utilisateur: Utilisateur;
  environnement: Environnement;
}

/** Variables mesurées par un capteur (par opposition aux variables calculées). */
export const VARIABLES_BRUTES = [
  'batterie',
  'enCharge',
  'reseau',
  'tempsDisponibleMin',
  'examenJours',
  'prochainCours',
  'lieu',
  'bruitDb',
  'vitesseKmh',
] as const;
export type VariableBrute = (typeof VARIABLES_BRUTES)[number];

export type Groupe = 'plateforme' | 'utilisateur' | 'environnement';

export const GROUPE_VARIABLE: Record<VariableBrute, Groupe> = {
  batterie: 'plateforme',
  enCharge: 'plateforme',
  reseau: 'plateforme',
  tempsDisponibleMin: 'utilisateur',
  examenJours: 'utilisateur',
  prochainCours: 'utilisateur',
  lieu: 'environnement',
  bruitDb: 'environnement',
  vitesseKmh: 'environnement',
};

/** Variables utilisables dans les conditions des règles. `heure` et `minutesAvantCours` sont calculées. */
export const VARIABLES = [...VARIABLES_BRUTES, 'heure', 'minutesAvantCours'] as const;
export type Variable = (typeof VARIABLES)[number];

export type ValeurVariable = number | string | boolean | null;

/**
 * Durée du verrouillage d'une correction du lieu ou de l'ambiance : 10 min d'horloge simulée (défaut), ou
 * « jusqu'à ce que je change » (jusqu'à « Déverrouiller » ou une nouvelle réponse).
 */
export const DUREES_VERROU = ['10-min', 'jusqu-a-changement'] as const;
export type DureeVerrou = (typeof DUREES_VERROU)[number];

/** Correction envoyée par l'étudiant (« Où êtes-vous ? », « Combien de temps avez-vous ? »). */
export interface Correction {
  lieu?: Lieu;
  ambiance?: Ambiance;
  /** Lieu et ambiance : combien de temps ils restent fixés (défaut : 10 min). */
  verrou?: DureeVerrou;
  /** Temps déclaré (5, 10, 15, 20 min) : il se décompte avec l'horloge simulée. */
  tempsDisponibleMin?: number;
}

/** Variables fixées par l'étudiant : les mesures des capteurs sont ignorées jusqu'à la fin du verrouillage. */
export interface VerrouContexte {
  /** « lieu », « bruitDb ». */
  variables: VariableBrute[];
  /** Heure de la réponse (« 08:42:00 »). */
  depuis: string;
  /** Fin du verrouillage (« 08:52 ») ; null : jusqu'à « Déverrouiller ». */
  jusqua: string | null;
}

/** Mesure valide d'un capteur ignorée parce que la variable est fixée par l'étudiant. */
export interface MesureIgnoree {
  variable: VariableBrute;
  valeur: ValeurVariable;
  source: Source;
  /** Valeur gardée, donnée par l'étudiant. */
  gardee: ValeurVariable;
}

export const STATUTS_VALEUR = ['mesuree', 'estimee', 'corrigee', 'inconnue'] as const;
/**
 * mesuree : lue sur le capteur ; estimee : reprise du dernier état fiable (capteur muet ou valeur rejetée) ;
 * corrigee : donnée par l'étudiant ; inconnue : aucune valeur utilisable (ex. micro refusé).
 */
export type StatutValeur = (typeof STATUTS_VALEUR)[number];

export interface ValeurInterpretee {
  valeur: ValeurVariable;
  source: Source;
  confiance: number;
  statut: StatutValeur;
  /** Heure de la mesure réellement utilisée (pour une valeur estimée : celle du dernier état fiable). */
  mesureeA: string | null;
}

export const CODES_ANOMALIE = ['hors-plage', 'capteur-muet', 'refus', 'contradiction'] as const;
export type CodeAnomalie = (typeof CODES_ANOMALIE)[number];

export interface Anomalie {
  variable: Variable;
  code: CodeAnomalie;
  detail: string;
}

export interface Lecture {
  variable: Variable;
  source: Source;
  valeur: ValeurVariable;
}

export interface Conflit {
  variable: Variable;
  motif: string;
  lectures: Lecture[];
}

export const QUESTIONS = ['lieu', 'ambiance'] as const;
/** lieu : « Où êtes-vous ? » ; ambiance : « Lieu bruyant ? ». */
export type Question = (typeof QUESTIONS)[number];

export interface Securite {
  /** Confiance globale sous le seuil : aucune adaptation, écran simple, en attente de confirmation. */
  affichageSur: boolean;
  /** Pas d'audio : affichage sûr ou bruit inconnu. */
  audioInterdit: boolean;
  questions: Question[];
  raisons: string[];
}

/** État d'une règle à durée ou à hystérésis (ex. R1), suivi sur l'horloge simulée. */
export interface EtatMaintenu {
  regle: string;
  actif: boolean;
  /** Heure du dernier changement d'état. */
  depuis: string | null;
  /** Depuis combien de secondes les conditions d'entrée sont vraies (null si fausses). */
  dureeEntreeS: number | null;
  /** Depuis combien de secondes les conditions de sortie sont vraies (null si fausses ou absentes), au plus depuis l'entrée. */
  dureeSortieS: number | null;
  /**
   * Entrée sans attendre la durée, sur confirmation de l'étudiant (initiative utilisateur) ; ou sortie immédiate,
   * l'étudiant ayant corrigé une valeur qui contredit la règle (« Campus » dans le bus : plus de transport).
   */
  parEtudiant?: boolean;
}

export interface Transition {
  regle: string;
  sens: 'entree' | 'sortie';
  heure: string;
  /** Sortie immédiate : l'étudiant a corrigé une valeur qui contredit la règle (pas d'hystérésis). */
  parEtudiant?: boolean;
}

/** Contexte interprété : produit par le gestionnaire de contexte, lu par le moteur de règles. */
export interface ContexteInterprete {
  heure: string;
  terminal: Terminal;
  details: Record<Variable, ValeurInterpretee>;
  /** Raccourci : la valeur de chaque variable. */
  valeurs: Record<Variable, ValeurVariable>;
  /** Minimum des confiances des valeurs connues. */
  confianceGlobale: number;
  /** confianceGlobale ≥ seuil (0,60). */
  fiable: boolean;
  /** Heure du dernier contexte fiable. */
  dernierFiable: string | null;
  /** Libellés lisibles : « En déplacement », « Bruyant », « Examen proche »… */
  etiquettes: string[];
  anomalies: Anomalie[];
  conflits: Conflit[];
  securite: Securite;
  maintenus: Record<string, EtatMaintenu>;
  /** Entrées et sorties des états maintenus à cet instant. */
  transitions: Transition[];
  /**
   * Relevé « heure seule » (lecture de /demo, entre deux états) : seule l'heure a avancé. Aucun capteur n'a
   * répondu, donc ni historique, ni durée, ni décroissance ; le moteur n'y voit que « heure mise à jour ».
   */
  horlogeSeule?: boolean;
  /** Lieu ou ambiance fixés par l'étudiant (puce « Contexte fixé par vous · Déverrouiller ») ; absent : aucun. */
  verrou?: VerrouContexte;
  /** Mesures des capteurs ignorées à cet instant : la variable est fixée par l'étudiant. */
  ignorees?: MesureIgnoree[];
}
