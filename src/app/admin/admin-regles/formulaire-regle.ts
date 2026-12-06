/**
 * Formulaire « Nouvelle règle » de /admin : état du brouillon (chaînes saisies) et passage à une règle ECA validée.
 * Fonctions pures, testées à part.
 */

import {
  Action,
  Condition,
  Evenement,
  Initiative,
  LIBELLES_VARIABLES,
  LIEUX,
  OPERATEURS,
  Operateur,
  RESEAUX,
  RegleEca,
  TypeActivite,
  TypeAdaptation,
  VARIABLES,
  Variable,
} from '../../modele';
import { explicationParDefaut, validerRegle } from '../../engine/regles-edition';

/** Variables proposées : toutes sauf « prochain cours » (une heure, que « cours dans » remplace pour comparer). */
export const VARIABLES_FORMULAIRE: readonly Variable[] = VARIABLES.filter((v) => v !== 'prochainCours');

export type GenreValeur = 'nombre' | 'lieu' | 'reseau' | 'oui-non' | 'heure';

export function genreValeur(variable: Variable): GenreValeur {
  switch (variable) {
    case 'lieu':
      return 'lieu';
    case 'reseau':
      return 'reseau';
    case 'enCharge':
      return 'oui-non';
    case 'heure':
    case 'prochainCours':
      return 'heure';
    default:
      return 'nombre';
  }
}

/** Lieu, réseau, oui/non : seulement = et ≠. « entre » (plage horaire, ex. 22:00-06:00) : seulement pour l'heure. */
export function operateursPour(variable: Variable): readonly Operateur[] {
  const genre = genreValeur(variable);
  if (genre === 'heure') return OPERATEURS;
  return genre === 'nombre' ? OPERATEURS.filter((o) => o !== 'entre') : ['=', '!='];
}

/** Plage proposée quand on choisit « entre » : la nuit de R7. */
export const PLAGE_PAR_DEFAUT = '22:00-06:00';

/** Valeur proposée quand on choisit une variable. */
export function valeurParDefaut(variable: Variable): string {
  switch (genreValeur(variable)) {
    case 'lieu':
      return 'bibliotheque';
    case 'reseau':
      return 'wifi';
    case 'oui-non':
      return 'false';
    case 'heure':
      return '22:00';
    default:
      return '';
  }
}

export interface ConditionSaisie {
  cle: number;
  variable: Variable;
  operateur: Operateur;
  /** Texte saisi ou option choisie (« 45 », « bibliotheque », « true », « 22:00 »). */
  valeur: string;
}

export interface BrouillonRegle {
  nom: string;
  evenement: Evenement;
  conditions: ConditionSaisie[];
  action: Action;
  types: TypeAdaptation[];
  initiative: Initiative;
  /** Points ajoutés (vide : aucun poids). */
  poids: string;
  cible: TypeActivite;
}

let prochaineCle = 1;
export const nouvelleCle = () => prochaineCle++;

/** L'exemple de la maquette : R8 « Mode bibliothèque » (lieu = bibliothèque ET bruit ≤ 45 dB → affichage complet). */
export function brouillonBibliotheque(): BrouillonRegle {
  return {
    nom: 'Mode bibliothèque',
    evenement: 'lieu-mis-a-jour',
    conditions: [
      { cle: nouvelleCle(), variable: 'lieu', operateur: '=', valeur: 'bibliotheque' },
      { cle: nouvelleCle(), variable: 'bruitDb', operateur: '<=', valeur: '45' },
    ],
    action: 'affichage-complet',
    types: ['presentation'],
    initiative: 'systeme',
    poids: '20',
    cible: 'annales',
  };
}

export function brouillonVide(): BrouillonRegle {
  return {
    nom: '',
    evenement: 'heure-mise-a-jour',
    conditions: [{ cle: nouvelleCle(), variable: 'bruitDb', operateur: '>=', valeur: '' }],
    action: 'affichage-complet',
    types: ['presentation'],
    initiative: 'systeme',
    poids: '',
    cible: 'flashcards',
  };
}

function convertir(c: ConditionSaisie, numero: number): Condition | string {
  const texte = c.valeur.trim();
  if (!texte) return `Condition ${numero} : indiquez une valeur pour « ${LIBELLES_VARIABLES[c.variable].nom} ».`;
  switch (genreValeur(c.variable)) {
    case 'nombre': {
      const n = Number(texte.replace(',', '.'));
      return Number.isFinite(n) ? { variable: c.variable, operateur: c.operateur, valeur: n } : `Condition ${numero} : nombre attendu.`;
    }
    case 'oui-non':
      return { variable: c.variable, operateur: c.operateur, valeur: texte === 'true' };
    case 'lieu':
      return (LIEUX as readonly string[]).includes(texte) ? { variable: c.variable, operateur: c.operateur, valeur: texte } : `Condition ${numero} : lieu inconnu.`;
    case 'reseau':
      return (RESEAUX as readonly string[]).includes(texte) ? { variable: c.variable, operateur: c.operateur, valeur: texte } : `Condition ${numero} : réseau inconnu.`;
    case 'heure':
      if (c.operateur === 'entre') {
        return /^\d{2}:\d{2}-\d{2}:\d{2}$/.test(texte)
          ? { variable: c.variable, operateur: c.operateur, valeur: texte }
          : `Condition ${numero} : plage HH:MM-HH:MM attendue.`;
      }
      return /^\d{2}:\d{2}$/.test(texte) ? { variable: c.variable, operateur: c.operateur, valeur: texte } : `Condition ${numero} : heure HH:MM attendue.`;
  }
}

export type ResultatBrouillon = { regle: RegleEca; erreurs: [] } | { regle: null; erreurs: string[] };

/** Brouillon → règle ECA active, ou la liste de ce qui manque. */
export function regleDuBrouillon(b: BrouillonRegle, id: string): ResultatBrouillon {
  const erreurs: string[] = [];
  if (!b.nom.trim()) erreurs.push('Donnez un nom à la règle.');
  const conditions: Condition[] = [];
  b.conditions.forEach((c, i) => {
    const r = convertir(c, i + 1);
    if (typeof r === 'string') erreurs.push(r);
    else conditions.push(r);
  });
  if (!b.conditions.length) erreurs.push('Ajoutez au moins une condition.');
  if (!b.types.length) erreurs.push("Choisissez au moins un type d'adaptation.");
  const poids = b.poids.trim() ? Number(b.poids.replace(',', '.')) : 0;
  if (!Number.isFinite(poids) || poids < 0 || poids > 100) erreurs.push('Poids : nombre de points entre 0 et 100.');
  if (erreurs.length) return { regle: null, erreurs };
  const regle = validerRegle({
    id,
    nom: b.nom.trim(),
    active: true,
    evenement: b.evenement,
    conditions,
    action: b.action,
    typesAdaptation: b.types,
    initiative: b.initiative,
    poids: poids > 0 ? [{ type: b.cible, points: poids }] : [],
    explication: explicationParDefaut({ conditions, action: b.action }),
  });
  return { regle, erreurs: [] };
}
