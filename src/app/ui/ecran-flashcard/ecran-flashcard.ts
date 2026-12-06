/** Flashcards (maquette EcranFlashcard) : fiche bristol qui se retourne, « Je sais » / « À revoir ». */

import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { CatalogueActivites, ConfigurationInterface } from '../../modele';
import { SeanceFlashcards } from '../flashcards/seance-flashcards';
import { Icone } from '../icone/icone';

@Component({
  selector: 'app-ecran-flashcard',
  imports: [Icone],
  templateUrl: './ecran-flashcard.html',
  styleUrl: './ecran-flashcard.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(keydown)': 'clavier($event)' },
})
export class EcranFlashcard {
  protected readonly seance = inject(SeanceFlashcards);

  readonly configuration = input.required<ConfigurationInterface>();
  readonly catalogue = input<CatalogueActivites | null>(null);
  readonly fermer = output<void>();

  /** Une case par carte : faite, courante ou à venir. */
  protected readonly segments = computed(() =>
    this.seance.cartes().map((_, i) => (i < this.seance.index() ? 'faite' : i === this.seance.index() ? 'courante' : 'a-venir')),
  );
  /** « CH. 11 · ADAPTATION DYNAMIQUE » */
  protected readonly chapitre = computed(() => {
    const c = this.seance.carte();
    if (!c) return '';
    const titre = this.catalogue()?.chapitres.find((x) => x.numero === c.chapitre)?.titre;
    return `CH. ${c.chapitre}${titre ? ' · ' + titre : ''}`.toUpperCase();
  });

  constructor() {
    void this.seance.preparer();
  }

  /** Espace ou Entrée retourne la fiche (le bouton le fait déjà), flèches : à revoir / je sais. */
  protected clavier(e: KeyboardEvent): void {
    if (!this.seance.carte()) return;
    if (e.key === 'ArrowLeft') this.seance.repondre(false);
    else if (e.key === 'ArrowRight') this.seance.repondre(true);
  }

  /** Termine une phrase pour le lecteur d'écran, sans doubler la ponctuation (« Action.. »). */
  protected phrase(texte: string): string {
    return /[.!?…]$/.test(texte.trim()) ? texte.trim() : `${texte.trim()}.`;
  }
}
