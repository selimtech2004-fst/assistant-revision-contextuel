/**
 * Moteur de stockage sous le dépôt : quelques opérations élémentaires sur des magasins nommés.
 * `MoteurIndexedDb` (moteur-indexeddb.ts) pour le navigateur, `MoteurMemoire` ici pour /demo et les tests.
 */

import type { Enregistrement } from '../modele';
import { ErreurDepot } from './contrat';

/** Magasin interne : une ligne par collection déjà initialisée (date). */
export const MAGASIN_INITIALISATION = 'initialisation';

/** `ajout` : refusé si l'identifiant existe ; `modification` : refusé s'il n'existe pas ; `remplacement` : ajoute ou remplace. */
export type ModeEcriture = 'ajout' | 'modification' | 'remplacement';

export type Operation = { type: 'vider'; magasin: string } | { type: 'ecrire'; magasin: string; element: Enregistrement };

export interface MoteurStockage {
  /** Vrai : les données restent d'une visite à l'autre. */
  readonly persistant: boolean;
  ouvrir(): Promise<void>;
  /** Triés par identifiant. */
  lister(magasin: string): Promise<Enregistrement[]>;
  lire(magasin: string, id: string): Promise<Enregistrement | undefined>;
  ecrire(magasin: string, element: Enregistrement, mode: ModeEcriture): Promise<void>;
  supprimer(magasin: string, id: string): Promise<void>;
  /** Applique toutes les opérations, ou aucune (une seule transaction). */
  appliquer(operations: Operation[]): Promise<void>;
}

/** Copie indépendante et sérialisable en JSON (ce que l'export écrira). */
export function copie<T>(valeur: T): T {
  return JSON.parse(JSON.stringify(valeur)) as T;
}

export function parIdentifiant(a: Enregistrement, b: Enregistrement): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export class MoteurMemoire implements MoteurStockage {
  readonly persistant = false;
  private magasins = new Map<string, Map<string, Enregistrement>>();

  async ouvrir(): Promise<void> {
    // Rien à ouvrir.
  }

  async lister(magasin: string): Promise<Enregistrement[]> {
    return [...this.magasin(magasin).values()].sort(parIdentifiant).map(copie);
  }

  async lire(magasin: string, id: string): Promise<Enregistrement | undefined> {
    const e = this.magasin(magasin).get(id);
    return e ? copie(e) : undefined;
  }

  async ecrire(magasin: string, element: Enregistrement, mode: ModeEcriture): Promise<void> {
    const m = this.magasin(magasin);
    if (mode === 'ajout' && m.has(element.id)) throw new ErreurDepot('existe', `« ${element.id} » existe déjà dans ${magasin}.`);
    if (mode === 'modification' && !m.has(element.id)) throw new ErreurDepot('absent', `« ${element.id} » est absent de ${magasin}.`);
    m.set(element.id, copie(element));
  }

  async supprimer(magasin: string, id: string): Promise<void> {
    this.magasin(magasin).delete(id);
  }

  async appliquer(operations: Operation[]): Promise<void> {
    const suite = new Map([...this.magasins].map(([nom, m]) => [nom, new Map(m)]));
    for (const op of operations) {
      if (!suite.has(op.magasin)) suite.set(op.magasin, new Map());
      const m = suite.get(op.magasin)!;
      if (op.type === 'vider') m.clear();
      else m.set(op.element.id, copie(op.element));
    }
    this.magasins = suite;
  }

  private magasin(nom: string): Map<string, Enregistrement> {
    let m = this.magasins.get(nom);
    if (!m) this.magasins.set(nom, (m = new Map()));
    return m;
  }
}

/**
 * IndexedDB si le navigateur l'ouvre, sinon la mémoire (navigation privée stricte, stockage refusé) :
 * l'application marche, mais les données ne durent que le temps de la visite (`persistant` le dit).
 */
export class MoteurAvecSecours implements MoteurStockage {
  private actif: MoteurStockage;
  private ouverture: Promise<void> | null = null;

  constructor(
    private readonly principal: MoteurStockage,
    private readonly secours: MoteurStockage = new MoteurMemoire(),
  ) {
    this.actif = principal;
  }

  get persistant(): boolean {
    return this.actif.persistant;
  }

  ouvrir(): Promise<void> {
    this.ouverture ??= this.principal.ouvrir().catch(async () => {
      this.actif = this.secours;
      await this.secours.ouvrir();
    });
    return this.ouverture;
  }

  async lister(magasin: string): Promise<Enregistrement[]> {
    await this.ouvrir();
    return this.actif.lister(magasin);
  }

  async lire(magasin: string, id: string): Promise<Enregistrement | undefined> {
    await this.ouvrir();
    return this.actif.lire(magasin, id);
  }

  async ecrire(magasin: string, element: Enregistrement, mode: ModeEcriture): Promise<void> {
    await this.ouvrir();
    return this.actif.ecrire(magasin, element, mode);
  }

  async supprimer(magasin: string, id: string): Promise<void> {
    await this.ouvrir();
    return this.actif.supprimer(magasin, id);
  }

  async appliquer(operations: Operation[]): Promise<void> {
    await this.ouvrir();
    return this.actif.appliquer(operations);
  }
}
