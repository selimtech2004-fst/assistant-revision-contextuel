/**
 * Annales hors écran PC (téléphone, tablette, transport, soir) : l'épreuve commune (EpreuveAnnales). Sur téléphone,
 * en transport, ou quand le moteur propose la version courte, les sujets se composent en parties de 20 min au plus ;
 * les règles d'exclusion du moteur ne changent pas (la version courte dure 20 min). Même brouillon que sur PC.
 */

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { EtapeAssistant } from '../../modele';
import { DUREE_PARTIE_MIN } from '../annales/annales';
import { EpreuveAnnales } from '../annales/epreuve-annales/epreuve-annales';

@Component({
  selector: 'app-ecran-annales',
  imports: [EpreuveAnnales],
  template: `<app-epreuve-annales
    disposition="telephone"
    [titre]="titre()"
    [partieMax]="partieMax()"
    (fermer)="fermer.emit()"
    (voirProgres)="voirProgres.emit()"
  />`,
  styleUrls: ['../activite-commune.css', './ecran-annales.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranAnnales {
  readonly etape = input.required<EtapeAssistant>();
  readonly titre = input('Annales');
  /** Version courte proposée par le moteur (durée en min) ; null : sujet complet. */
  readonly dureeCourteMin = input<number | null>(null);
  readonly fermer = output<void>();
  readonly voirProgres = output<void>();

  /** Parties de 20 min au plus sur téléphone, en transport, ou quand le moteur propose la version courte. */
  protected readonly partieMax = computed(() => {
    const c = this.etape().configuration;
    const court = this.dureeCourteMin() !== null || c.terminal === 'mobile' || c.mode === 'transport';
    return court ? DUREE_PARTIE_MIN : null;
  });
}
