/**
 * Éditeur de règles (route /admin) : validation d'un rules.json importé ou enregistré, modifications
 * (activer, ajouter, supprimer), textes du tableau et analyse d'une règle sur un scénario.
 * Fonctions pures : le moteur, lui, ne change pas ; il relit simplement le fichier de règles qu'on lui donne.
 */

import {
  ACTIONS,
  Action,
  CatalogueActivites,
  Condition,
  EVENEMENTS,
  FichierRegles,
  INITIATIVES,
  LIEUX,
  LIBELLES_ACTIONS,
  LIBELLES_TYPES_ADAPTATION,
  OPERATEURS,
  RESEAUX,
  RegleEca,
  Scenario,
  TERMINAUX,
  TYPES_ACTIVITE,
  TYPES_ADAPTATION,
  VARIABLES,
  Variable,
  texteCondition,
  texteDuree,
} from '../modele';
import { rejouerScenario } from './verification';

/** Fichier refusé : le message dit quelle règle et quel champ posent problème. */
export class RefusRegles extends Error {}

const VARIABLES_NUMERIQUES: readonly Variable[] = [
  'batterie',
  'tempsDisponibleMin',
  'examenJours',
  'bruitDb',
  'vitesseKmh',
  'minutesAvantCours',
];
const HEURE = /^\d{2}:\d{2}(:\d{2})?$/;
/** Plage horaire de l'opérateur `entre` : « 22:00-06:00 ». */
const PLAGE = /^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/;

const estObjet = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const dans = <T extends string>(liste: readonly T[], x: unknown): x is T => typeof x === 'string' && (liste as readonly string[]).includes(x);
const nombreValide = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** Type de valeur attendu par variable (nombre, lieu, réseau, oui/non, heure). */
export function valeurValide(variable: Variable, valeur: unknown): boolean {
  if (VARIABLES_NUMERIQUES.includes(variable)) return nombreValide(valeur);
  switch (variable) {
    case 'lieu':
      return dans(LIEUX, valeur);
    case 'reseau':
      return dans(RESEAUX, valeur);
    case 'enCharge':
      return typeof valeur === 'boolean';
    case 'heure':
    case 'prochainCours':
      return typeof valeur === 'string' && HEURE.test(valeur);
    default:
      return false;
  }
}

function validerConditions(brut: unknown, ou: string): Condition[] {
  if (!Array.isArray(brut) || brut.length === 0) throw new RefusRegles(`${ou} : au moins une condition est nécessaire.`);
  return brut.map((c, i) => {
    const ici = `${ou}, condition ${i + 1}`;
    if (!estObjet(c)) throw new RefusRegles(`${ici} : condition illisible.`);
    if (!dans(VARIABLES, c['variable'])) throw new RefusRegles(`${ici} : variable inconnue « ${String(c['variable'])} ».`);
    if (!dans(OPERATEURS, c['operateur'])) throw new RefusRegles(`${ici} : opérateur inconnu « ${String(c['operateur'])} ».`);
    if (c['operateur'] === 'entre') {
      if (c['variable'] !== 'heure') throw new RefusRegles(`${ici} : « entre » ne s'emploie qu'avec l'heure.`);
      if (typeof c['valeur'] !== 'string' || !PLAGE.test(c['valeur'])) {
        throw new RefusRegles(`${ici} : plage « ${String(c['valeur'])} » mal écrite (attendu : 22:00-06:00).`);
      }
    } else if (!valeurValide(c['variable'], c['valeur'])) {
      throw new RefusRegles(`${ici} : valeur « ${String(c['valeur'])} » impossible pour ${c['variable']}.`);
    }
    return { variable: c['variable'], operateur: c['operateur'], valeur: c['valeur'] as Condition['valeur'] };
  });
}

