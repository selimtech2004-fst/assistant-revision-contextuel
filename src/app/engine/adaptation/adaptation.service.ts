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
import { HorlogeApplication } from '../../context/horloge-application';
import { EvenementSource, SourceContexte } from '../../context/sources/source';
import { Adaptateur } from './adaptateur';

/** Une étape publiée : après un relevé (geste null) ou après un geste de l'étudiant sur ce même relevé. */
export interface Publication {
  echantillon: Echantillon;
  etape: EtapeAssistant;
  geste: GesteEtudiant | null;
}

/**
 * Entrées gardées dans l'historique et le déroulement : une source en temps réel (/app, un relevé par seconde)
 * ne doit pas faire grossir la mémoire sans fin. Ses relevés sans changement sont en plus resserrés (voir `routine`) :
 * 2 000 entrées couvrent alors des heures ; un scénario en compte une quinzaine.
 */
export const MEMOIRE_MAX = 2000;

const garder = <T>(liste: T[]): T[] => (liste.length > MEMOIRE_MAX ? liste.slice(-MEMOIRE_MAX) : liste);

/**
 * Empreinte d'un relevé « de routine » : rien ne s'est déclenché ni arrêté, et l'écran reste le même.
 * null si quelque chose a changé (il est alors toujours gardé).
 */
function routine(etape: EtapeAssistant): string | null {
  const d = etape.decision;
  if (d.declenchees.length || d.terminees.length || etape.contexte.transitions.length) return null;
  const c = etape.configuration;
  return JSON.stringify([
    c.mode,
    c.economie,
    c.horsLigne,
    c.seanceCourte,
    c.affichageSur,
    c.miseEnPage,
    c.proposition?.type ?? null,
    d.recommandee,
    d.alternative,
    d.actives,
    etape.contexte.anomalies.map((a) => a.code),
  ]);
}

@Injectable({ providedIn: 'root' })
export class AdaptationService {
  private readonly contexte = inject(ContexteService);
  private readonly horloge = inject(HorlogeApplication);
  private regles: FichierRegles | null = null;
  private adaptateur: Adaptateur | null = null;
  private source: SourceContexte | null = null;
  private desabonner: (() => void) | null = null;

  private readonly _etape = signal<EtapeAssistant | null>(null);
  private readonly _historique = signal<EtapeAssistant[]>([]);
  private readonly _deroulement = signal<Publication[]>([]);
  private readonly _catalogue = signal<CatalogueActivites | null>(null);
  private readonly _session = signal(0);
  private readonly _correctionOuverte = signal(false);
  private readonly _ecranEtroit = signal(false);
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
  /** L'étudiant a ouvert « Où êtes-vous ? » de lui-même : l'écran montre l'affichage sûr pendant qu'il répond. */
  readonly correctionOuverte = this._correctionOuverte.asReadonly();
  /** Un écran d'une colonne est ouvert par-dessus l'accueil (Pourquoi ?, Progrès, une activité…) : pas de « deux colonnes ». */
  readonly ecranEtroit = this._ecranEtroit.asReadonly();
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
    this.horloge.brancher(source);
    this.desabonner = source.abonner((evenement) => this.recevoir(evenement));
  }

  recevoir(evenement: EvenementSource): void {
    if (evenement.type === 'heure') {
      // Entre deux états de la frise : seule l'heure avance (relevé « heure seule », sans mesure des capteurs).
      if (!this.echantillon || !this.adaptateur) return;
      this.contexte.recevoir(evenement);
      const { heure } = evenement;
      const echantillon: Echantillon = {
        heure,
        libelle: `Horloge ${heure.slice(0, 5)}`,
        plateforme: this.echantillon.plateforme,
        utilisateur: this.echantillon.utilisateur,
        environnement: this.echantillon.environnement,
        cachee: true,
        horloge: true,
      };
      this.echantillon = echantillon;
      this.publier(this.adaptateur.traiter(this.contexte.courant()!, echantillon), null);
      return;
    }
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

  /** « Contexte fixé par vous · Déverrouiller » : les capteurs reprennent la main sur le lieu et l'ambiance. */
  deverrouiller(): void {
    const adaptateur = this.exiger();
    this.contexte.deverrouiller();
    this.publier(adaptateur.retraiter(this.contexte.courant()!), { type: 'deverrouiller' });
  }

  /**
   * Réponse à « Combien de temps avez-vous ? » (5, 10, 15 ou 20 min) : le temps disponible est réglé (il se décompte
   * ensuite avec l'horloge), les activités sont reclassées, et R4 (séance courte) reçoit son événement.
   */
  declarerTemps(minutes: number): void {
    const adaptateur = this.exiger();
    const correction: Correction = { tempsDisponibleMin: minutes };
    this.contexte.corriger(correction);
    adaptateur.retraiter(this.contexte.courant()!);
    this.publier(adaptateur.signaler('appui-peu-de-temps'), { type: 'corriger', correction });
  }

  /** Écran affiché par la coque : « Où êtes-vous ? » ouvert par l'étudiant, écran d'une colonne (pour la pastille). */
  signalerEcran(ecran: { correction: boolean; etroit: boolean }): void {
    this._correctionOuverte.set(ecran.correction);
    this._ecranEtroit.set(ecran.etroit);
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
    const remplacer = geste !== null || this.resserrer(etape);
    this._etape.set(etape);
    this._historique.update((h) => garder(remplacer && h.length ? [...h.slice(0, -1), etape] : [...h, etape]));
    if (this.echantillon) {
      const publication: Publication = { echantillon: this.echantillon, etape, geste };
      this._deroulement.update((d) =>
        garder(geste === null && remplacer && d.length ? [...d.slice(0, -1), publication] : [...d, publication]),
      );
    }
    if (etape.pause) this.source?.mettreEnAttente?.(etape.pause);
    if (etape.reprendre) this.source?.reprendre?.();
  }

  /**
   * Source en temps réel : un relevé de routine identique aux deux précédents remplace le dernier.
   * Le premier de chaque série reste (la frise du trajet garde l'heure de chaque changement), le dernier suit l'heure.
   */
  private resserrer(etape: EtapeAssistant): boolean {
    if (!this.source?.tempsReel) return false;
    const d = this._deroulement();
    if (d.length < 2 || d.at(-1)!.geste !== null || d.at(-2)!.geste !== null) return false;
    const empreinte = routine(etape);
    return empreinte !== null && routine(d.at(-1)!.etape) === empreinte && routine(d.at(-2)!.etape) === empreinte;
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
