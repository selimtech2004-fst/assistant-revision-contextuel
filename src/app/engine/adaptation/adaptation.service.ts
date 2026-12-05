/**
 * Chaîne complète pour l'application : source → contexte → moteur de règles → adaptation → écran.
 * Expose la décision et la configuration d'écran en signaux, transmet les gestes de l'étudiant
 * et arrête la lecture de la frise quand une proposition attend sa réponse (R2).
 */

import { Injectable, computed, inject, signal } from '@angular/core';

import {
  CatalogueActivites,
  Correction,
  Echantillon,
  EtapeAssistant,
  Evenement,
  FichierRegles,
  GesteEtudiant,
  RegleEca,
  TypeProposition,
} from '../../modele';
import { ContexteService } from '../../context/contexte.service';
import { EvenementSource, SourceContexte } from '../../context/sources/source';
import { Adaptateur } from './adaptateur';

/** Une étape publiée : après un relevé (geste null) ou après un geste de l'étudiant sur ce même relevé. */
export interface Publication {
  echantillon: Echantillon;
  etape: EtapeAssistant;
  geste: GesteEtudiant | null;
}

/**
 * Entrées gardées dans l'historique et le déroulement : une source en temps réel (/app, un relevé toutes les 5 s)
 * ne doit pas faire grossir la mémoire sans fin. 2 000 relevés ≈ 2 h 45 ; un scénario en compte une quinzaine.
 */
export const MEMOIRE_MAX = 2000;

const garder = <T>(liste: T[]): T[] => (liste.length > MEMOIRE_MAX ? liste.slice(-MEMOIRE_MAX) : liste);

@Injectable({ providedIn: 'root' })
export class AdaptationService {
  private readonly contexte = inject(ContexteService);
  private regles: FichierRegles | null = null;
  private adaptateur: Adaptateur | null = null;
  private source: SourceContexte | null = null;
  private desabonner: (() => void) | null = null;

  private readonly _etape = signal<EtapeAssistant | null>(null);
  private readonly _historique = signal<EtapeAssistant[]>([]);
  private readonly _deroulement = signal<Publication[]>([]);
  private readonly _catalogue = signal<CatalogueActivites | null>(null);
  private readonly _session = signal(0);
  private echantillon: Echantillon | null = null;

  readonly etape = this._etape.asReadonly();
  /** Toutes les étapes depuis la dernière réinitialisation (journal ECA). */
  readonly historique = this._historique.asReadonly();
  /**
   * Tout ce qui s'est passé depuis la dernière réinitialisation, sans rien remplacer : chaque relevé (mesures cachées
   * comprises) et chaque geste de l'étudiant. Sert au journal ECA de la console.
   */
  readonly deroulement = this._deroulement.asReadonly();
  /** Contenus chargés (détails des activités, progression par chapitre). */
  readonly catalogue = this._catalogue.asReadonly();
  /** Augmente à chaque réinitialisation de la source (nouveau scénario, saut en arrière) : l'écran repart de l'accueil. */
  readonly session = this._session.asReadonly();
  readonly decision = computed(() => this._etape()?.decision ?? null);
  readonly configuration = computed(() => this._etape()?.configuration ?? null);

  configurer(regles: FichierRegles, catalogue: CatalogueActivites): void {
    this.regles = regles;
    this._catalogue.set(catalogue);
    this.contexte.configurer(regles);
    this.adaptateur = null;
    this.vider();
  }

  /** Règle de rules.json chargé (libellés des boutons Annuler, par exemple). */
  regle(id: string): RegleEca | null {
    return this.regles?.regles.find((r) => r.id === id) ?? null;
  }

  /** Branche une source (lecteur de scénario ou curseurs) ; débranche la précédente. Ne pas brancher aussi ContexteService. */
  ecouter(source: SourceContexte): void {
    this.desabonner?.();
    this.source = source;
    this.desabonner = source.abonner((evenement) => this.recevoir(evenement));
  }

  recevoir(evenement: EvenementSource): void {
    this.contexte.recevoir(evenement);
    if (evenement.type === 'reinitialisation') {
      const catalogue = this._catalogue();
      if (!this.regles || !catalogue) throw new Error('Règles ou contenus non chargés : appeler configurer().');
      this.adaptateur = new Adaptateur(this.regles, catalogue, evenement.preferences);
      this.vider();
      this._session.update((n) => n + 1);
      return;
    }
    this.echantillon = evenement.echantillon;
    this.publier(this.exiger().traiter(this.contexte.courant()!, evenement.echantillon), null);
  }

  /** Réponse à « Où êtes-vous ? » ou « Lieu bruyant ? » : appliquée tout de suite au dernier relevé. */
  corriger(correction: Correction): void {
    const adaptateur = this.exiger();
    this.contexte.corriger(correction);
    const ctx = this.contexte.courant()!;
    this.publier(adaptateur.retraiter(ctx), { type: 'corriger', correction });
    const bruit = ctx.valeurs.bruitDb;
    this.source?.retenirCorrection?.({
      ...(correction.lieu ? { lieu: correction.lieu } : {}),
      ...(correction.ambiance && typeof bruit === 'number' ? { bruitDb: bruit } : {}),
    });
  }

  /** Geste de l'étudiant, ex. « appui-peu-de-temps ». */
  signaler(evenement: Evenement): void {
    this.publier(this.exiger().signaler(evenement), { type: 'signaler', evenement });
  }

  annuler(regle: string): void {
    this.publier(this.exiger().annuler(regle), { type: 'annuler', regle });
  }

  repondre(proposition: TypeProposition, accepte: boolean): void {
    this.publier(this.exiger().repondre(proposition, accepte), { type: 'repondre', proposition, accepte });
  }

  /** `geste` null : nouveau relevé ; sinon l'étape remplace celle du relevé courant dans l'historique. */
  private publier(etape: EtapeAssistant, geste: GesteEtudiant | null): void {
    const remplacer = geste !== null;
    this._etape.set(etape);
    this._historique.update((h) => garder(remplacer && h.length ? [...h.slice(0, -1), etape] : [...h, etape]));
    if (this.echantillon) this._deroulement.update((d) => garder([...d, { echantillon: this.echantillon!, etape, geste }]));
    if (etape.pause) this.source?.mettreEnAttente?.(etape.pause);
    if (etape.reprendre) this.source?.reprendre?.();
  }

  private exiger(): Adaptateur {
    if (!this.adaptateur) throw new Error('Aucune lecture en cours : rien à adapter.');
    return this.adaptateur;
  }

  private vider(): void {
    this._etape.set(null);
    this._historique.set([]);
    this._deroulement.set([]);
    this.echantillon = null;
  }
}
