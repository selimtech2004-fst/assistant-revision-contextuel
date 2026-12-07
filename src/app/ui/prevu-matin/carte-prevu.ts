/**
 * Carte « Prévu hier soir : QCM rapide · 5 min · Commencer / Ignorer », en tête de l'accueil (téléphone et ordinateur)
 * à la première ouverture de jour après une proposition du mode soir. Rien si l'activité n'est pas dans le
 * catalogue de la matière en cours.
 */

import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { HorlogeApplication } from '../../context/horloge-application';
import { CatalogueActivites, EtapeAssistant } from '../../modele';
import { Icone } from '../icone/icone';
import { PrevuMatin, apresMinuit, prevuVisible } from './prevu-matin';

@Component({
  selector: 'app-carte-prevu',
  imports: [Icone],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (carte(); as c) {
      <section class="prevu" aria-labelledby="prevu-titre">
        <app-icone nom="coche" [taille]="20" />
        <div class="prevu-texte">
          <span class="mono etiquette">{{ c.quand }}</span>
          <h2 id="prevu-titre">{{ c.titre }} <span class="mono">{{ c.dureeMin }} min</span></h2>
        </div>
        <div class="prevu-boutons">
          <button type="button" class="plein" (click)="lancer(c.activite)">Commencer</button>
          <button type="button" class="contour" (click)="ignorer()">Ignorer</button>
        </div>
      </section>
    }
  `,
  styles: `
    .prevu {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px 12px;
      padding: 12px 14px;
      border: 1.5px solid var(--accent);
      border-radius: 10px;
      background: var(--surface-accent);
      color: var(--texte);
    }
    app-icone {
      color: var(--accent);
    }
    .prevu-texte {
      display: flex;
      flex: 1 1 160px;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .etiquette {
      color: var(--accent);
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }
    h2 {
      margin: 0;
      font-size: 17px;
      line-height: 1.25;
    }
    h2 .mono {
      color: var(--texte-doux);
      font-size: 13px;
      font-weight: 500;
    }
    .prevu-boutons {
      display: flex;
      flex: 1 1 auto;
      gap: 8px;
      justify-content: flex-end;
    }
    button {
      min-width: var(--cible-min);
      min-height: var(--cible-min);
      padding: 0 14px;
      border-radius: 8px;
      font-weight: 700;
    }
    .plein {
      border: 0;
      background: var(--accent);
      color: var(--sur-accent);
    }
    .contour {
      border: 1.5px solid var(--bordure);
      background: transparent;
      color: var(--texte);
    }
  `,
})
export class CartePrevu {
  private readonly service = inject(PrevuMatin);
  private readonly horloge = inject(HorlogeApplication);

  readonly etape = input.required<EtapeAssistant>();
  readonly catalogue = input<CatalogueActivites | null>(null);
  /** Ouvre la version courte de l'activité. */
  readonly commencer = output<string>();

  protected readonly carte = computed(() => {
    const p = this.service.prevu();
    this.etape();
    if (!p || !prevuVisible(p, this.horloge.maintenant())) return null;
    if (!this.catalogue()?.activites.some((a) => a.id === p.activite && a.versionCourte)) return null;
    return { ...p, quand: apresMinuit(p.le.slice(11, 16)) ? 'Prévu cette nuit' : 'Prévu hier soir' };
  });

  constructor() {
    void this.service.charger();
  }

  protected lancer(activite: string): void {
    this.commencer.emit(activite);
    void this.service.retirer();
  }

  protected ignorer(): void {
    void this.service.retirer();
  }
}
