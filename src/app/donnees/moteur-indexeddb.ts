/**
 * Moteur IndexedDB : une base « revision-contexte », un magasin par collection (clé : `id`), plus le magasin
 * interne des initialisations. Chaque opération est une transaction ; `appliquer` en fait une seule pour tout
 * (import d'une sauvegarde, remplacement des règles) : tout passe, ou rien.
 */

import type { Enregistrement } from '../modele';
import { ErreurDepot, NOMS_COLLECTIONS } from './contrat';
import { MAGASIN_INITIALISATION, ModeEcriture, MoteurStockage, Operation } from './moteur';

export const NOM_BASE = 'revision-contexte';
/** À augmenter (avec une migration dans onupgradeneeded) si un magasin change. */
export const VERSION_BASE = 1;
export const MAGASINS: readonly string[] = [...NOMS_COLLECTIONS, MAGASIN_INITIALISATION];

/** Message d'une erreur ou d'une DOMException (qui n'hérite pas toujours d'Error). */
function messageDe(e: unknown): string {
  const message = (e as { message?: unknown } | null)?.message;
  return typeof message === 'string' && message ? message : String(e);
}

export class MoteurIndexedDb implements MoteurStockage {
  readonly persistant = true;
  private base: Promise<IDBDatabase> | null = null;

  constructor(
    private readonly fabrique: IDBFactory,
    private readonly nom = NOM_BASE,
  ) {}

  async ouvrir(): Promise<void> {
    await this.connexion();
  }

  lister(magasin: string): Promise<Enregistrement[]> {
    return this.executer<Enregistrement[]>([magasin], 'readonly', (t) => t.objectStore(magasin).getAll());
  }

  lire(magasin: string, id: string): Promise<Enregistrement | undefined> {
    return this.executer<Enregistrement | undefined>([magasin], 'readonly', (t) => t.objectStore(magasin).get(id));
  }

  async ecrire(magasin: string, element: Enregistrement, mode: ModeEcriture): Promise<void> {
    try {
      await this.executer([magasin], 'readwrite', (t) => {
        const m = t.objectStore(magasin);
        if (mode === 'ajout') m.add(element);
        else if (mode === 'remplacement') m.put(element);
        else {
          const avant = m.get(element.id);
          avant.onsuccess = () => (avant.result === undefined ? t.abort() : m.put(element));
        }
      });
    } catch (e) {
      if (mode === 'ajout' && (e as DOMException | null)?.name === 'ConstraintError') {
        throw new ErreurDepot('existe', `« ${element.id} » existe déjà dans ${magasin}.`);
      }
      if (mode === 'modification' && !(e as DOMException | null)?.name) {
        throw new ErreurDepot('absent', `« ${element.id} » est absent de ${magasin}.`);
      }
      throw e;
    }
  }

  async supprimer(magasin: string, id: string): Promise<void> {
    await this.executer([magasin], 'readwrite', (t) => void t.objectStore(magasin).delete(id));
  }

  async appliquer(operations: Operation[]): Promise<void> {
    if (!operations.length) return;
    const magasins = [...new Set(operations.map((o) => o.magasin))];
    await this.executer(magasins, 'readwrite', (t) => {
      for (const op of operations) {
        if (op.type === 'vider') t.objectStore(op.magasin).clear();
        else t.objectStore(op.magasin).put(op.element);
      }
    });
  }

  /** Ouvre la base une fois ; la crée (ou ajoute les magasins manquants) au premier lancement. */
  private connexion(): Promise<IDBDatabase> {
    this.base ??= new Promise<IDBDatabase>((resolu, rejete) => {
      const demande = this.fabrique.open(this.nom, VERSION_BASE);
      demande.onupgradeneeded = () => {
        const base = demande.result;
        for (const m of MAGASINS) if (!base.objectStoreNames.contains(m)) base.createObjectStore(m, { keyPath: 'id' });
      };
      demande.onsuccess = () => {
        const base = demande.result;
        // Une version plus récente s'ouvre dans un autre onglet : on lui laisse la place, on rouvrira au besoin.
        base.onversionchange = () => {
          base.close();
          this.base = null;
        };
        resolu(base);
      };
      demande.onerror = () => rejete(demande.error ?? new Error('IndexedDB a refusé d’ouvrir la base.'));
      demande.onblocked = () => rejete(new Error('Base bloquée par un autre onglet : fermez-le, puis rechargez la page.'));
    }).catch((e: unknown) => {
      this.base = null;
      throw new ErreurDepot('indisponible', `Base locale indisponible : ${messageDe(e)}`);
    });
    return this.base;
  }

  /** Une transaction ; résout avec le résultat de la demande renvoyée par `travail`, une fois la transaction finie. */
  private async executer<T>(
    magasins: string[],
    mode: IDBTransactionMode,
    travail: (t: IDBTransaction) => IDBRequest | void,
  ): Promise<T> {
    const base = await this.connexion();
    return new Promise<T>((resolu, rejete) => {
      const t = base.transaction(magasins, mode);
      let resultat: T | undefined;
      t.oncomplete = () => resolu(resultat as T);
      // Une demande en erreur (identifiant déjà pris) annule la transaction : onabort reçoit son erreur.
      t.onabort = () => rejete(t.error);
      try {
        const demande = travail(t);
        if (demande) demande.onsuccess = () => (resultat = demande.result as T);
      } catch (e) {
        // Refus immédiat (élément sans identifiant, valeur non clonable) : rien de ce qui précède n'est gardé.
        t.onabort = () => rejete(e);
        t.abort();
      }
    });
  }
}
