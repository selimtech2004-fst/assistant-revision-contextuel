/**
 * Dépôt sur un moteur de stockage (IndexedDB ou mémoire).
 * Chaque collection est initialisée au premier accès, une seule fois (magasin interne « initialisation ») :
 * par exemple les flashcards depuis flashcards.json. Une initialisation qui échoue (fichier injoignable) sera
 * retentée au prochain accès.
 */

import type { Enregistrement } from '../modele';
import type { Depot } from './depot';
import {
  Collection,
  CollectionsDepot,
  ContenuDepot,
  EspaceDonnees,
  FORMAT_SAUVEGARDE,
  NOMS_COLLECTIONS,
  NomCollection,
  Sauvegarde,
  VERSION_SAUVEGARDE,
} from './contrat';
import { MAGASIN_INITIALISATION, MoteurStockage, Operation, copie } from './moteur';

/** Contenu de départ de chaque collection (absent : collection vide). */
export type Initialisations = { [K in NomCollection]?: () => Promise<CollectionsDepot[K][]> };

export interface OptionsDepot {
  espace: EspaceDonnees;
  initialisations?: Initialisations;
  /** Date et heure locales, pour marquer les initialisations et l'export. */
  maintenant?: () => Date;
}

const deux = (n: number) => String(n).padStart(2, '0');

/** « 2026-12-06T08:42:10 », heure locale. */
export function horodatage(d: Date): string {
  return (
    `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}` +
    `T${deux(d.getHours())}:${deux(d.getMinutes())}:${deux(d.getSeconds())}`
  );
}

export class DepotStockage implements Depot {
  readonly espace: EspaceDonnees;

  readonly profils = this.collection('profils');
  readonly flashcards = this.collection('flashcards');
  readonly etatsCartes = this.collection('etatsCartes');
  readonly resultatsQcm = this.collection('resultatsQcm');
  readonly resultatsAnnales = this.collection('resultatsAnnales');
  readonly sessions = this.collection('sessions');
  readonly lieux = this.collection('lieux');
  readonly regles = this.collection('regles');
  readonly parametres = this.collection('parametres');

  private ouverture: Promise<void> | null = null;
  private readonly preparations = new Map<NomCollection, Promise<void>>();
  private readonly initialisations: Initialisations;
  private readonly maintenant: () => Date;

  constructor(
    private readonly moteur: MoteurStockage,
    options: OptionsDepot,
  ) {
    this.espace = options.espace;
    this.initialisations = options.initialisations ?? {};
    this.maintenant = options.maintenant ?? (() => new Date());
  }

  get persistant(): boolean {
    return this.moteur.persistant;
  }

  ouvrir(): Promise<void> {
    this.ouverture ??= this.moteur.ouvrir().catch((e: unknown) => {
      this.ouverture = null;
      throw e;
    });
    return this.ouverture;
  }

  async exporter(): Promise<Sauvegarde> {
    await Promise.all(NOMS_COLLECTIONS.map((nom) => this.preparer(nom)));
    const listes = await Promise.all(NOMS_COLLECTIONS.map((nom) => this.moteur.lister(nom)));
    const collections = Object.fromEntries(NOMS_COLLECTIONS.map((nom, i) => [nom, listes[i]])) as ContenuDepot;
    return { format: FORMAT_SAUVEGARDE, version: VERSION_SAUVEGARDE, exporteeLe: horodatage(this.maintenant()), collections };
  }

  async importer(sauvegarde: Sauvegarde): Promise<void> {
    await this.ouvrir();
    const le = horodatage(this.maintenant());
    const operations: Operation[] = [{ type: 'vider', magasin: MAGASIN_INITIALISATION }];
    for (const nom of NOMS_COLLECTIONS) {
      operations.push({ type: 'vider', magasin: nom });
      for (const element of sauvegarde.collections[nom] ?? []) operations.push({ type: 'ecrire', magasin: nom, element: copie(element) });
      // Les données importées font foi : pas de nouvelle initialisation depuis les JSON.
      operations.push({ type: 'ecrire', magasin: MAGASIN_INITIALISATION, element: { id: nom, le } as Enregistrement });
    }
    await this.moteur.appliquer(operations);
    for (const nom of NOMS_COLLECTIONS) this.preparations.set(nom, Promise.resolve());
  }

  async effacerTout(): Promise<void> {
    await this.ouvrir();
    await this.moteur.appliquer(
      [MAGASIN_INITIALISATION, ...NOMS_COLLECTIONS].map((magasin): Operation => ({ type: 'vider', magasin })),
    );
    this.preparations.clear();
  }

  private collection<K extends NomCollection>(nom: K): Collection<CollectionsDepot[K]> {
    type T = CollectionsDepot[K];
    const pret = () => this.preparer(nom);
    return {
      lister: async () => {
        await pret();
        return (await this.moteur.lister(nom)) as T[];
      },
      lire: async (id) => {
        await pret();
        return ((await this.moteur.lire(nom, id)) as T | undefined) ?? null;
      },
      ajouter: async (element) => {
        await pret();
        await this.moteur.ecrire(nom, copie(element), 'ajout');
        return element;
      },
      modifier: async (element) => {
        await pret();
        await this.moteur.ecrire(nom, copie(element), 'modification');
        return element;
      },
      enregistrer: async (element) => {
        await pret();
        await this.moteur.ecrire(nom, copie(element), 'remplacement');
        return element;
      },
      supprimer: async (id) => {
        await pret();
        await this.moteur.supprimer(nom, id);
      },
      remplacer: async (elements) => {
        await pret();
        await this.moteur.appliquer([
          { type: 'vider', magasin: nom },
          ...elements.map((e): Operation => ({ type: 'ecrire', magasin: nom, element: copie(e) })),
        ]);
      },
    };
  }

  /** Ouvre la base et initialise la collection au premier accès (contenu de départ + marque, d'un seul coup). */
  private preparer(nom: NomCollection): Promise<void> {
    let preparation = this.preparations.get(nom);
    if (!preparation) {
      preparation = (async () => {
        await this.ouvrir();
        if (await this.moteur.lire(MAGASIN_INITIALISATION, nom)) return;
        const depart = ((await this.initialisations[nom]?.()) ?? []) as Enregistrement[];
        await this.moteur.appliquer([
          ...depart.map((element): Operation => ({ type: 'ecrire', magasin: nom, element: copie(element) })),
          { type: 'ecrire', magasin: MAGASIN_INITIALISATION, element: { id: nom, le: horodatage(this.maintenant()) } as Enregistrement },
        ]);
      })().catch((e: unknown) => {
        this.preparations.delete(nom);
        throw e;
      });
      this.preparations.set(nom, preparation);
    }
    return preparation;
  }
}
