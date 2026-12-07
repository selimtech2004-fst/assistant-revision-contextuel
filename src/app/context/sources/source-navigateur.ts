/**
 * Source « navigateur » de /app, avec son simulateur de capteurs : chaque capteur est lu dans le vrai navigateur
 * (terminal, heure, réseau, batterie, position, micro) ou dans « Mon profil », ou bien simulé dans le panneau
 * « Contexte », avec des pannes simulables (voir releve-navigateur.ts).
 *
 * - Horloge : un relevé par seconde. Elle suit l'heure réelle, ou une heure réglée qui avance ×1, ×10 ou ×60.
 *   Régler l'heure (ou revenir à l'heure réelle) rouvre la session ; passer minuit aussi.
 * - Réactivité : tout changement (réglage, panne, réseau, batterie, profil, lieu reconnu, micro, retour de l'onglet
 *   au premier plan) envoie aussitôt un relevé. Seules les durées des règles (R1 30 s, sortie 2 min) attendent.
 * - Terminal ou date d'examen changés : la session repart (l'accueil est rouvert, R5 peut se déclencher).
 */

import { Injectable, computed, inject, signal } from '@angular/core';

import { Appareil, Echantillon, Lieu, Reseau, VariableBrute } from '../../modele';
import { enSecondes } from '../horloge';
import { Localisation } from './localisation';
import { MatiereCourante } from './matiere-courante';
import { Batterie, Changement, NAVIGATEUR, ResultatMicro } from './navigateur';
import { ProfilEtudiant } from './profil-etudiant';
import {
  AgendaEtudiant,
  CapteurReglable,
  LectureMicro,
  Panne,
  ReglagesCapteurs,
  ValeursSimulees,
  appareilDe,
  appareilRegle,
  heureLocale,
  reglagesAEnregistrer,
  releveNavigateur,
  reseauDe,
  validerReglages,
} from './releve-navigateur';
import { Auditeur, Diffuseur, SourceContexte } from './source';
import { STOCKAGE, ecrireJson, lireJson } from './stockage';

export const CLE_CAPTEURS = 'revision-contexte.capteurs';

export const ACCELERATIONS = [1, 10, 60] as const;
export type Acceleration = (typeof ACCELERATIONS)[number];

/** Horloge de /app : réelle, ou simulée (heure `base` à l'instant réel `depuis`, puis × acceleration). */
export interface EtatHorloge {
  reel: boolean;
  acceleration: Acceleration;
}

interface Horloge extends EtatHorloge {
  base: number;
  depuis: number;
}

/** Bouton « Réessayer » : vérification en cours, puis résultat et heure. */
export interface VerificationConnexion {
  enCours: boolean;
  resultat: 'en-ligne' | 'hors-ligne' | null;
  /** « 14:32 » */
  heure: string | null;
}

/** Ce que le vrai navigateur a lu au dernier relevé, même pour un capteur simulé (le panneau l'affiche). */
export interface LecturesReelles {
  appareil: Appareil;
  reseau: { valeur: Reseau; confiance: number };
  batterie: Batterie | null;
}

@Injectable({ providedIn: 'root' })
export class SourceNavigateur implements SourceContexte {
  /** Un relevé par seconde d'horloge réelle au plus, et un à chaque minute pleine de l'horloge (22:00:00 pile en ×60). */
  static readonly PERIODE_MS = 1000;
  static readonly DELAI_VERIFICATION_MS = 4000;
  /** Niveaux du micro moyennés (un toutes les 500 ms) : 2 s. */
  static readonly NIVEAUX_MICRO = 4;

  /** Relevé chaque seconde : AdaptationService resserre les relevés identiques. */
  readonly tempsReel = true;

  private readonly navigateur = inject(NAVIGATEUR);
  private readonly profil = inject(ProfilEtudiant);
  private readonly matieres = inject(MatiereCourante);
  private readonly localisation = inject(Localisation);
  private readonly stockage = inject(STOCKAGE);
  private readonly diffuseur = new Diffuseur();
  private minuterie: ReturnType<typeof setTimeout> | null = null;
  private desabonnerNavigateur: (() => void) | null = null;
  private arretMicro: (() => void) | null = null;
  private niveauxMicro: number[] = [];
  private batterie: Batterie | null = null;
  /** Résultat du dernier « Réessayer » ; oublié dès que le navigateur signale un changement de réseau. */
  private serveurJoignable: boolean | null = null;
  /** Seconde du dernier relevé : une heure qui recule (minuit passé) rouvre la session. */
  private derniereSeconde: number | null = null;
  /** Lieu ou bruit changés à la main dans le panneau : « je change », le verrou de l'étudiant est levé au relevé suivant. */
  private changesALaMain: VariableBrute[] = [];

