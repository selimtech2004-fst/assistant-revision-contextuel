/**
 * Annales chronométrées (PC et téléphone) : question en cours, réponses et brouillon gardé dans la base locale
 * (dépôt, réglage « brouillon-annales »), chronomètre de l'épreuve. Le brouillon survit au rechargement dans /app
 * (en mémoire dans /demo) ; le chronomètre repart à chaque nouvelle session.
 */

import { Injectable, computed, inject, signal } from '@angular/core';

import { HorlogeApplication } from '../../context/horloge-application';
import { Depot } from '../../donnees/depot';
import { PARAMETRES } from '../../donnees/initialisation';
import { ajouterSecondes } from './annales';

/** Ce qui est gardé dans la base. */
export interface BrouillonAnnales {
  /** Numéro de la question affichée. */
  question: number;
  /** Réponse par numéro de question. */
  reponses: Record<string, string>;
  /** Heure de l'épreuve au dernier enregistrement (« 14:47 »). */
  enregistreA: string | null;
}

export function validerBrouillon(brut: unknown): BrouillonAnnales | null {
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
  private readonly depot = inject(Depot);
  /** L'horloge de l'application (simulée et accélérée dans /demo et dans le panneau Contexte). */
  private readonly horlogeApp = inject(HorlogeApplication);

  private readonly _question = signal(1);
  private readonly _reponses = signal<Record<string, string>>({});
  private readonly _enregistreA = signal<string | null>(null);
  private readonly _modifie = signal(false);
  /** Lecture du brouillon dans la base, lancée à la création. */
  readonly chargement: Promise<void>;
  /** Début de l'épreuve : instant réel et heure du contexte à cet instant (horloge du scénario ou réelle). */
  private readonly _debut = signal<{ ms: number; heure: string } | null>(null);

  /** Numéro de la question affichée. */
  readonly question = this._question.asReadonly();
  readonly reponses = this._reponses.asReadonly();
  readonly enregistreA = this._enregistreA.asReadonly();
  /** Des changements attendent l'enregistrement automatique (ou Ctrl+S). */
  readonly modifie = this._modifie.asReadonly();
  readonly demarree = computed(() => this._debut() !== null);

  constructor() {
    this.chargement = this.lire(false);
  }

  /** Relit le brouillon après un import ou un effacement (il remplace la saisie en cours). */
  recharger(): Promise<void> {
    return this.lire(true);
  }

  /** À la création, une saisie commencée pendant la lecture n'est pas écrasée. */
  private async lire(remplacer: boolean): Promise<void> {
    try {
      const brouillon = validerBrouillon((await this.depot.parametres.lire(PARAMETRES.brouillonAnnales))?.valeur);
      if (this._modifie() && !remplacer) return;
      this._modifie.set(false);
      this._question.set(brouillon?.question ?? 1);
      this._reponses.set(brouillon?.reponses ?? {});
      this._enregistreA.set(brouillon?.enregistreA ?? null);
    } catch {
      // Base indisponible : brouillon vide pour cette visite.
    }
  }

  /** Lance le chronomètre (une seule fois par session). */
  demarrer(heureContexte: string): void {
    if (!this._debut()) this._debut.set({ ms: this.horlogeApp.maintenant().getTime(), heure: heureContexte });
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

  /** Enregistre le brouillon dans la base, à l'heure de l'épreuve `heure` (l'écriture suit). */
  enregistrer(heure: string): Promise<void> {
    const reponses = Object.fromEntries(Object.entries(this._reponses()).filter(([, v]) => v.trim()));
    const valeur: BrouillonAnnales = { question: this._question(), reponses, enregistreA: heure };
    this._enregistreA.set(heure);
    this._modifie.set(false);
    return this.depot.parametres.enregistrer({ id: PARAMETRES.brouillonAnnales, valeur }).then(
      () => undefined,
      () => undefined,
    );
  }
}
