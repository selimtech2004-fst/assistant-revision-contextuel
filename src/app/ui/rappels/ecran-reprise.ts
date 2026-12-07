/**
 * « Reprendre » : ouvert par un clic sur la notification d'un rappel (ou sur le bandeau dans l'application).
 * Dit où l'on en était (« Flashcards · reprise à la carte 4 · 2 à revoir »), puis Reprendre (la séance à la même
 * carte, ou l'activité), Voir mes progrès, ou Plus tard.
 */

import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { HorlogeApplication } from '../../context/horloge-application';
import { Icone } from '../icone/icone';
import { Rappel, dateDe, texteQuand } from './rappels';

const TEXTES_CHOIX = {
  'apres-cours': 'après le cours',
  'avant-cours': 'avant votre prochain cours',
  heure: 'à l’heure choisie',
  'demain-matin': 'pour ce matin',
} as const;

@Component({
  selector: 'app-ecran-reprise',
  imports: [Icone],
  styleUrls: ['../feuille-commune.css', './ecran-reprise.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="entete" [class.seyes]="papier()" [class.sans-papier]="!papier()">
      <span class="mono date">RAPPEL · {{ heure() }}</span>
      <h1>On reprend&nbsp;?</h1>
      <p class="chapeau">Rappel demandé {{ quand() }}. Votre progression est sauvegardée.</p>
    </header>

    <div class="corps">
      <section class="carte" [class.bristol]="papier()" aria-labelledby="reprise-titre">
        <div class="carte-haut">
          <h2 class="rouge" id="reprise-titre">Là où vous étiez</h2>
          <span class="mono">{{ programme() }}</span>
        </div>
        <div class="carte-corps">
          <p class="quoi">{{ rappel().reprise.titre }}</p>
          <p class="mono position">{{ rappel().reprise.position }}</p>
          <button type="button" class="principal" (click)="reprendre.emit()">
            Reprendre<app-icone nom="fleche" [taille]="18" [trait]="2.2" />
          </button>
          <button type="button" class="contour" (click)="progres.emit()">
            <app-icone nom="progres" [taille]="18" />Voir mes progrès
          </button>
        </div>
      </section>
      <div class="boutons">
        <button type="button" class="contour" (click)="plusTard.emit()">Plus tard</button>
      </div>
    </div>
  `,
})
export class EcranReprise {
  private readonly horloge = inject(HorlogeApplication);

  readonly rappel = input.required<Rappel>();
  readonly papier = input(true);
  readonly reprendre = output<void>();
  readonly progres = output<void>();
  readonly plusTard = output<void>();

  protected readonly heure = computed(() => this.rappel().le.slice(11, 16));
  /** « après le cours », « à l'heure choisie » */
  protected readonly quand = computed(() => TEXTES_CHOIX[this.rappel().choix]);
  /** « programmé aujourd'hui à 08:58 » */
  protected readonly programme = computed(() => `programmé ${texteQuand(dateDe(this.rappel().cree), this.horloge.maintenant())}`);
}