  private readonly _actif = signal(false);
  private readonly _courant = signal<Echantillon | null>(null);
  private readonly _appareil = signal<Appareil | null>(null);
  private readonly _lu = signal<LecturesReelles | null>(null);
  private readonly _reglages = signal<ReglagesCapteurs>(validerReglages(lireJson(this.stockage, CLE_CAPTEURS)));
  private readonly _horloge = signal<Horloge>({ reel: true, acceleration: 1, base: 0, depuis: 0 });
  private readonly _micro = signal<LectureMicro | null>(null);
  private readonly _verification = signal<VerificationConnexion>({ enCours: false, resultat: null, heure: null });

  readonly actif = this._actif.asReadonly();
  /** Dernier relevé envoyé. */
  readonly courant = this._courant.asReadonly();
  /** Terminal du relevé (réel ou simulé). */
  readonly appareil = this._appareil.asReadonly();
  readonly lu = this._lu.asReadonly();
  readonly reglages = this._reglages.asReadonly();
  readonly horloge = computed<EtatHorloge>(() => {
    const { reel, acceleration } = this._horloge();
    return { reel, acceleration };
  });
  readonly micro = this._micro.asReadonly();
  readonly verification = this._verification.asReadonly();

  abonner(auditeur: Auditeur): () => void {
    return this.diffuseur.abonner(auditeur);
  }

  demarrer(): void {
    this.arreter();
    this._actif.set(true);
    this.desabonnerNavigateur = this.navigateur.surChangement((quoi) => this.surChangement(quoi));
    this.reinitialiser();
    this.localisation.suivre(() => this.publier());
    this.actualiserCapteursReels();
    void this.lireBatterie();
    this.planifier();
  }

  arreter(): void {
    if (this.minuterie !== null) clearTimeout(this.minuterie);
    this.minuterie = null;
    this.desabonnerNavigateur?.();
    this.desabonnerNavigateur = null;
    this.localisation.arreterSuivi();
    this._actif.set(false);
    this.actualiserCapteursReels();
  }

  /** Nouveau départ (démarrage, profil enregistré, autre terminal, heure réglée) : l'accueil est rouvert. */
  reinitialiser(): void {
    if (!this._actif()) return;
    const appareil = appareilRegle(this._reglages(), this.navigateur.ecran());
    this._appareil.set(appareil);
    this.derniereSeconde = null;
    this.diffuseur.emettre({
      type: 'reinitialisation',
      appareil,
      preferences: { audio: true, animations: true, style: this.profil.profil().style },
    });
    this.publier();
  }

  /** Heure de l'horloge de /app : réelle, ou simulée et accélérée. */
  maintenant(): Date {
    const h = this._horloge();
    const reelle = this.navigateur.maintenant();
    return h.reel ? reelle : new Date(h.base + (reelle.getTime() - h.depuis) * h.acceleration);
  }

  /** ×1, ×10, ×60 : l'horloge part de l'heure affichée et avance plus vite que l'heure réelle. */
  accelerer(acceleration: Acceleration): void {
    const h = this._horloge();
    if (h.acceleration === acceleration) return;
    this._horloge.set({
      reel: h.reel && acceleration === 1,
      acceleration,
      base: this.maintenant().getTime(),
      depuis: this.navigateur.maintenant().getTime(),
    });
    this.publier();
    this.planifier();
  }

  /** Règle l'horloge (« HH:MM ») le même jour : la session repart de cette heure, à la même vitesse. */
  reglerHeure(heure: string): void {
    const s = enSecondes(heure);
    if (Number.isNaN(s)) return;
    const cible = this.maintenant();
    cible.setHours(Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60, 0);
    this._horloge.update((h) => ({ ...h, reel: false, base: cible.getTime(), depuis: this.navigateur.maintenant().getTime() }));
    this.reinitialiser();
    this.planifier();
  }

  /** Retour à l'heure réelle, à vitesse normale : la session repart. */
  heureReelle(): void {
    this._horloge.set({ reel: true, acceleration: 1, base: 0, depuis: 0 });
    this.reinitialiser();
    this.planifier();
  }