/** Vérifie une règle ; renvoie une copie propre (champs inconnus retirés). */
export function validerRegle(brut: unknown, position = 1): RegleEca {
  if (!estObjet(brut)) throw new RefusRegles(`Règle n° ${position} : objet attendu.`);
  const id = brut['id'];
  if (typeof id !== 'string' || !/^[A-Za-z][\w-]{0,15}$/.test(id)) throw new RefusRegles(`Règle n° ${position} : identifiant manquant ou invalide.`);
  const ou = `Règle ${id}`;
  const nom = brut['nom'];
  if (typeof nom !== 'string' || !nom.trim()) throw new RefusRegles(`${ou} : nom manquant.`);
  if (typeof brut['active'] !== 'boolean') throw new RefusRegles(`${ou} : « active » doit valoir true ou false.`);
  if (!dans(EVENEMENTS, brut['evenement'])) throw new RefusRegles(`${ou} : événement inconnu « ${String(brut['evenement'])} ».`);
  const conditions = validerConditions(brut['conditions'], ou);
  if (!dans(ACTIONS, brut['action'])) throw new RefusRegles(`${ou} : action inconnue « ${String(brut['action'])} ».`);
  const types = brut['typesAdaptation'];
  if (!Array.isArray(types) || !types.length || !types.every((t) => dans(TYPES_ADAPTATION, t))) {
    throw new RefusRegles(`${ou} : types d'adaptation invalides (présentation, contenu, navigation, interaction, fonctionnalité).`);
  }
  if (!dans(INITIATIVES, brut['initiative'])) throw new RefusRegles(`${ou} : initiative inconnue « ${String(brut['initiative'])} ».`);
  const poids = brut['poids'] ?? [];
  if (!Array.isArray(poids) || !poids.every((p) => estObjet(p) && dans(TYPES_ACTIVITE, p['type']) && nombreValide(p['points']))) {
    throw new RefusRegles(`${ou} : poids invalides (type d'activité et nombre de points).`);
  }
  const regle: RegleEca = {
    id,
    nom: nom.trim(),
    active: brut['active'],
    evenement: brut['evenement'],
    conditions,
    action: brut['action'],
    typesAdaptation: [...new Set(types)] as RegleEca['typesAdaptation'],
    initiative: brut['initiative'],
    poids: poids.map((p) => ({ type: p['type'], points: p['points'] })),
    explication: typeof brut['explication'] === 'string' ? brut['explication'] : '',
  };
  if (brut['pendantS'] !== undefined) {
    if (!nombreValide(brut['pendantS']) || brut['pendantS'] < 0) throw new RefusRegles(`${ou} : durée « pendantS » invalide.`);
    regle.pendantS = brut['pendantS'];
  }
  const sortie = brut['sortie'];
  if (sortie !== undefined) {
    if (!estObjet(sortie) || !nombreValide(sortie['pendantS'])) throw new RefusRegles(`${ou} : sortie invalide.`);
    regle.sortie = { conditions: validerConditions(sortie['conditions'], `${ou} (sortie)`), pendantS: sortie['pendantS'] };
  }
  if (brut['confirmation'] !== undefined) {
    regle.confirmation = validerConditions(brut['confirmation'], `${ou} (confirmation)`);
  }
  const exclut = brut['exclut'];
  if (exclut !== undefined) {
    if (!Array.isArray(exclut) || !exclut.every((t) => dans(TYPES_ACTIVITE, t))) throw new RefusRegles(`${ou} : « exclut » invalide.`);
    regle.exclut = [...exclut];
  }
  if (!regle.explication.trim()) regle.explication = explicationParDefaut(regle);
  return regle;
}

