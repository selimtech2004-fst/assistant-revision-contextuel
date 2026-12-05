/**
 * Annales chronométrées de l'écran PC : question en cours, réponses et brouillon gardé dans le navigateur (localStorage),
 * chronomètre de l'épreuve. Le brouillon survit au rechargement ; le chronomètre repart à chaque nouvelle session.
 */

import { Injectable, computed, inject, signal } from '@angular/core';

import { NAVIGATEUR } from '../../context/sources/navigateur';
import { STOCKAGE, ecrireJson, lireJson } from '../../context/sources/stockage';
import { ajouterSecondes } from './annales';

export const CLE_ANNALES = 'revision-contexte.annales';

/** Ce qui est gardé dans le navigateur. */
export interface BrouillonAnnales {
  /** Numéro de la question affichée. */
  question: number;
  /** Réponse par numéro de question. */
  reponses: Record<string, string>;
  /** Heure de l'épreuve au dernier enregistrement (« 14:47 »). */
  enregistreA: string | null;
}

function valider(brut: unknown): BrouillonAnnales | null {
  if (!brut || typeof brut !== 'object') return null;
  const b = brut as Partial<BrouillonAnnales>;
  const reponses: Record<string, string> = {};
  if (b.reponses && typeof b.reponses === 'object') {
    for (const [k, v] of Object.entries(b.reponses)) if (/^\d+$/.test(k) && typeof v === 'string') reponses[k] = v;
  }
  return {
    question: typeof b.question === 'number' && b.question >= 1 ? Math.floor(b.question) : 1,
    reponses,
    enregistreA: typeof b.enregistreA === 'string' && /^\d{2}:\d{2}$/.test(b.enregistreA) ? b.enregistreA : null,
  };
}

@Injectable({ providedIn: 'root' })
export class SessionAnnales {
  private readonly stockage = inject(STOCKAGE);
  private readonly navigateur = inject(NAVIGATEUR);

  private readonly initial = valider(lireJson(this.stockage, CLE_ANNALES));
  private readonly _question = signal(this.initial?.question ?? 1);
  private readonly _reponses = signal<Record<string, string>>(this.initial?.reponses ?? {});
  private readonly _enregistreA = signal<string | null>(this.initial?.enregistreA ?? null);
  private readonly _modifie = signal(false);
  /** Début de l'épreuve : instant réel et heure du contexte à cet instant (horloge du scénario ou réelle). */
  private readonly _debut = signal<{ ms: number; heure: string } | null>(null);

  /** Numéro de la question affichée. */
  readonly question = this._question.asReadonly();
  readonly reponses = this._reponses.asReadonly();
  readonly enregistreA = this._enregistreA.asReadonly();
  /** Des changements attendent l'enregistrement automatique (ou Ctrl+S). */
  readonly modifie = this._modifie.asReadonly();
  readonly demarree = computed(() => this._debut() !== null);

  /** Lance le chronomètre (une seule fois par session). */
  demarrer(heureContexte: string): void {
    if (!this._debut()) this._debut.set({ ms: this.navigateur.maintenant().getTime(), heure: heureContexte });
  }

  /** Nouvelle session (scénario rejoué, profil enregistré) : le chronomètre repart ; le brouillon reste. */
  reinitialiserChrono(): void {
    this._debut.set(null);
  }

  /** Secondes écoulées depuis le début de l'épreuve, à l'instant `maintenant`. */
  ecoulees(maintenant: Date): number {
    const d = this._debut();
    return d ? Math.max(0, (maintenant.getTime() - d.ms) / 1000) : 0;
  }

  /** Heure de l'épreuve : heure du contexte au départ + temps écoulé (14:00 + 47 min → « 14:47 »). */
  horloge(maintenant: Date): string {
    const d = this._debut();
    return d ? ajouterSecondes(d.heure, this.ecoulees(maintenant)) : ajouterSecondes('00:00', 0);
  }

  /** Va à la question `numero`, bornée aux questions du sujet. */
  aller(numero: number, numeros: readonly number[]): void {
    if (numeros.includes(numero)) this._question.set(numero);
  }

  suivante(numeros: readonly number[]): void {
    const i = numeros.indexOf(this._question());
    if (i >= 0 && i < numeros.length - 1) this._question.set(numeros[i + 1]);
    else if (i < 0 && numeros.length) this._question.set(numeros[0]);
  }

  precedente(numeros: readonly number[]): void {
    const i = numeros.indexOf(this._question());
    if (i > 0) this._question.set(numeros[i - 1]);
    else if (i < 0 && numeros.length) this._question.set(numeros[0]);
  }

  reponse(numero: number): string {
    return this._reponses()[numero] ?? '';
  }

  ecrire(numero: number, texte: string): void {
    this._reponses.update((r) => ({ ...r, [numero]: texte }));
    this._modifie.set(true);
  }

  /** Enregistre le brouillon dans le navigateur, à l'heure de l'épreuve `heure`. */
  enregistrer(heure: string): void {
    const reponses = Object.fromEntries(Object.entries(this._reponses()).filter(([, v]) => v.trim()));
    ecrireJson(this.stockage, CLE_ANNALES, { question: this._question(), reponses, enregistreA: heure } satisfies BrouillonAnnales);
    this._enregistreA.set(heure);
    this._modifie.set(false);
  }
}
