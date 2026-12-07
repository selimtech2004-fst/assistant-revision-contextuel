/**
 * Position de reprise de chaque vidéo, gardée dans la base locale (dépôt, collection « parametres », une ligne
 * « video:<id> » par vidéo) : exportée et importée avec le reste. Une vidéo vue jusqu'au bout repart du début et
 * reste marquée « vue ». /demo a sa propre instance (FOURNISSEURS_DEMONSTRATION), sur son dépôt en mémoire.
 */

import { Injectable, inject, signal } from '@angular/core';

import { HorlogeApplication } from '../../context/horloge-application';
import { Depot } from '../../donnees/depot';
import { horodatage } from '../../donnees/depot-stockage';

export const PREFIXE_POSITION = 'video:';
/** En deçà, la vidéo repart du début (rien à reprendre). */
export const REPRISE_MIN_S = 5;
/** À moins de 3 s de la fin : vue en entier. */
export const FIN_S = 3;

export interface PositionVideo {
  secondes: number;
  dureeS: number;
  vue: boolean;
  le: string;
}

function validerPosition(brut: unknown): PositionVideo | null {
  if (typeof brut !== 'object' || brut === null) return null;
  const p = brut as Record<string, unknown>;
  const nombre = (x: unknown) => typeof x === 'number' && Number.isFinite(x) && x >= 0;
  return nombre(p['secondes']) && nombre(p['dureeS']) && typeof p['vue'] === 'boolean' && typeof p['le'] === 'string'
    ? { secondes: p['secondes'] as number, dureeS: p['dureeS'] as number, vue: p['vue'] as boolean, le: p['le'] as string }
    : null;
}

/** Où reprendre : null si la vidéo est à peine commencée ou finie. */
export function reprise(p: PositionVideo | null | undefined): number | null {
  if (!p || p.secondes < REPRISE_MIN_S || (p.dureeS > 0 && p.secondes > p.dureeS - FIN_S)) return null;
  return p.secondes;
}

@Injectable({ providedIn: 'root' })
export class PositionsVideo {
  private readonly depot = inject(Depot);
  private readonly horloge = inject(HorlogeApplication);
  private readonly _positions = signal<Record<string, PositionVideo>>({});
  private chargement: Promise<void> | null = null;

  readonly positions = this._positions.asReadonly();

  /** Lit les positions une fois (`recharger` après un import ou un effacement). */
  charger(): Promise<void> {
    this.chargement ??= this.depot.parametres
      .lister()
      .then((liste) => {
        const positions: Record<string, PositionVideo> = {};
        for (const { id, valeur } of liste) {
          const p = id.startsWith(PREFIXE_POSITION) ? validerPosition(valeur) : null;
          if (p) positions[id.slice(PREFIXE_POSITION.length)] = p;
        }
        this._positions.set(positions);
      })
      .catch(() => {
        this.chargement = null;
      });
    return this.chargement;
  }

  recharger(): Promise<void> {
    this.chargement = null;
    return this.charger();
  }

  /** Enregistre où en est la lecture ; près de la fin : vue en entier, reprise au début. */
  enregistrer(video: string, secondes: number, dureeS: number): Promise<void> {
    if (!Number.isFinite(secondes) || secondes < 0) return Promise.resolve();
    const duree = Number.isFinite(dureeS) && dureeS > 0 ? dureeS : 0;
    const finie = duree > 0 && secondes >= duree - FIN_S;
    const avant = this._positions()[video];
    const p: PositionVideo = {
      secondes: finie ? 0 : Math.round(secondes * 10) / 10,
      dureeS: Math.round(duree * 10) / 10,
      vue: finie || (avant?.vue ?? false),
      le: horodatage(this.horloge.maintenant()),
    };
    this._positions.update((x) => ({ ...x, [video]: p }));
    // Base refusée : la position reste connue pendant cette visite.
    return this.depot.parametres.enregistrer({ id: PREFIXE_POSITION + video, valeur: p }).then(
      () => undefined,
      () => undefined,
    );
  }
}
