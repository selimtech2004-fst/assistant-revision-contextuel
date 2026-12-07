/**
 * Fin de session (maquette EcranFinSession, R6) : cours imminent, progression sauvegardée, reprise proposée,
 * et la frise « Votre trajet en N adaptations » tirée du déroulement réel (« Vos adaptations » sans trajet).
 */

import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { EtapeAssistant, Proposition } from '../../modele';
import { SeanceFlashcards } from '../flashcards/seance-flashcards';
import { pucesContexte } from '../presentation';
import { AdaptationTrajet } from '../trajet';

@Component({
  selector: 'app-ecran-fin-session',
  templateUrl: './ecran-fin-session.html',
  styleUrl: './ecran-fin-session.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranFinSession {
  protected readonly seance = inject(SeanceFlashcards);

  readonly etape = input.required<EtapeAssistant>();
  readonly proposition = input.required<Proposition>();
  /** Adaptations vécues depuis le début de la session (vide : la frise n'est pas affichée). */
  readonly trajet = input<AdaptationTrajet[]>([]);
  readonly accepter = output<void>();
  readonly refuser = output<void>();

  protected readonly puces = computed(() => pucesContexte(this.etape().contexte));
  protected readonly heure = computed(() => this.etape().contexte.heure.slice(0, 5));
  protected readonly cours = computed(() => {
    const c = this.etape().contexte.valeurs.prochainCours;
    return typeof c === 'string' ? c.slice(0, 5) : null;
  });
  protected readonly minutes = computed(() => {
    const m = this.etape().contexte.valeurs.minutesAvantCours;
    return typeof m === 'number' ? m : null;
  });
  /** « Session du trajet » si l'étudiant a voyagé (mode transport dans la frise). */
  protected readonly titreCarte = computed(() =>
    this.trajet().some((a) => a.ton === 'transport') ? 'Session du trajet' : 'Session de révision',
  );
  /** « 08:42 → 08:58 » : de la première adaptation à maintenant. */
  protected readonly periode = computed(() => {
    const debut = this.trajet()[0]?.heure;
    return debut && debut !== this.heure() ? `${debut} → ${this.heure()}` : this.heure();
  });
  /** « Votre trajet en 4 adaptations » après un trajet (mode transport) ; sinon « Vos adaptations ». */
  protected readonly titreTrajet = computed(() => {
    const n = this.trajet().length;
    if (!this.trajet().some((a) => a.ton === 'transport')) return 'Vos adaptations';
    return `Votre trajet en ${n} adaptation${n > 1 ? 's' : ''}`;
  });
  /** Cartes déjà vues pendant la séance. */
  protected readonly vues = computed(() => this.seance.su() + this.seance.aRevoir());
}
