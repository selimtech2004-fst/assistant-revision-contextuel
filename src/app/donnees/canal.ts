/**
 * Prévient les autres onglets du même navigateur qu'une donnée partagée a changé (BroadcastChannel) :
 * règles modifiées dans /admin → /demo et /app ouverts ailleurs les relisent aussitôt. Rien ne sort du navigateur.
 */

import { DestroyRef, Injectable, InjectionToken, inject } from '@angular/core';

export type SujetCanal = 'regles';

/** Ce dont l'application a besoin de BroadcastChannel (remplaçable dans les tests). */
export interface CanalDiffusion {
  postMessage(message: unknown): void;
  addEventListener(type: 'message', rappel: (e: MessageEvent) => void): void;
  removeEventListener(type: 'message', rappel: (e: MessageEvent) => void): void;
  close(): void;
}

export const NOM_CANAL = 'revision-contexte';

export const CANAL_DIFFUSION = new InjectionToken<CanalDiffusion | null>('canal entre onglets', {
  providedIn: 'root',
  factory: () => {
    try {
      return typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(NOM_CANAL);
    } catch {
      return null;
    }
  },
});

@Injectable({ providedIn: 'root' })
export class CanalDonnees {
  private readonly canal = inject(CANAL_DIFFUSION);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.canal?.close());
  }

  publier(sujet: SujetCanal): void {
    try {
      this.canal?.postMessage(sujet);
    } catch {
      // Canal fermé : les autres onglets verront le changement à leur prochaine ouverture.
    }
  }

  /** Rappel à chaque message `sujet` venu d'un autre onglet ; renvoie de quoi arrêter d'écouter. */
  ecouter(sujet: SujetCanal, rappel: () => void): () => void {
    const ecouteur = (e: MessageEvent) => {
      if (e.data === sujet) rappel();
    };
    this.canal?.addEventListener('message', ecouteur);
    return () => this.canal?.removeEventListener('message', ecouteur);
  }
}