/** Vérifie un rules.json complet (import, valeur enregistrée dans le navigateur). */
export function validerFichierRegles(brut: unknown): FichierRegles {
  if (!estObjet(brut)) throw new RefusRegles('Le fichier doit contenir un objet JSON (celui de rules.json).');
  const seuil = brut['seuilConfiance'];
  if (!nombreValide(seuil) || seuil < 0 || seuil > 1) throw new RefusRegles('« seuilConfiance » doit être un nombre entre 0 et 1.');
  const seuils = brut['seuils'];
  const cles = [
    'bruitBruyantDb',
    'bruitCalmeDb',
    'vitesseDeplacementKmh',
    'vitesseArretKmh',
    'tempsCourtMin',
    'examenProcheJours',
    'batterieFaible',
    'coursImminentMin',
  ];
  if (!estObjet(seuils) || !cles.every((k) => nombreValide(seuils[k]))) throw new RefusRegles('« seuils » incomplet.');
  const exclusions = brut['exclusions'];
  if (
    !estObjet(exclusions) ||
    typeof exclusions['dureeSuperieureAuTemps'] !== 'boolean' ||
    !nombreValide(exclusions['audioSiBruitDbAuMoins']) ||
    typeof exclusions['enLigneSiHorsLigne'] !== 'boolean'
  ) {
    throw new RefusRegles('« exclusions » incomplet.');
  }
  const bonusTerminal = brut['bonusTerminal'];
  if (
    !Array.isArray(bonusTerminal) ||
    !bonusTerminal.every((b) => estObjet(b) && dans(TERMINAUX, b['terminal']) && dans(TYPES_ACTIVITE, b['type']) && nombreValide(b['points']))
  ) {
    throw new RefusRegles('« bonusTerminal » invalide.');
  }
  const bonusPreference = brut['bonusPreference'];
  if (bonusPreference !== undefined && !Array.isArray(bonusPreference)) throw new RefusRegles('« bonusPreference » invalide.');
  if (!Array.isArray(brut['regles'])) throw new RefusRegles('« regles » manquant : ce n’est pas un rules.json.');
  const regles = brut['regles'].map((r, i) => validerRegle(r, i + 1));
  const ids = new Set<string>();
  for (const r of regles) {
    if (ids.has(r.id)) throw new RefusRegles(`Deux règles portent l'identifiant ${r.id}.`);
    ids.add(r.id);
  }
  return structuredClone({
    version: nombreValide(brut['version']) ? brut['version'] : 1,
    seuilConfiance: seuil,
    seuils,
    exclusions,
    bonusTerminal,
    ...(bonusPreference ? { bonusPreference } : {}),
    regles,
  }) as unknown as FichierRegles;
}

/** R1…R7 → « R8 » */
export function prochainId(fichier: FichierRegles): string {
  const numeros = fichier.regles.map((r) => /^R(\d+)$/.exec(r.id)).filter((m) => m !== null).map((m) => Number(m[1]));
  return `R${Math.max(0, ...numeros) + 1}`;
}

export function basculerRegle(fichier: FichierRegles, id: string): FichierRegles {
  return { ...fichier, regles: fichier.regles.map((r) => (r.id === id ? { ...r, active: !r.active } : r)) };
}

export function ajouterRegle(fichier: FichierRegles, regle: RegleEca): FichierRegles {
  if (fichier.regles.some((r) => r.id === regle.id)) throw new RefusRegles(`La règle ${regle.id} existe déjà.`);
  return { ...fichier, regles: [...fichier.regles, validerRegle(regle, fichier.regles.length + 1)] };
}

export function supprimerRegle(fichier: FichierRegles, id: string): FichierRegles {
  return { ...fichier, regles: fichier.regles.filter((r) => r.id !== id) };
}

/** « vitesse > 15 km/h ∧ bruit ≥ 70 dB (30 s) » */
export function texteConditions(regle: RegleEca): string {
  const texte = regle.conditions.map(texteCondition).join(' ∧ ');
  return regle.pendantS ? `${texte} (${texteDuree(regle.pendantS)})` : texte;
}

