/** Flashcards (maquette EcranFlashcard) : fiche bristol qui se retourne, « Je sais » / « À revoir ». */

import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, output } from '@angular/core';

import { CatalogueActivites, ConfigurationInterface, EtapeAssistant } from '../../modele';
import { espaceSurCommande, toucheIgnoree } from '../clavier';
import { ContexteLateral, Raccourci } from '../contexte-lateral/contexte-lateral';
import { SeanceFlashcards } from '../flashcards/seance-flashcards';
import { Icone } from '../icone/icone';

@Component({
  selector: 'app-ecran-flashcard',
  imports: [Icone, ContexteLateral],
  templateUrl: './ecran-flashcard.html',
  styleUrls: ['./ecran-flashcard.css', '../deux-colonnes.css', '../panneau-lateral.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'clavier($event)' },
})
export class EcranFlashcard {
  protected readonly seance = inject(SeanceFlashcards);
  private readonly hote = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly configuration = input.required<ConfigurationInterface>();
  readonly catalogue = input<CatalogueActivites | null>(null);
  /** Contexte affiché dans le panneau latéral (ordinateur) ; null : pas de bloc Contexte. */
  readonly etape = input<EtapeAssistant | null>(null);
  readonly fermer = output<void>();

  protected readonly raccourcis: Raccourci[] = [
    { touches: ['Espace'], action: 'Retourner la carte' },
    { touches: ['←'], action: 'À revoir' },
    { touches: ['→'], action: 'Je sais' },
  ];
  protected readonly etatsTexte: Record<string, string> = { faite: 'sue', revoir: 'à revoir', courante: 'en cours', 'a-venir': 'à venir' };
  /** Panneau latéral : chaque carte sue, à revoir, en cours ou à venir. */
  protected readonly etats = computed(() =>
    this.seance.cartes().map((_, i) => {
      const r = this.seance.reponses()[i];
      if (r !== undefined) return r ? 'faite' : 'revoir';
      return i === this.seance.index() ? 'courante' : 'a-venir';
    }),
  );
  protected readonly restantes = computed(() => Math.max(0, this.seance.total() - this.seance.index()));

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

  /**
   * Sur tout le document : Espace retourne la fiche (sur un bouton, Espace l'active déjà : la fiche elle-même
   * se retourne, « Je sais » répond) ; flèches : à revoir / je sais.
   */
  protected clavier(e: KeyboardEvent): void {
    if (toucheIgnoree(e, this.hote.nativeElement) || !this.seance.carte()) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      this.seance.repondre(e.key === 'ArrowRight');
    } else if (e.key === ' ' && !espaceSurCommande(e)) {
      e.preventDefault();
      this.seance.retourner();
    }
  }

  /** Termine une phrase pour le lecteur d'écran, sans doubler la ponctuation (« Action.. »). */
  protected phrase(texte: string): string {
    return /[.!?…]$/.test(texte.trim()) ? texte.trim() : `${texte.trim()}.`;
  }
}