  /** Change une valeur simulée et envoie aussitôt un relevé (nouvelle session si le terminal ou l'examen change). */
  regler(modifs: Partial<ValeursSimulees>): void {
    const valeurs = this._reglages().valeurs;
    for (const v of ['lieu', 'bruitDb'] as const) {
      if (modifs[v] !== undefined && modifs[v] !== valeurs[v] && !this.changesALaMain.includes(v)) this.changesALaMain.push(v);
    }
    this.changer((r) => ({ ...r, valeurs: { ...r.valeurs, ...modifs } }));
  }

  /** Capteur lu dans le navigateur (réel) ou simulé dans le panneau. */
  basculer(capteur: CapteurReglable, reel: boolean): void {
    this.changer((r) => ({ ...r, reels: { ...r.reels, [capteur]: reel } }));
  }

  /**
   * Écran d'ouverture : demande le micro une seule fois, après l'explication. Accordé : le bruit passe sur « réel »
   * (réglage gardé), et le micro écoutera quand l'application démarrera. Refusé : le bruit reste simulé.
   */
  essayerMicro(): Promise<ResultatMicro> {
    return new Promise((resolu) => {
      let fini = false;
      // Le micro est coupé juste après la première réponse (la microtâche passe après l'affectation).
      const arret = this.navigateur.ecouterMicro((r) => {
        if (fini) return;
        fini = true;
        queueMicrotask(() => arret());
        if (r.ok) this.basculer('bruit', true);
        resolu(r);
      });
    });
  }

  /** Panne simulée sur un capteur (null : plus de panne). */
  simulerPanne(capteur: CapteurReglable, panne: Panne | null): void {
    this.changer((r) => {
      const pannes = { ...r.pannes };
      if (panne) pannes[capteur] = panne;
      else delete pannes[capteur];
      return { ...r, pannes };
    });
  }

  retirerPannes(): void {
    this.changer((r) => ({ ...r, pannes: {} }));
  }

  /** Réponse de l'étudiant (« Où êtes-vous ? ») : le panneau la garde, elle tient au-delà des 10 min de la correction. */
  retenirCorrection(valeurs: { lieu?: Lieu; bruitDb?: number }): void {
    this.memoriser({ ...this._reglages(), valeurs: { ...this._reglages().valeurs, ...valeurs } });
  }

  /** « Réessayer » : revérifie la vraie connexion en interrogeant le serveur de l'application, puis envoie un relevé. */
  async verifierConnexion(): Promise<void> {
    if (this._verification().enCours) return;
    this._verification.update((v) => ({ ...v, enCours: true }));
    const joignable =
      this.navigateur.enLigne() && (await this.navigateur.joindreServeur(SourceNavigateur.DELAI_VERIFICATION_MS));
    this.serveurJoignable = joignable;
    this._verification.set({
      enCours: false,
      resultat: joignable ? 'en-ligne' : 'hors-ligne',
      heure: heureLocale(this.navigateur.maintenant()).slice(0, 5),
    });
    this.publier();
  }

  private changer(modifier: (r: ReglagesCapteurs) => ReglagesCapteurs): void {
    const avant = this._reglages();
    const apres = modifier(avant);
    this.memoriser(apres);
    this.actualiserCapteursReels();
    const ecran = this.navigateur.ecran();
    const terminalChange = appareilRegle(apres, ecran).terminal !== this._appareil()?.terminal;
    if (terminalChange || this.dateExamen(apres) !== this.dateExamen(avant)) this.reinitialiser();
    else this.publier();
  }

  private memoriser(reglages: ReglagesCapteurs): void {
    const propres = validerReglages(reglagesAEnregistrer(reglages));
    const complets = { ...propres, pannes: reglages.pannes };
    this._reglages.set(complets);
    ecrireJson(this.stockage, CLE_CAPTEURS, reglagesAEnregistrer(complets));
  }

  /** Date d'examen en vigueur : celle de la matière en cours (profil), ou la date simulée. */
  private dateExamen(r: ReglagesCapteurs): string | null {
    return r.reels.examen ? this.agenda().dateExamen : r.valeurs.dateExamen;
  }

  /** Prochain cours du profil et examen de la matière en cours (choisie, sinon examen le plus proche). */
  private agenda(): AgendaEtudiant {
    return { prochainCours: this.profil.profil().prochainCours, dateExamen: this.matieres.enCours(this.maintenant()).examen };
  }

