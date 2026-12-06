/**
 * Quel dépôt pour quelle page.
 * - Par défaut (/app, /admin) : IndexedDB, base « revision-contexte » de ce navigateur ; en mémoire si le navigateur
 *   refuse IndexedDB. C'est ici qu'un futur `DepotApi` (même interface, fetch) prendrait la place.
 * - /demo : en mémoire, recréé depuis les JSON à chaque ouverture (demo/fournisseurs-demo.ts) : les données de /app n'y
 *   entrent pas, et la démonstration n'écrit rien dans celles de /app.
 */

import { inject } from '@angular/core';

import { ChargeurDonnees } from '../context/sources/chargeur-donnees';
import { STOCKAGE } from '../context/sources/stockage';
import type { Depot } from './depot';
import { DepotStockage } from './depot-stockage';
import { initialisationsDemonstration, initialisationsEtudiant } from './initialisation';
import { MoteurAvecSecours, MoteurMemoire, MoteurStockage } from './moteur';
import { MoteurIndexedDb } from './moteur-indexeddb';

/** IndexedDB du navigateur ; null s'il n'existe pas (tests, très vieux navigateur) ou s'il est interdit d'accès. */
export function fabriqueIndexedDb(): IDBFactory | null {
  try {
    return typeof indexedDB === 'undefined' ? null : indexedDB;
  } catch {
    return null;
  }
}

/** Dépôt de l'étudiant sur un moteur donné (à appeler dans un contexte d'injection ; les tests passent le leur). */
export function depotEtudiant(moteur: MoteurStockage): Depot {
  const initialisations = initialisationsEtudiant(inject(ChargeurDonnees), inject(STOCKAGE));
  return new DepotStockage(moteur, { espace: 'etudiant', initialisations });
}

/** Dépôt de l'étudiant dans ce navigateur (à appeler dans un contexte d'injection). */
export function depotDuNavigateur(): Depot {
  const fabrique = fabriqueIndexedDb();
  return depotEtudiant(fabrique ? new MoteurAvecSecours(new MoteurIndexedDb(fabrique)) : new MoteurMemoire());
}

/** Dépôt de /demo : en mémoire, l'étudiant fictif des scénarios. */
export function depotDeDemonstration(): Depot {
  return new DepotStockage(new MoteurMemoire(), {
    espace: 'demonstration',
    initialisations: initialisationsDemonstration(inject(ChargeurDonnees)),
  });
}
