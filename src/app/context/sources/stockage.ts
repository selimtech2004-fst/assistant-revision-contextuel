/**
 * Stockage local du navigateur (localStorage) : réglages du panneau « Contexte » de /app, et anciennes clés de
 * l'étudiant (profil, lieux, règles, brouillon) relues une seule fois par donnees/initialisation.ts.
 * Rien ne quitte le navigateur (traitement 100 % local, TD 3). Remplaçable dans les tests.
 */

import { InjectionToken } from '@angular/core';

/** Ce dont l'application a besoin de localStorage. null : stockage indisponible (navigation privée stricte). */
export type Stockage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const STOCKAGE = new InjectionToken<Stockage | null>('stockage local', {
  providedIn: 'root',
  factory: () => {
    try {
      return typeof localStorage === 'undefined' ? null : localStorage;
    } catch {
      return null;
    }
  },
});

/** Lit une valeur JSON ; null si absente, illisible ou stockage indisponible. */
export function lireJson(stockage: Stockage | null, cle: string): unknown {
  try {
    const texte = stockage?.getItem(cle);
    return texte ? JSON.parse(texte) : null;
  } catch {
    return null;
  }
}

/** Écrit une valeur JSON ; ignore un stockage plein ou refusé (l'application continue sans mémoire). */
export function ecrireJson(stockage: Stockage | null, cle: string, valeur: unknown): void {
  try {
    stockage?.setItem(cle, JSON.stringify(valeur));
  } catch {
    // Stockage plein ou refusé : la valeur reste en mémoire pour cette visite.
  }
}

/** Efface une valeur ; ignore un stockage refusé. */
export function effacer(stockage: Stockage | null, cle: string): void {
  try {
    stockage?.removeItem(cle);
  } catch {
    // Stockage refusé : rien à effacer.
  }
}

/** Stockage en mémoire, pour les tests. */
export function stockageMemoire(initial: Record<string, string> = {}): Stockage & { contenu: Map<string, string> } {
  const contenu = new Map(Object.entries(initial));
  return {
    contenu,
    getItem: (cle) => contenu.get(cle) ?? null,
    setItem: (cle, valeur) => void contenu.set(cle, valeur),
    removeItem: (cle) => void contenu.delete(cle),
  };
}
