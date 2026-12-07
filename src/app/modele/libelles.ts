/** Textes lisibles des variables, conditions, actions et événements (journal ECA, « Pourquoi ? », éditeur). */

import { Lieu, Reseau, Source, Terminal, ValeurVariable, Variable } from './contexte';
import { Action, Condition, Evenement, Initiative, Operateur, TypeAdaptation } from './regles';

export const LIBELLES_VARIABLES: Record<Variable, { nom: string; unite?: string }> = {
  batterie: { nom: 'batterie', unite: '%' },
  enCharge: { nom: 'en charge' },
  reseau: { nom: 'réseau' },
  tempsDisponibleMin: { nom: 'temps libre', unite: 'min' },
  examenJours: { nom: 'examen dans', unite: 'j' },
  prochainCours: { nom: 'prochain cours' },
  lieu: { nom: 'lieu' },
  bruitDb: { nom: 'bruit', unite: 'dB' },
  vitesseKmh: { nom: 'vitesse', unite: 'km/h' },
  heure: { nom: 'heure' },
  minutesAvantCours: { nom: 'cours dans', unite: 'min' },
};

/**
 * La valeur `bus` (capteurs, rules.json, scénarios) s'affiche « en transport » : bus, tram, train, taxi… ont la
 * même adaptation (R1), le mot ne doit pas dire à l'étudiant du train qu'on le croit dans un bus.
 */
export const LIBELLES_LIEUX: Record<Lieu, string> = {
  maison: 'maison',
  rue: 'rue',
  bus: 'en transport',
  campus: 'campus',
  salle: 'salle de cours',
  bibliotheque: 'bibliothèque',
  cafeteria: 'cafétéria',
};

/** « le campus », « la maison » : pour les phrases (« Le GPS indique le campus », « le GPS indique un transport »). */
export const LIEUX_ARTICLE: Record<Lieu, string> = {
  maison: 'la maison',
  rue: 'la rue',
  bus: 'un transport',
  campus: 'le campus',
  salle: 'la salle de cours',
  bibliotheque: 'la bibliothèque',
  cafeteria: 'la cafétéria',
};

/** Précision sous le bouton du lieu dans « Où êtes-vous ? ». */
export const PRECISIONS_LIEUX: Partial<Record<Lieu, string>> = { bus: 'bus, tram, train, taxi…' };

export const LIBELLES_RESEAUX: Record<Reseau, string> = { wifi: 'Wi-Fi', '4g': '4G', aucun: 'aucun' };

export const LIBELLES_TERMINAUX: Record<Terminal, string> = { mobile: 'Téléphone', tablette: 'Tablette', pc: 'Ordinateur' };

export const LIBELLES_SOURCES: Record<Source, string> = {
  systeme: 'système',
  gps: 'GPS',
  wifi: 'Wi-Fi',
  micro: 'micro',
  agenda: 'agenda',
  etudiant: 'étudiant',
};

export const SYMBOLES_OPERATEURS: Record<Operateur, string> = {
  '<': '<',
  '<=': '≤',
  '>': '>',
  '>=': '≥',
  '=': '=',
  '!=': '≠',
  entre: 'entre',
};

export const LIBELLES_ACTIONS: Record<Action, string> = {
  'mode-transport': 'mode transport',
  'couper-son': 'son coupé, activités visuelles',
  'proposer-economie': 'proposer le mode économie',
  'contenus-hors-ligne': 'contenus téléchargés seuls',
  'seance-courte': 'séance courte (10 cartes)',
  'annales-en-tete': 'annales en tête, badge J-n',
  'sauvegarder-proposer-reprise': 'sauvegarder, proposer la reprise',
  'mode-soir': 'mode soir',
  'affichage-complet': 'affichage complet (deux colonnes)',
};

export const LIBELLES_EVENEMENTS: Record<Evenement, string> = {
  'vitesse-mise-a-jour': 'vitesse mise à jour',
  'bruit-mis-a-jour': 'bruit mis à jour',
  'lieu-mis-a-jour': 'lieu mis à jour',
  'batterie-mise-a-jour': 'batterie mise à jour',
  'reseau-modifie': 'réseau modifié',
  'heure-mise-a-jour': 'heure mise à jour',
  'ouverture-accueil': "ouverture de l'accueil",
  'appui-peu-de-temps': 'réponse à « Combien de temps avez-vous ? »',
};

/** Les 5 types d'adaptation du cours. */
export const LIBELLES_TYPES_ADAPTATION: Record<TypeAdaptation, string> = {
  presentation: 'présentation',
  contenu: 'contenu',
  navigation: 'navigation',
  interaction: 'interaction',
  fonctionnalite: 'fonctionnalité',
};

export const LIBELLES_INITIATIVES: Record<Initiative, string> = {
  systeme: 'décidé par le système',
  mixte: 'proposé par le système, décidé par vous',
  utilisateur: 'demandé par vous',
};

/** Nombre à la française : 0.42 → « 0,42 ». */
export function nombre(x: number): string {
  return String(x).replace('.', ',');
}

/** « 25 km/h », « Wi-Fi », « maison », « non », « 08:42 », « inconnu ». */
export function texteValeur(variable: Variable, valeur: ValeurVariable): string {
  if (valeur === null || valeur === undefined) return 'inconnu';
  if (typeof valeur === 'boolean') return valeur ? 'oui' : 'non';
  if (typeof valeur === 'number') {
    const unite = LIBELLES_VARIABLES[variable].unite;
    return unite ? `${nombre(valeur)} ${unite}` : nombre(valeur);
  }
  if (variable === 'lieu') return LIBELLES_LIEUX[valeur as Lieu] ?? valeur;
  if (variable === 'reseau') return LIBELLES_RESEAUX[valeur as Reseau] ?? valeur;
  if (variable === 'heure' || variable === 'prochainCours') return valeur.slice(0, 5);
  return valeur;
}

/** « vitesse > 15 km/h », « en charge = non », « heure ≥ 22:00 », « heure entre 22:00 et 06:00 ». */
export function texteCondition(condition: Condition): string {
  const { nom } = LIBELLES_VARIABLES[condition.variable];
  if (condition.operateur === 'entre') {
    const [debut, fin] = String(condition.valeur).split('-');
    return `${nom} entre ${debut} et ${fin}`;
  }
  return `${nom} ${SYMBOLES_OPERATEURS[condition.operateur]} ${texteValeur(condition.variable, condition.valeur)}`;
}

/** 30 → « 30 s », 120 → « 2 min », 90 → « 1 min 30 s ». */
export function texteDuree(secondes: number): string {
  const s = Math.round(secondes);
  if (s < 60) return `${s} s`;
  const min = Math.floor(s / 60);
  const reste = s % 60;
  return reste ? `${min} min ${reste} s` : `${min} min`;
}
