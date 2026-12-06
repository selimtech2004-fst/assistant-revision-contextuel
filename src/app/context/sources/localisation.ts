/**
 * « Mes lieux » et la position du navigateur (/app).
 *
 * - Les lieux (maison, campus, bibliothèque) sont enregistrés depuis « Mon profil » avec « Utiliser ma position
 *   actuelle », dans ce navigateur seulement (localStorage), jamais envoyés.
 * - La source « navigateur » demande le suivi de la position ; il ne démarre que si au moins un lieu est
 *   enregistré : sans lieu, rien n'est demandé au navigateur, pas de demande de permission à l'ouverture.
 * - Le suivi sert aussi à la vitesse réelle (simulateur de /app, vitesse sur « réel ») : il tourne alors même sans lieu.
 * - Quand le lieu reconnu (ou sa confiance), ou la vitesse, change, la source est prévenue et envoie aussitôt un relevé.
 *   Sans permission, ou hors de vos lieux, le lieu reste celui du panneau « Contexte » (manuel).
 */

import { Injectable, computed, inject, signal } from '@angular/core';

import {
  LieuPersonnel,
  LieuReconnu,
  MesLieux,
  PositionGps,
  parDistance,
  reconnaitreLieu,
  validerLieux,
} from './mes-lieux';
import { ErreurPosition, NAVIGATEUR, ResultatPosition } from './navigateur';
import { STOCKAGE, ecrireJson, effacer, lireJson } from './stockage';

export const CLE_LIEUX = 'revision-contexte.lieux';

export type EtatPosition =
  /** Aucun lieu enregistré : la position n'est pas demandée. */
  | { statut: 'sans-lieu' }
  | { statut: 'attente' }
  | { statut: 'erreur'; erreur: ErreurPosition }
  | {
      statut: 'position';
      position: PositionGps;
      reconnu: LieuReconnu | null;
      plusProche: { lieu: LieuPersonnel; distanceM: number } | null;
    };

const deux = (n: number) => String(n).padStart(2, '0');

/** « 2026-12-07T08:30 » à l'heure locale. */
function horodatage(d: Date): string {
  return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}T${deux(d.getHours())}:${deux(d.getMinutes())}`;
}

@Injectable({ providedIn: 'root' })
export class Localisation {
  private readonly navigateur = inject(NAVIGATEUR);
  private readonly stockage = inject(STOCKAGE);
  private readonly _lieux = signal<MesLieux>(validerLieux(lireJson(this.stockage, CLE_LIEUX)));
  private readonly _position = signal<PositionGps | null>(null);
  private readonly _erreur = signal<ErreurPosition | null>(null);
  private arretSuivi: (() => void) | null = null;
  private rappel: (() => void) | null = null;
  /** La vitesse réelle est demandée : la position est suivie même sans lieu enregistré. */
  private pourVitesse = false;
  /** Lieu reconnu et confiance au dernier relevé demandé à la source. */
  private signature = '';

  readonly lieux = this._lieux.asReadonly();

  /** Lieu enregistré dans le rayon duquel se trouve la position ; null : lieu manuel. */
  readonly reconnu = computed(() => {
    const p = this._position();
    return p ? reconnaitreLieu(p, this._lieux()) : null;
  });

  /** Vitesse donnée par le GPS, en km/h ; null : pas de position ou pas de vitesse (ordinateur). */
  readonly vitesseKmh = computed(() => {
    const v = this._position()?.vitesseMs;
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v * 3.6) : null;
  });

  /** Erreur du suivi (permission refusée…), utile à la vitesse réelle. */
  readonly erreur = this._erreur.asReadonly();

  readonly etat = computed<EtatPosition>(() => {
    const lieux = this._lieux();
    if (Object.keys(lieux).length === 0) return { statut: 'sans-lieu' };
    const position = this._position();
    if (position) {
      return { statut: 'position', position, reconnu: this.reconnu(), plusProche: parDistance(position, lieux)[0] ?? null };
    }
    const erreur = this._erreur();
    return erreur ? { statut: 'erreur', erreur } : { statut: 'attente' };
  });

  /** Source « navigateur » démarrée : suit la position (s'il y a des lieux) et prévient quand le lieu reconnu change. */
  suivre(rappel: () => void): void {
    this.rappel = rappel;
    this.signature = this.signatureCourante();
    this.actualiserSuivi();
  }

  /** Vitesse réelle demandée ou non : démarre ou arrête le suivi en conséquence. */
  suivreVitesse(oui: boolean): void {
    this.pourVitesse = oui;
    this.actualiserSuivi();
  }

  arreterSuivi(): void {
    this.rappel = null;
    this.pourVitesse = false;
    this.couperSuivi();
    this._position.set(null);
    this._erreur.set(null);
  }

  /** « Utiliser ma position actuelle » (Mon profil) : enregistre le lieu ici, aussitôt. */
  async enregistrerIci(lieu: LieuPersonnel): Promise<ResultatPosition> {
    const resultat = await this.navigateur.position();
    if (resultat.ok) {
      const { latitude, longitude, precisionM } = resultat.position;
      this.ecrire({ ...this._lieux(), [lieu]: { latitude, longitude, precisionM, le: horodatage(this.navigateur.maintenant()) } });
      this._position.set(resultat.position);
      this._erreur.set(null);
      // Le suivi repart : après un refus, celui du navigateur est arrêté pour de bon.
      this.couperSuivi();
      this.actualiserSuivi();
    } else if (resultat.erreur === 'refusee' || resultat.erreur === 'non-prise-en-charge') {
      this._position.set(null);
      this._erreur.set(resultat.erreur);
    }
    this.prevenir();
    return resultat;
  }

  oublier(lieu: LieuPersonnel): void {
    const lieux = { ...this._lieux() };
    delete lieux[lieu];
    this.ecrire(lieux);
    this.actualiserSuivi();
    this.prevenir();
  }

  private ecrire(lieux: MesLieux): void {
    this._lieux.set(lieux);
    if (Object.keys(lieux).length) ecrireJson(this.stockage, CLE_LIEUX, lieux);
    else effacer(this.stockage, CLE_LIEUX);
  }

  private actualiserSuivi(): void {
    const voulu = this.rappel !== null && (this.pourVitesse || Object.keys(this._lieux()).length > 0);
    if (voulu && !this.arretSuivi) this.arretSuivi = this.navigateur.suivrePosition((r) => this.recevoir(r));
    else if (!voulu) this.couperSuivi();
  }

  private couperSuivi(): void {
    this.arretSuivi?.();
    this.arretSuivi = null;
  }

  private recevoir(resultat: ResultatPosition): void {
    if (resultat.ok) {
      this._position.set(resultat.position);
      this._erreur.set(null);
    } else {
      this._erreur.set(resultat.erreur);
      // GPS lent ou momentanément perdu : la dernière position reste ; permission retirée : plus de position.
      if (resultat.erreur === 'refusee' || resultat.erreur === 'non-prise-en-charge') this._position.set(null);
    }
    this.prevenir();
  }

  /** Un relevé seulement si ce qui compte pour le contexte a changé : lieu reconnu et confiance. */
  private prevenir(): void {
    const signature = this.signatureCourante();
    if (signature === this.signature) return;
    this.signature = signature;
    this.rappel?.();
  }

  private signatureCourante(): string {
    const r = this.reconnu();
    return `${r ? `${r.lieu}:${r.confiance}` : 'manuel'}|${this.vitesseKmh() ?? '-'}|${this._erreur() ?? ''}`;
  }
}
