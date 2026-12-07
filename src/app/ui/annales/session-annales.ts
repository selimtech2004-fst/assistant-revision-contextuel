/**
 * Annales (PC et téléphone) : épreuve en cours (sujet, partie), réponses, question affichée, chronomètre avec
 * pause, et brouillon gardé dans la base locale (réglage « brouillon-annales », un brouillon par sujet).
 * Le chronomètre suit l'horloge de l'application (simulée et accélérée dans /demo et le panneau Contexte) ;
 * le temps passé est enregistré, et l'épreuve reprend là où elle s'était arrêtée.
 */

import { Injectable, computed, inject, signal } from '@angular/core';

import { HorlogeApplication } from '../../context/horloge-application';
import { Depot } from '../../donnees/depot';
import { PARAMETRES } from '../../donnees/initialisation';

/** Brouillon d'un sujet : réponses partagées entre le sujet complet et ses parties. */
export interface BrouillonSujet {
  reponses: Record<string, string>;
  /** Question affichée (« 2b ») ; null : la première de l'épreuve. */
  question: string | null;
  /** Secondes passées, par épreuve : « complet », « p1 », « p2 »… */
  chronos: Record<string, number>;
  /** Heure de l'épreuve au dernier enregistrement (« 14:47 »). */
  enregistreA: string | null;
}

/** Ce qui est gardé dans la base. */
export interface BrouillonAnnales {
  version: 2;
  sujets: Record<string, BrouillonSujet>;
  /** Dernière épreuve ouverte, pour la proposer en premier. */
  dernier: { sujet: string; partie: number | null } | null;
}

export const BROUILLON_VIDE: BrouillonAnnales = { version: 2, sujets: {}, dernier: null };

/** « complet », « p2 » */
export const cleEpreuve = (partie: number | null) => (partie === null ? 'complet' : `p${partie}`);

function texte(record: unknown): Record<string, string> {
  const r: Record<string, string> = {};
  if (record && typeof record === 'object') for (const [k, v] of Object.entries(record)) if (typeof v === 'string') r[k] = v;
  return r;
}

/** Relit un brouillon enregistré ; un brouillon d'avant les sujets multiples (version 1) est laissé de côté. */
export function validerBrouillon(brut: unknown): BrouillonAnnales {
  if (!brut || typeof brut !== 'object' || (brut as { version?: unknown }).version !== 2) return { ...BROUILLON_VIDE, sujets: {} };
  const b = brut as Partial<BrouillonAnnales>;
  const sujets: Record<string, BrouillonSujet> = {};
  for (const [id, s] of Object.entries(b.sujets ?? {})) {
    if (!s || typeof s !== 'object') continue;
    const chronos: Record<string, number> = {};
    for (const [k, v] of Object.entries((s as BrouillonSujet).chronos ?? {})) if (typeof v === 'number' && v >= 0 && Number.isFinite(v)) chronos[k] = v;
    const q = (s as BrouillonSujet).question;
    const a = (s as BrouillonSujet).enregistreA;
    sujets[id] = {
      reponses: texte((s as BrouillonSujet).reponses),
      question: typeof q === 'string' ? q : null,
      chronos,
      enregistreA: typeof a === 'string' && /^\d{2}:\d{2}$/.test(a) ? a : null,
    };
  }
  const d = b.dernier;
  const dernier = d && typeof d.sujet === 'string' && (d.partie === null || typeof d.partie === 'number') ? { sujet: d.sujet, partie: d.partie } : null;
  return { version: 2, sujets, dernier };
}

@Injectable({ providedIn: 'root' })
export class SessionAnnales {
  private readonly depot = inject(Depot);
  /** L'horloge de l'application (simulée et accélérée dans /demo et dans le panneau Contexte). */
  private readonly horlogeApp = inject(HorlogeApplication);

  private readonly _brouillon = signal<BrouillonAnnales>({ ...BROUILLON_VIDE, sujets: {} });
  private readonly _epreuve = signal<{ sujet: string; partie: number | null } | null>(null);
  private readonly _modifie = signal(false);
  /** Temps déjà passé sur l'épreuve ouverte, hors segment en cours. */
  private readonly _accumule = signal(0);
  /** Segment en cours : instant de l'horloge de l'application au départ ; null : chronomètre arrêté. */
  private readonly _depart = signal<number | null>(null);
  /** Lecture du brouillon dans la base, lancée à la création. */
  readonly chargement: Promise<void>;

  /** Brouillons de tous les sujets (écran de choix : commencé, temps passé). */
  readonly brouillons = computed(() => this._brouillon().sujets);
  readonly dernier = computed(() => this._brouillon().dernier);
  /** Épreuve ouverte ; null : aucune (choix du sujet). */
  readonly epreuve = this._epreuve.asReadonly();
  private readonly courant = computed(() => {
    const e = this._epreuve();
    return e ? this._brouillon().sujets[e.sujet] : undefined;
  });
  readonly reponses = computed(() => this.courant()?.reponses ?? {});
  /** Question affichée ; null : la première. */
  readonly question = computed(() => this.courant()?.question ?? null);
  readonly enregistreA = computed(() => this.courant()?.enregistreA ?? null);
  /** Des changements attendent l'enregistrement automatique (ou Ctrl+S). */
  readonly modifie = this._modifie.asReadonly();
  /** Le chronomètre tourne. */
  readonly enCours = computed(() => this._depart() !== null);

  constructor() {
    this.chargement = this.lire(false);
  }

  /** Relit le brouillon après un import ou un effacement (il remplace la saisie en cours). */
  recharger(): Promise<void> {
    return this.lire(true);
  }

