/** Contrat du dépôt : collections, opérations, format de sauvegarde, erreurs (sans dépendance d'Angular). */

import type {
  CarteEnregistree,
  Enregistrement,
  EtatCarte,
  LieuEnregistreDepot,
  Parametre,
  ProfilEnregistre,
  RegleEnregistree,
  ResultatAnnales,
  ResultatQcm,
  SessionRevision,
} from '../modele';

/** Ce que contient chaque collection. */
export interface CollectionsDepot {
  profils: ProfilEnregistre;
  flashcards: CarteEnregistree;
  etatsCartes: EtatCarte;
  resultatsQcm: ResultatQcm;
  resultatsAnnales: ResultatAnnales;
  sessions: SessionRevision;
  lieux: LieuEnregistreDepot;
  regles: RegleEnregistree;
  parametres: Parametre;
}

export type NomCollection = keyof CollectionsDepot;

export const NOMS_COLLECTIONS = [
  'profils',
  'flashcards',
  'etatsCartes',
  'resultatsQcm',
  'resultatsAnnales',
  'sessions',
  'lieux',
  'regles',
  'parametres',
] as const satisfies readonly NomCollection[];

export type ContenuDepot = { [K in NomCollection]: CollectionsDepot[K][] };

/** /app et /admin : le vrai étudiant ; /demo : l'étudiant fictif des scénarios (données en mémoire, isolées). */
export type EspaceDonnees = 'etudiant' | 'demonstration';

export interface Collection<T extends Enregistrement> {
  /** Tous les éléments, triés par identifiant. */
  lister(): Promise<T[]>;
  /** null : absent. */
  lire(id: string): Promise<T | null>;
  /** Refusé (ErreurDepot « existe ») si l'identifiant est déjà pris. */
  ajouter(element: T): Promise<T>;
  /** Refusé (ErreurDepot « absent ») si l'élément n'existe pas. */
  modifier(element: T): Promise<T>;
  /** Ajoute ou remplace. */
  enregistrer(element: T): Promise<T>;
  /** Sans effet si l'élément n'existe pas. */
  supprimer(id: string): Promise<void>;
  /** Remplace tout le contenu de la collection, d'un seul coup. */
  remplacer(elements: T[]): Promise<void>;
}

export const FORMAT_SAUVEGARDE = 'revision-contexte.sauvegarde';
export const VERSION_SAUVEGARDE = 1;

/** Fichier d'export et d'import (« Sauvegarder mes données ») : toutes les collections. */
export interface Sauvegarde {
  format: typeof FORMAT_SAUVEGARDE;
  version: typeof VERSION_SAUVEGARDE;
  exporteeLe: string;
  collections: ContenuDepot;
}

export type CodeErreurDepot = 'existe' | 'absent' | 'indisponible';

export class ErreurDepot extends Error {
  constructor(
    readonly code: CodeErreurDepot,
    message: string,
  ) {
    super(message);
    this.name = 'ErreurDepot';
  }
}

