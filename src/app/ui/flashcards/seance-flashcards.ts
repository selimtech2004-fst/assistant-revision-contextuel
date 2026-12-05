/** Séance de flashcards en cours (10 cartes) : carte courante, face visible, cartes sues et à revoir. */

import { Injectable, computed, inject, signal } from '@angular/core';

import { ChargeurDonnees } from '../../context/sources/chargeur-donnees';
import { Flashcard, PaquetFlashcards } from '../../modele';

/** R4 et le mode transport proposent une séance de 10 cartes. */
export const CARTES_PAR_SEANCE = 10;

@Injectable({ providedIn: 'root' })
export class SeanceFlashcards {
  private readonly chargeur = inject(ChargeurDonnees);
  private chargement: Promise<void> | null = null;

  private readonly _cartes = signal<Flashcard[]>([]);
  private readonly _index = signal(0);
  private readonly _retournee = signal(false);
  private readonly _reponses = signal<boolean[]>([]);

  readonly cartes = computed(() => this._cartes().slice(0, CARTES_PAR_SEANCE));
  readonly total = computed(() => this.cartes().length);
  readonly index = this._index.asReadonly();
  /** La réponse est visible. */
  readonly retournee = this._retournee.asReadonly();
  readonly carte = computed(() => this.cartes()[this._index()] ?? null);
  readonly su = computed(() => this._reponses().filter((x) => x).length);
  readonly aRevoir = computed(() => this._reponses().filter((x) => !x).length);
  /** Cartes à revoir, pour l'écran de fin. */
  readonly cartesARevoir = computed(() => this.cartes().filter((_, i) => this._reponses()[i] === false));
  readonly terminee = computed(() => this.total() > 0 && this._index() >= this.total());
  /** Une minute par carte restante. */
  readonly minutesRestantes = computed(() => Math.max(0, this.total() - this._index()));

  /** Charge le paquet au premier appel (les suivants ne relisent pas le fichier). */
  preparer(): Promise<void> {
    this.chargement ??= this.chargeur
      .flashcards()
      .then((paquet) => this.charger(paquet))
      .catch(() => {
        this.chargement = null;
      });
    return this.chargement;
  }

  charger(paquet: PaquetFlashcards): void {
    this._cartes.set(paquet.cartes);
    this.recommencer();
  }

  retourner(): void {
    if (this.carte()) this._retournee.update((x) => !x);
  }

  /** « Je sais » (true) ou « À revoir » (false) : passe à la carte suivante, côté question. */
  repondre(su: boolean): void {
    if (!this.carte()) return;
    this._reponses.update((r) => [...r, su]);
    this._index.update((i) => i + 1);
    this._retournee.set(false);
  }

  recommencer(): void {
    this._index.set(0);
    this._retournee.set(false);
    this._reponses.set([]);
  }
}
