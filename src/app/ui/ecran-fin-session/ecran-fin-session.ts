/** Fin de session (maquette EcranFinSession, R6) : cours imminent, progression sauvegardée, reprise proposée. */

import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { EtapeAssistant, Proposition } from '../../modele';
import { SeanceFlashcards } from '../flashcards/seance-flashcards';
import { Icone } from '../icone/icone';
import { pucesContexte } from '../presentation';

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
  /** Cartes déjà vues pendant la séance. */
  protected readonly vues = computed(() => this.seance.su() + this.seance.aRevoir());
}