/** « SI lieu = bibliothèque ET bruit ≤ 45 dB ALORS affichage complet (deux colonnes) » */
export function texteRegle(regle: Pick<RegleEca, 'conditions' | 'action' | 'pendantS'>): string {
  const si = regle.conditions.map(texteCondition).join(' ET ') || '…';
  const pendant = regle.pendantS ? ` pendant ${texteDuree(regle.pendantS)}` : '';
  return `SI ${si}${pendant} ALORS ${LIBELLES_ACTIONS[regle.action]}`;
}

/** Phrase de « Pourquoi ? » d'une règle créée sans explication : « Lieu = bibliothèque et bruit ≤ 45 dB : affichage complet (deux colonnes). » */
export function explicationParDefaut(regle: Pick<RegleEca, 'conditions' | 'action'>): string {
  const si = regle.conditions.map(texteCondition).join(' et ');
  const phrase = `${si} : ${LIBELLES_ACTIONS[regle.action]}.`;
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}

/** « Présentation + interaction » */
export function texteTypesAdaptation(regle: RegleEca): string {
  const t = regle.typesAdaptation.map((x) => LIBELLES_TYPES_ADAPTATION[x]).join(' + ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Actions qui ne peuvent pas s'appliquer ensemble : un seul mode à la fois, l'affichage complet seulement en standard. */
const INCOMPATIBLES: Partial<Record<Action, Action[]>> = {
  'mode-transport': ['mode-soir', 'affichage-complet'],
  'mode-soir': ['mode-transport', 'affichage-complet'],
  'affichage-complet': ['mode-transport', 'mode-soir'],
};

export interface AnalyseRegle {
  /** Heures (« 14:00 ») où la règle s'est déclenchée, mesures cachées comprises. */
  declenchements: string[];
  /** « R1 (mode transport) à 08:42 » : règles actives en même temps avec une action incompatible ou identique. */
  conflits: string[];
}

/** Rejoue le scénario avec ces règles et décrit ce que fait la règle `id` : déclenchements et conflits. */
export function analyserRegle(scenario: Scenario, fichier: FichierRegles, catalogue: CatalogueActivites, id: string): AnalyseRegle {
  const regle = fichier.regles.find((r) => r.id === id);
  if (!regle) return { declenchements: [], conflits: [] };
  const declenchements: string[] = [];
  const conflits = new Map<string, string>();
  for (const { echantillon, etape } of rejouerScenario(scenario, fichier, catalogue)) {
    const d = etape.decision;
    const heure = echantillon.heure.slice(0, 5);
    if (d.declenchees.includes(id)) declenchements.push(heure);
    if (!d.actives.includes(id)) continue;
    for (const autreId of d.actives) {
      const autre = fichier.regles.find((r) => r.id === autreId);
      if (!autre || autre.id === id || conflits.has(autre.id)) continue;
      const exclue = regle.poids.find((p) => autre.exclut?.includes(p.type));
      if (autre.action === regle.action || INCOMPATIBLES[regle.action]?.includes(autre.action)) {
        conflits.set(autre.id, `${autre.id} (${LIBELLES_ACTIONS[autre.action]}) à ${heure}`);
      } else if (exclue) {
        conflits.set(autre.id, `${autre.id} exclut ${exclue.type} à ${heure}`);
      }
    }
  }
  return { declenchements, conflits: [...conflits.values()] };
}

/** « R1–R7 » si les identifiants se suivent (R1b compris, entre R1 et R2), sinon « R1, R3, R5 ». */
export function plageIds(ids: readonly string[]): string {
  const numeros = ids.map((id) => /^R(\d+)[a-z]?$/.exec(id)?.[1]).map(Number);
  const suivent = (n: number, i: number) =>
    i === 0 || n === numeros[i - 1] + 1 || (n === numeros[i - 1] && /[a-z]$/.test(ids[i]));
  if (ids.length > 2 && numeros.every((n, i) => Number.isInteger(n) && suivent(n, i))) {
    return `${ids[0]}–${ids.at(-1)}`;
  }
  return ids.join(', ') || 'aucune règle';
}
