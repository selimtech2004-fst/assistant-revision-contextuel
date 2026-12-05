/**
 * Source « navigateur » de /app : le contexte réel du navigateur (terminal, heure, réseau, batterie),
 * le profil de l'étudiant, le lieu reconnu par la position (« Mes lieux ») et les capteurs que le navigateur
 * ne mesure pas (lieu hors de vos lieux, bruit, vitesse) réglés dans le panneau « Contexte ».
 *
 * Un relevé toutes les 5 s (l'heure avance, les durées des règles s'écoulent en temps réel) et un relevé
 * immédiat à chaque changement : réseau perdu ou retrouvé, batterie, panneau, profil, terminal, lieu reconnu.
 */

import { Injectable, inject, signal } from '@angular/core';

import { Appareil, Echantillon, Lieu } from '../../modele';
import { Localisation } from './localisation';
import { Batterie, Changement, NAVIGATEUR } from './navigateur';
import { ProfilEtudiant } from './profil-etudiant';
import {
  CapteursSimules,
  appareilDe,
  heureLocale,
  releveNavigateur,
  reseauDe,
  validerCapteurs,
} from './releve-navigateur';
import { Auditeur, Diffuseur, SourceContexte } from './source';
import { STOCKAGE, ecrireJson, lireJson } from './stockage';

export const CLE_CAPTEURS = 'revision-contexte.capteurs';

/** Bouton « Réessayer » : vérification en cours, puis résultat et heure. */
export interface VerificationConnexion {
  enCours: boolean;
  resultat: 'en-ligne' | 'hors-ligne' | null;
  /** « 14:32 » */
  heure: string | null;
}

@Injectable({ providedIn: 'root' })
export class SourceNavigateur implements SourceContexte {
  static readonly PERIODE_MS = 5000;
  static readonly DELAI_VERIFICATION_MS = 4000;

  private readonly navigateur = inject(NAVIGATEUR);
  private readonly profil = inject(ProfilEtudiant);
  private readonly localisation = inject(Localisation);
  private readonly stockage = inject(STOCKAGE);
  private readonly diffuseur = new Diffuseur();
  private minuterie: ReturnType<typeof setInterval> | null = null;
  private desabonnerNavigateur: (() => void) | null = null;
  private batterie: Batterie | null = null;
  /** Résultat du dernier « Réessayer » ; oublié dès que le navigateur signale un changement de réseau. */
  private serveurJoignable: boolean | null = null;

  private readonly _actif = signal(false);
  private readonly _courant = signal<Echantillon | null>(null);
  private readonly _appareil = signal<Appareil | null>(null);
  private readonly _capteurs = signal<CapteursSimules>(validerCapteurs(lireJson(this.stockage, CLE_CAPTEURS)));
  private readonly _verification = signal<VerificationConnexion>({ enCours: false, resultat: null, heure: null });

  readonly actif = this._actif.asReadonly();
  /** Dernier relevé envoyé. */
  readonly courant = this._courant.asReadonly();
  readonly appareil = this._appareil.asReadonly();
  readonly capteurs = this._capteurs.asReadonly();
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
    void this.lireBatterie();
    this.minuterie = setInterval(() => this.publier(), SourceNavigateur.PERIODE_MS);
  }

  arreter(): void {
    if (this.minuterie !== null) clearInterval(this.minuterie);
    this.minuterie = null;
    this.desabonnerNavigateur?.();
    this.desabonnerNavigateur = null;
    this.localisation.arreterSuivi();
    this._actif.set(false);
  }

  /** Nouveau départ (démarrage, profil enregistré, autre terminal) : l'accueil est rouvert avec les nouvelles valeurs. */
  reinitialiser(): void {
    if (!this._actif()) return;
    const appareil = appareilDe(this.navigateur.ecran());
    this._appareil.set(appareil);
    this.diffuseur.emettre({
      type: 'reinitialisation',
      appareil,
      preferences: { audio: true, animations: true, style: this.profil.profil().style },
    });
    this.publier();
  }

  /** Panneau « Contexte » : change un capteur simulé et envoie aussitôt un relevé. */
  regler(modifs: Partial<CapteursSimules>): void {
    this.memoriser(modifs);
    this.publier();
  }

  /** Réponse de l'étudiant (« Où êtes-vous ? ») : le panneau la garde, elle tient au-delà des 10 min de la correction. */
  retenirCorrection(valeurs: { lieu?: Lieu; bruitDb?: number }): void {
    this.memoriser(valeurs);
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

  private memoriser(modifs: Partial<CapteursSimules>): void {
    const capteurs = validerCapteurs({ ...this._capteurs(), ...modifs });
    this._capteurs.set(capteurs);
    ecrireJson(this.stockage, CLE_CAPTEURS, capteurs);
  }

  private surChangement(quoi: Changement): void {
    switch (quoi) {
      case 'ecran': {
        // Redimensionner la fenêtre ne change rien, sauf si l'on passe d'un téléphone à un ordinateur (ou l'inverse).
        const appareil = appareilDe(this.navigateur.ecran());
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
    }
  }

  private async lireBatterie(): Promise<void> {
    this.batterie = await this.navigateur.batterie();
    this.publier();
  }

  private publier(): void {
    if (!this._actif()) return;
    const n = this.navigateur;
    const echantillon = releveNavigateur(
      {
        maintenant: n.maintenant(),
        reseau: reseauDe(n.enLigne(), n.typeConnexion(), this.serveurJoignable),
        batterie: this.batterie,
      },
      this._capteurs(),
      this.profil.profil(),
      this.localisation.reconnu(),
    );
    this._courant.set(echantillon);
    this.diffuseur.emettre({ type: 'echantillon', echantillon });
  }
}
