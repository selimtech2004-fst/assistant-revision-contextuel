/**
 * Lecteur de scénario : rejoue la frise d'un scénario JSON.
 * Un état visible toutes les `intervalleS` secondes ; les mesures cachées qui le précèdent sont envoyées juste avant lui.
 * Sauter à un état rejoue tout depuis le début, pour que les durées et l'hystérésis restent exactes.
 */

import { Injectable, computed, signal } from '@angular/core';

import { Scenario } from '../../modele';
import { Auditeur, Diffuseur, SourceContexte } from './source';

@Injectable({ providedIn: 'root' })
export class LecteurScenario implements SourceContexte {
  private readonly diffuseur = new Diffuseur();
  private readonly _scenario = signal<Scenario | null>(null);
  private readonly _etat = signal(-1);
  private readonly _enLecture = signal(false);
  private readonly _attente = signal<string | null>(null);
  private minuterie: ReturnType<typeof setInterval> | null = null;
  /** Index (dans tous les échantillons) du dernier échantillon envoyé. */
  private dernierEmis = -1;
  private reprendreApresAttente = false;

  readonly scenario = this._scenario.asReadonly();
  /** États visibles de la frise. */
  readonly etats = computed(() => this._scenario()?.echantillons.filter((e) => !e.cachee) ?? []);
  /** Index de l'état visible courant, -1 avant le premier. */
  readonly etat = this._etat.asReadonly();
  readonly enLecture = this._enLecture.asReadonly();
  /** Message affiché quand la lecture attend une réponse de l'étudiant (ex. proposition R2). */
  readonly attente = this._attente.asReadonly();
  readonly termine = computed(() => this.etats().length > 0 && this._etat() >= this.etats().length - 1);

  abonner(auditeur: Auditeur): () => void {
    return this.diffuseur.abonner(auditeur);
  }

  charger(scenario: Scenario): void {
    this.arreterMinuterie();
    this._scenario.set(scenario);
    this._enLecture.set(false);
    this._attente.set(null);
    this.reprendreApresAttente = false;
    this.repartir();
  }

  /** Passe à l'état visible suivant. Renvoie false s'il n'y en a plus. */
  suivant(): boolean {
    const scenario = this.exiger();
    const prochain = this._etat() + 1;
    const etats = this.etats();
    if (prochain >= etats.length) return false;
    const cible = scenario.echantillons.indexOf(etats[prochain]);
    for (let i = this.dernierEmis + 1; i <= cible; i++) {
      this.diffuseur.emettre({ type: 'echantillon', echantillon: scenario.echantillons[i] });
    }
    this.dernierEmis = cible;
    this._etat.set(prochain);
    return true;
  }

  /** Saute à l'état visible `index` (borné) en rejouant depuis le début. Met la lecture en pause. */
  allerA(index: number): void {
    this.exiger();
    this.pause();
    this._attente.set(null);
    this.reprendreApresAttente = false;
    const cible = Math.max(0, Math.min(Math.trunc(index), this.etats().length - 1));
    this.repartir();
    while (this._etat() < cible && this.suivant());
  }

  /** Lance la lecture : affiche tout de suite le premier état si besoin, puis un état toutes les intervalleS secondes. */
  lecture(): void {
    const scenario = this.exiger();
    if (this._enLecture() || this._attente() !== null) return;
    if (this.termine()) this.allerA(0);
    else if (this._etat() < 0) this.suivant();
    if (this.termine()) return;
    this._enLecture.set(true);
    this.minuterie = setInterval(() => {
      if (!this.suivant() || this.termine()) this.pause();
    }, scenario.intervalleS * 1000);
  }

  pause(): void {
    this.arreterMinuterie();
    this._enLecture.set(false);
  }

  /** Suspend la lecture jusqu'à la réponse de l'étudiant, avec un message visible dans la console. */
  mettreEnAttente(message: string): void {
    this.reprendreApresAttente = this._enLecture() || this.reprendreApresAttente;
    this.pause();
    this._attente.set(message);
  }

  /** L'étudiant a répondu : on efface le message et on reprend la lecture si elle était en cours. */
  reprendre(): void {
    if (this._attente() === null) return;
    this._attente.set(null);
    if (this.reprendreApresAttente) {
      this.reprendreApresAttente = false;
      this.lecture();
    }
  }

  private repartir(): void {
    const scenario = this.exiger();
    this.dernierEmis = -1;
    this._etat.set(-1);
    this.diffuseur.emettre({ type: 'reinitialisation', appareil: scenario.appareil, preferences: scenario.preferences });
  }

  private arreterMinuterie(): void {
    if (this.minuterie !== null) clearInterval(this.minuterie);
    this.minuterie = null;
  }

  private exiger(): Scenario {
    const scenario = this._scenario();
    if (!scenario) throw new Error('Aucun scénario chargé.');
    return scenario;
  }
}