  /** Micro et suivi de la vitesse : demandés seulement quand ces capteurs sont sur « réel » et que la source tourne. */
  private actualiserCapteursReels(): void {
    const r = this._reglages().reels;
    const actif = this._actif();
    this.localisation.suivreVitesse(actif && r.vitesse);
    if (actif && r.bruit && !this.arretMicro) {
      this.niveauxMicro = [];
      this._micro.set({ etat: 'attente' });
      this.arretMicro = this.navigateur.ecouterMicro((resultat) => this.recevoirMicro(resultat));
    } else if (!(actif && r.bruit) && this.arretMicro) {
      this.arretMicro();
      this.arretMicro = null;
      this._micro.set(null);
    }
  }

  private recevoirMicro(resultat: ResultatMicro): void {
    if (!this.arretMicro) return;
    const avant = this._micro();
    if (!resultat.ok) {
      this._micro.set({ etat: 'erreur', erreur: resultat.erreur });
    } else {
      this.niveauxMicro = [...this.niveauxMicro, resultat.db].slice(-SourceNavigateur.NIVEAUX_MICRO);
      const db = Math.round(this.niveauxMicro.reduce((a, b) => a + b, 0) / this.niveauxMicro.length);
      this._micro.set({ etat: 'mesure', db });
    }
    // Premier niveau ou erreur : relevé immédiat ; ensuite, le relevé de chaque seconde suit le micro.
    if (avant?.etat !== this._micro()?.etat) this.publier();
  }

  private surChangement(quoi: Changement): void {
    switch (quoi) {
      case 'ecran': {
        // Redimensionner la fenêtre ne change rien, sauf si l'on passe d'un téléphone à un ordinateur (ou l'inverse).
        const ecran = this.navigateur.ecran();
        this._lu.update((lu) => lu && { ...lu, appareil: appareilDe(ecran) });
        const appareil = appareilRegle(this._reglages(), ecran);
        if (appareil.terminal !== this._appareil()?.terminal) this.reinitialiser();
        else this._appareil.set(appareil);
        return;
      }
      case 'batterie':
        void this.lireBatterie();
        return;
      case 'reseau':
        this.serveurJoignable = null;
        this._verification.set({ enCours: false, resultat: null, heure: null });
        this.publier();
        return;
      case 'visibilite':
        // Onglet revenu au premier plan : ses minuteries étaient ralenties, le contexte est relu tout de suite.
        this.publier();
        return;
    }
  }

  /**
   * Prochain relevé : dans une seconde réelle, ou plus tôt si l'horloge passe une minute pleine avant
   * (en ×60, chaque relevé tombe sur hh:mm:00 : le mode soir arrive à 22:00:00, pas à 22:00:40).
   */
  private planifier(): void {
    if (this.minuterie !== null) clearTimeout(this.minuterie);
    this.minuterie = null;
    if (!this._actif()) return;
    const { acceleration } = this._horloge();
    const avantMinuteMs = 60_000 - (this.maintenant().getTime() % 60_000);
    const delai = Math.min(SourceNavigateur.PERIODE_MS, Math.ceil(avantMinuteMs / acceleration) + 2);
    this.minuterie = setTimeout(() => {
      this.minuterie = null;
      this.publier();
      this.planifier();
    }, delai);
  }

  private async lireBatterie(): Promise<void> {
    this.batterie = await this.navigateur.batterie();
    this.publier();
  }

  private publier(): void {
    if (!this._actif()) return;
    const n = this.navigateur;
    const reseau = reseauDe(n.enLigne(), n.typeConnexion(), this.serveurJoignable);
    const echantillon = releveNavigateur(
      {
        maintenant: this.maintenant(),
        reseau,
        batterie: this.batterie,
        micro: this._micro(),
        vitesseGps: this.localisation.vitesseKmh(),
      },
      this._reglages(),
      this.agenda(),
      this.localisation.reconnu(),
    );
    const s = enSecondes(echantillon.heure);
    if (this.derniereSeconde !== null && s < this.derniereSeconde) {
      // L'horloge est repassée par minuit : nouvelle journée, nouvelle session.
      this.reinitialiser();
      return;
    }
    this.derniereSeconde = s;
    if (this.changesALaMain.length) {
      echantillon.deverrouiller = this.changesALaMain;
      this.changesALaMain = [];
    }
    this._lu.set({ appareil: appareilDe(n.ecran()), reseau, batterie: this.batterie });
    this._courant.set(echantillon);
    this.diffuseur.emettre({ type: 'echantillon', echantillon });
  }
}
