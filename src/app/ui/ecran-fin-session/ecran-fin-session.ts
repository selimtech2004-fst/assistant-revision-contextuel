/**
 * Fin de session (maquette EcranFinSession, R6) : cours imminent, progression sauvegardée, reprise proposée,
 * et la frise « Votre trajet en N adaptations » tirée du déroulement réel.
 */

import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { EtapeAssistant, Proposition } from '../../modele';
import { SeanceFlashcards } from '../flashcards/seance-flashcards';
import { Icone } from '../icone/icone';
import { pucesContexte } from '../presentation';
import { AdaptationTrajet } from '../trajet';

@Component({
  selector: 'app-ecran-fin-session',
  imports: [Icone],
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
  /** La sauvegarde est déjà annoncée dans l'en-tête : on ne garde que la question. */
  protected readonly message = computed(() => this.proposition().message.replace(/^Progression sauvegardée automatiquement\.\s*/, ''));
  protected readonly titreTrajet = computed(() => {
    const n = this.trajet().length;
    return `Votre trajet en ${n} adaptation${n > 1 ? 's' : ''}`;
  });
  /** Cartes déjà vues pendant la séance. */
  protected readonly vues = computed(() => this.seance.su() + this.seance.aRevoir());
}