  private async lire(remplacer: boolean): Promise<void> {
    try {
      const brouillon = validerBrouillon((await this.depot.parametres.lire(PARAMETRES.brouillonAnnales))?.valeur);
      if (this._modifie() && !remplacer) return;
      this._modifie.set(false);
      this._brouillon.set(brouillon);
      const e = this._epreuve();
      if (e && remplacer) {
        this._depart.set(null);
        this._accumule.set(brouillon.sujets[e.sujet]?.chronos[cleEpreuve(e.partie)] ?? 0);
      }
    } catch {
      // Base indisponible : brouillon vide pour cette visite.
    }
  }

  /** Ouvre une épreuve (sujet complet ou partie) ; le chronomètre reprend au temps déjà passé, à l'arrêt. */
  ouvrir(sujet: string, partie: number | null): void {
    this.arreterSegment();
    this._epreuve.set({ sujet, partie });
    this.modifierSujet(sujet, (s) => s);
    this._brouillon.update((b) => ({ ...b, dernier: { sujet, partie } }));
    this._accumule.set(this._brouillon().sujets[sujet]?.chronos[cleEpreuve(partie)] ?? 0);
  }

  /** Quitte l'épreuve : chronomètre arrêté et brouillon enregistré. */
  fermer(heure: string): Promise<void> {
    if (!this._epreuve()) return Promise.resolve();
    this.pause();
    const fait = this.enregistrer(heure);
    this._epreuve.set(null);
    return fait;
  }

  /** Efface réponses et temps d'un sujet (« Recommencer »). */
  recommencer(sujet: string, heure: string): Promise<void> {
    if (this._epreuve()?.sujet === sujet) {
      this._depart.set(null);
      this._accumule.set(0);
    }
    this._brouillon.update((b) => {
      const sujets = { ...b.sujets };
      delete sujets[sujet];
      return { ...b, sujets };
    });
    return this.enregistrer(heure);
  }

  // --- Chronomètre ---

  /** Lance (ou relance après une pause) le chronomètre de l'épreuve ouverte. */
  demarrer(): void {
    if (this._epreuve() && this._depart() === null) this._depart.set(this.horlogeApp.maintenant().getTime());
  }

  /** Pause : le temps du segment s'ajoute au temps passé. */
  pause(): void {
    if (this._depart() === null) return;
    this._accumule.set(this.ecoulees(this.horlogeApp.maintenant()));
    this._depart.set(null);
    this.noterChrono();
  }

  /**
   * Nouvelle session (scénario rejoué, profil enregistré) : l'horloge a pu reculer ; le chronomètre s'arrête au
   * temps déjà passé, et repartira quand l'épreuve sera de nouveau à l'écran.
   */
  reinitialiserChrono(): void {
    this._depart.set(null);
  }

  /** Secondes passées sur l'épreuve, à l'instant `maintenant` de l'horloge de l'application. */
  ecoulees(maintenant: Date): number {
    const d = this._depart();
    return this._accumule() + (d === null ? 0 : Math.max(0, (maintenant.getTime() - d) / 1000));
  }

  private arreterSegment(): void {
    if (this._depart() !== null) this.pause();
  }

  private noterChrono(): void {
    const e = this._epreuve();
    if (!e) return;
    const secondes = Math.round(this._accumule());
    this.modifierSujet(e.sujet, (s) => ({ ...s, chronos: { ...s.chronos, [cleEpreuve(e.partie)]: secondes } }));
    this._modifie.set(true);
  }

  // --- Navigation et saisie ---

  /** Va à la question `id`, si elle fait partie de l'épreuve. */
  aller(id: string, ids: readonly string[]): void {
    const e = this._epreuve();
    if (e && ids.includes(id)) this.modifierSujet(e.sujet, (s) => ({ ...s, question: id }));
  }

  suivante(ids: readonly string[]): void {
    const i = ids.indexOf(this.question() ?? ids[0]);
    if (i >= 0 && i < ids.length - 1) this.aller(ids[i + 1], ids);
    else if (i < 0 && ids.length) this.aller(ids[0], ids);
  }

  precedente(ids: readonly string[]): void {
    const i = ids.indexOf(this.question() ?? ids[0]);
    if (i > 0) this.aller(ids[i - 1], ids);
    else if (i < 0 && ids.length) this.aller(ids[0], ids);
  }

  reponse(cle: string): string {
    return this.reponses()[cle] ?? '';
  }

  ecrire(cle: string, valeur: string): void {
    const e = this._epreuve();
    if (!e) return;
    this.modifierSujet(e.sujet, (s) => ({ ...s, reponses: { ...s.reponses, [cle]: valeur } }));
    this._modifie.set(true);
  }

  /** Enregistre le brouillon dans la base, à l'heure de l'épreuve `heure` (l'écriture suit). */
  enregistrer(heure: string): Promise<void> {
    const e = this._epreuve();
    if (e) {
      const secondes = Math.round(this.ecoulees(this.horlogeApp.maintenant()));
      this.modifierSujet(e.sujet, (s) => ({
        ...s,
        reponses: Object.fromEntries(Object.entries(s.reponses).filter(([, v]) => v.trim())),
        chronos: { ...s.chronos, [cleEpreuve(e.partie)]: secondes },
        enregistreA: heure,
      }));
    }
    this._modifie.set(false);
    return this.depot.parametres.enregistrer({ id: PARAMETRES.brouillonAnnales, valeur: this._brouillon() }).then(
      () => undefined,
      () => undefined,
    );
  }

  private modifierSujet(sujet: string, f: (s: BrouillonSujet) => BrouillonSujet): void {
    this._brouillon.update((b) => {
      const avant = b.sujets[sujet] ?? { reponses: {}, question: null, chronos: {}, enregistreA: null };
      return { ...b, sujets: { ...b.sujets, [sujet]: f(avant) } };
    });
  }
}
