/**
 * Une seule horloge pour toute l'application : celle de la source qui alimente le contexte.
 * - /demo : le lecteur de scénario (heure de la frise, qui défile en accéléré pendant la lecture) ;
 * - /app : le navigateur (heure réelle, ou réglée et accélérée ×10, ×60 dans le panneau Contexte).
 * Le moteur, l'écran, les chronomètres (annales, QCM, résumé) et les dates des séances lisent tous cette heure.
 */

import { Injectable, inject } from '@angular/core';

import { NAVIGATEUR } from './sources/navigateur';

/** Ce qu'une source doit savoir faire pour servir d'horloge. */
export interface SourceHorloge {
  /** `aujourdhui` : date du système, pour une source qui n'a qu'une heure (scénario). */
  maintenant?(aujourdhui?: Date): Date;
}

@Injectable({ providedIn: 'root' })
export class HorlogeApplication {
  private readonly navigateur = inject(NAVIGATEUR);
  private source: SourceHorloge | null = null;

  /** Branchée par AdaptationService avec la source du contexte ; sans source, l'heure du système. */
  brancher(source: SourceHorloge | null): void {
    this.source = source;
  }

  maintenant(): Date {
    const systeme = this.navigateur.maintenant();
    return this.source?.maintenant?.(systeme) ?? systeme;
  }
}
