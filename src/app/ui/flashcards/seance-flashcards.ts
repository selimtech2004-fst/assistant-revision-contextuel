/**
 * Séance de flashcards en cours (10 cartes) : carte courante, face visible, cartes sues et à revoir.
 * Les cartes viennent du dépôt (SuiviRevision) : celles du cours et celles de l'étudiant (« Mes flashcards »).
 * Ordre (progres.ts, ordreDeSeance) : à revoir, puis jamais vues (les siennes d'abord), puis sues ; figé au début
 * de la séance. Chaque réponse est enregistrée ; la séance finie rejoint l'historique.
 */

import { Injectable, computed, inject, signal } from '@angular/core';

import { CarteEnregistree } from '../../modele';
import { HorlogeApplication } from '../../context/horloge-application';
import { ordreDeSeance } from '../suivi/progres';
import { SuiviRevision } from '../suivi/suivi-revision';

/** R4 et le mode transport proposent une séance de 10 cartes. */
export const CARTES_PAR_SEANCE = 10;

@Injectable({ providedIn: 'root' })
export class SeanceFlashcards {
  private readonly suivi = inject(SuiviRevision);
  /** L'horloge de l'application (simulée et accélérée dans /demo et dans le panneau Contexte). */
  private readonly horlogeApp = inject(HorlogeApplication);
  private chargement: Promise<void> | null = null;
  private debut: Date | null = null;

  private readonly _cartes = signal<CarteEnregistree[]>([]);
  private readonly _index = signal(0);
  private readonly _retournee = signal(false);
  private readonly _reponses = signal<boolean[]>([]);

  readonly cartes = this._cartes.asReadonly();
  readonly total = computed(() => this.cartes().length);
  readonly index = this._index.asReadonly();
  /** La réponse est visible. */
  readonly retournee = this._retournee.asReadonly();
  /** Réponse donnée à chaque carte déjà jouée (true : je sais). */
  readonly reponses = this._reponses.asReadonly();
  readonly carte = computed(() => this.cartes()[this._index()] ?? null);
  readonly su = computed(() => this._reponses().filter((x) => x).length);
  readonly aRevoir = computed(() => this._reponses().filter((x) => !x).length);
  /** Cartes à revoir, pour l'écran de fin. */
  readonly cartesARevoir = computed(() => this.cartes().filter((_, i) => this._reponses()[i] === false));
  readonly terminee = computed(() => this.total() > 0 && this._index() >= this.total());
  /** Une minute par carte restante. */
  readonly minutesRestantes = computed(() => Math.max(0, this.total() - this._index()));

  /** Lit les cartes au premier appel et compose la séance (les appels suivants ne relisent pas la base). */
  preparer(): Promise<void> {
    this.chargement ??= this.suivi
      .charger()
      .then(() => {
        if (!this._cartes().length) this.recommencer();
      })
      .catch(() => {
        this.chargement = null;
      });
    return this.chargement;
  }

  retourner(): void {
    if (this.carte()) this._retournee.update((x) => !x);
  }

  /** « Je sais » (true) ou « À revoir » (false) : passe à la carte suivante, côté question. */
  repondre(su: boolean): void {
    const carte = this.carte();
    if (!carte) return;
    this.debut ??= this.horlogeApp.maintenant();
    this._reponses.update((r) => [...r, su]);
    this._index.update((i) => i + 1);
    this._retournee.set(false);
    void this.suivi.repondreCarte(carte.id, su);
    if (this.terminee()) void this.suivi.terminerCartes(this.su(), this.total(), this.debut);
  }

  /** Nouvelle séance : 10 cartes (ou `taille`) choisies d'après les dernières réponses. */
  recommencer(taille = CARTES_PAR_SEANCE): void {
    this._cartes.set(ordreDeSeance(this.suivi.cartes(), this.suivi.etats()).slice(0, taille));
    this._index.set(0);
    this._retournee.set(false);
    this._reponses.set([]);
    this.debut = null;
  }

  /** Micro-activité d'une minute (« Rien ne tient dans le temps restant ») : une seule carte, la plus utile. */
  async micro(): Promise<void> {
    await this.preparer();
    this.recommencer(1);
  }

  /** La séance telle qu'elle est (rappel « Me le rappeler plus tard ») : cartes, carte courante, réponses. */
  instantane(): { cartes: string[]; index: number; reponses: boolean[] } {
    return { cartes: this._cartes().map((c) => c.id), index: this._index(), reponses: [...this._reponses()] };
  }

  /**
   * Reprise d'un rappel : la même séance, à la même carte (cartes supprimées depuis : écartées). Rien ne reste
   * (cartes effacées, import) : une nouvelle séance.
   */
  async reprendre(etat: { cartes: string[]; index: number; reponses: boolean[] }): Promise<void> {
    await this.preparer();
    const parId = new Map(this.suivi.cartes().map((c) => [c.id, c]));
    const gardees = etat.cartes.flatMap((id, i) => {
      const carte = parId.get(id);
      return carte ? [{ carte, i }] : [];
    });
    if (!gardees.length) {
      this.recommencer();
      return;
    }
    const index = gardees.filter((g) => g.i < etat.index).length;
    this._cartes.set(gardees.map((g) => g.carte));
    this._reponses.set(gardees.filter((g) => g.i < etat.index).map((g) => etat.reponses[g.i] ?? true));
    this._index.set(index);
    this._retournee.set(false);
    this.debut = null;
  }

  /** Cartes changées (ajoutée, modifiée, supprimée, import) : une séance pas encore commencée est recomposée. */
  actualiser(): void {
    if (this._index() === 0 || this.terminee()) this.recommencer();
  }
}
