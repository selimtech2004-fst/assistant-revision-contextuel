/**
 * Validation d'une sauvegarde importée (« Importer une sauvegarde » de Mon profil) : format, version, puis chaque
 * élément de chaque collection. Le message dit où est le problème (« flashcards[3] : « question » doit être un texte »).
 * Une sauvegarde refusée ne touche à rien.
 */

import { MODES_VISUELS, ORIGINES_CARTE, STYLES_APPRENTISSAGE, TERMINAUX, TYPES_ACTIVITE } from '../modele';
import { CollectionsDepot, FORMAT_SAUVEGARDE, NOMS_COLLECTIONS, NomCollection, Sauvegarde, VERSION_SAUVEGARDE } from './contrat';

export class RefusSauvegarde extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RefusSauvegarde';
  }
}

/** Une sauvegarde plus grosse est refusée avant lecture (photos comprises, quelques centaines de ko suffisent). */
export const TAILLE_MAX_SAUVEGARDE = 10 * 1024 * 1024;

type Regle =
  | 'texte'
  | 'texte?'
  | 'nombre'
  | 'entier'
  | 'booleen'
  | 'tableau'
  | 'objet'
  | 'quelconque'
  | { parmi: readonly (string | null)[] };

/** Champs obligatoires de chaque collection (en plus de `id`, toujours un texte non vide). */
const CHAMPS: { [K in NomCollection]: Partial<Record<keyof CollectionsDepot[K], Regle>> } = {
  profils: {
    nom: 'texte',
    photo: 'texte?',
    prochainCours: 'texte?',
    // matieres et examens : relus et corrigés par validerProfil (une sauvegarde d'avant les matières a dateExamen).
    style: { parmi: STYLES_APPRENTISSAGE },
  },
  flashcards: {
    chapitre: 'entier',
    question: 'texte',
    reponse: 'texte',
    exemple: 'texte',
    origine: { parmi: ORIGINES_CARTE },
    modifieeLe: 'texte?',
  },
  etatsCartes: { su: 'booleen', le: 'texte', vues: 'entier' },
  resultatsQcm: { le: 'texte', titre: 'texte', courte: 'booleen', reponses: 'tableau' },
  resultatsAnnales: { le: 'texte', titre: 'texte', courte: 'booleen', questions: 'entier', repondues: 'entier', dureeS: 'nombre' },
  sessions: {
    debut: 'texte',
    fin: 'texte',
    activite: { parmi: TYPES_ACTIVITE },
    titre: 'texte',
    resultat: 'texte',
    mode: { parmi: MODES_VISUELS },
    lieu: 'texte?',
    terminal: { parmi: [...TERMINAUX, null] },
  },
  lieux: { latitude: 'nombre', longitude: 'nombre', precisionM: 'nombre', le: 'texte' },
  regles: { nom: 'texte', evenement: 'texte', conditions: 'tableau', action: 'texte', poids: 'tableau', active: 'booleen' },
  parametres: { valeur: 'quelconque' },
};

function conforme(valeur: unknown, regle: Regle): boolean {
  if (typeof regle === 'object') return regle.parmi.includes(valeur as string | null);
  switch (regle) {
    case 'texte':
      return typeof valeur === 'string';
    case 'texte?':
      return valeur === null || typeof valeur === 'string';
    case 'nombre':
      return typeof valeur === 'number' && Number.isFinite(valeur);
    case 'entier':
      return Number.isInteger(valeur);
    case 'booleen':
      return typeof valeur === 'boolean';
    case 'tableau':
      return Array.isArray(valeur);
    case 'objet':
      return typeof valeur === 'object' && valeur !== null && !Array.isArray(valeur);
    case 'quelconque':
      return valeur !== undefined;
  }
}

const ATTENDU: Record<Exclude<Regle, object>, string> = {
  texte: 'un texte',
  'texte?': 'un texte ou null',
  nombre: 'un nombre',
  entier: 'un nombre entier',
  booleen: 'true ou false',
  tableau: 'une liste',
  objet: 'un objet',
  quelconque: 'présent',
};

function attendu(regle: Regle): string {
  return typeof regle === 'object' ? `l'une des valeurs ${regle.parmi.map((v) => (v === null ? 'null' : `« ${v} »`)).join(', ')}` : ATTENDU[regle];
}

/** Vérifie un élément d'une collection ; lève RefusSauvegarde avec son emplacement. */
export function validerElement<K extends NomCollection>(nom: K, brut: unknown, ou: string): CollectionsDepot[K] {
  if (typeof brut !== 'object' || brut === null || Array.isArray(brut)) throw new RefusSauvegarde(`${ou} : un objet est attendu.`);
  const e = brut as Record<string, unknown>;
  if (typeof e['id'] !== 'string' || !e['id']) throw new RefusSauvegarde(`${ou} : « id » doit être un texte non vide.`);
  for (const [champ, regle] of Object.entries(CHAMPS[nom]) as [string, Regle][]) {
    if (!conforme(e[champ], regle)) throw new RefusSauvegarde(`${ou} : « ${champ} » doit être ${attendu(regle)}.`);
  }
  return e as unknown as CollectionsDepot[K];
}

/** Lit le texte d'un fichier de sauvegarde ; lève RefusSauvegarde (message lisible) s'il ne convient pas. */
export function lireSauvegarde(texte: string): Sauvegarde {
  let brut: unknown;
  try {
    brut = JSON.parse(texte);
  } catch {
    throw new RefusSauvegarde('Le fichier n’est pas du JSON valide.');
  }
  return validerSauvegarde(brut);
}

export function validerSauvegarde(brut: unknown): Sauvegarde {
  if (typeof brut !== 'object' || brut === null) throw new RefusSauvegarde('Le fichier ne contient pas une sauvegarde.');
  const s = brut as Record<string, unknown>;
  if (s['format'] !== FORMAT_SAUVEGARDE) {
    throw new RefusSauvegarde(`Ce n’est pas une sauvegarde de Révision·Contexte (format attendu : « ${FORMAT_SAUVEGARDE} »).`);
  }
  if (s['version'] !== VERSION_SAUVEGARDE) {
    throw new RefusSauvegarde(`Version de sauvegarde ${String(s['version'])} inconnue (attendue : ${VERSION_SAUVEGARDE}).`);
  }
  const collections = s['collections'];
  if (typeof collections !== 'object' || collections === null) throw new RefusSauvegarde('« collections » manquant.');
  const sortie = {} as Sauvegarde['collections'];
  for (const nom of NOMS_COLLECTIONS) {
    const liste = (collections as Record<string, unknown>)[nom] ?? [];
    if (!Array.isArray(liste)) throw new RefusSauvegarde(`« ${nom} » doit être une liste.`);
    const vus = new Set<string>();
    const elements = liste.map((e, i) => {
      const propre = validerElement(nom, e, `${nom}[${i}]`);
      if (vus.has(propre.id)) throw new RefusSauvegarde(`${nom}[${i}] : l'identifiant « ${propre.id} » est en double.`);
      vus.add(propre.id);
      return propre;
    });
    (sortie as Record<NomCollection, unknown[]>)[nom] = elements;
  }
  return {
    format: FORMAT_SAUVEGARDE,
    version: VERSION_SAUVEGARDE,
    exporteeLe: typeof s['exporteeLe'] === 'string' ? s['exporteeLe'] : '',
    collections: sortie,
  };
}
