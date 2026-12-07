/**
 * « Mes lieux » et la position du navigateur (/app).
 *
 * - Les lieux (maison, campus, bibliothèque) sont enregistrés depuis « Mon profil » avec « Utiliser ma position
 *   actuelle », un clic sur la carte ou une adresse cherchée, dans la base locale de ce navigateur (dépôt, collection
 *   « lieux »), jamais envoyés. Chacun a son rayon de reconnaissance (150 m par défaut, réglable).
 * - La source « navigateur » demande le suivi de la position ; il ne démarre que si au moins un lieu est
 *   enregistré : sans lieu, rien n'est demandé au navigateur, pas de demande de permission à l'ouverture.
 * - Le suivi sert aussi à la vitesse réelle (simulateur de /app, vitesse sur « réel ») : il tourne alors même sans lieu.
 * - Quand le lieu reconnu (ou sa confiance), ou la vitesse, change, la source est prévenue et envoie aussitôt un relevé.
 *   Sans permission, ou hors de vos lieux, le lieu reste celui du panneau « Contexte » (manuel).
 */

import { Injectable, computed, inject, signal } from '@angular/core';

import {
  ADRESSE_MAX,
  LieuEnregistre,
  LieuPersonnel,
  LieuReconnu,
  MesLieux,
  PositionGps,
  bornerRayon,
  parDistance,
  reconnaitreLieu,
  validerLieux,
} from './mes-lieux';
import { ErreurPosition, NAVIGATEUR, ResultatPosition } from './navigateur';
import { Depot } from '../../donnees/depot';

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
  private readonly depot = inject(Depot);
  private readonly _lieux = signal<MesLieux>({});
  private chargement: Promise<void> | null = null;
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
      const rayonM = this._lieux()[lieu]?.rayonM;
      void this.ecrire(lieu, {
        latitude,
        longitude,
        precisionM,
        le: horodatage(this.navigateur.maintenant()),
        ...(rayonM !== undefined ? { rayonM } : {}),
      });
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

  /**
   * Clic sur la carte (ou marqueur déplacé), ou adresse choisie dans la recherche : le lieu est placé là, aussitôt.
   * Le point est exact (précision 0) ; le rayon déjà réglé est gardé.
   */
  placer(lieu: LieuPersonnel, point: { latitude: number; longitude: number }, adresse: string | null = null): Promise<void> {
    const rayonM = this._lieux()[lieu]?.rayonM;
    const texte = adresse?.trim().slice(0, ADRESSE_MAX);
    const promesse = this.ecrire(lieu, {
      latitude: Math.round(point.latitude * 1e6) / 1e6,
      longitude: Math.round(point.longitude * 1e6) / 1e6,
      precisionM: 0,
      le: horodatage(this.navigateur.maintenant()),
      origine: texte ? 'adresse' : 'carte',
      ...(texte ? { adresse: texte } : {}),
      ...(rayonM !== undefined ? { rayonM } : {}),
    });
    this.actualiserSuivi();
    this.prevenir();
    return promesse;
  }

  /** Rayon de reconnaissance d'un lieu enregistré (50 à 500 m, pas de 25 m). */
  reglerRayon(lieu: LieuPersonnel, rayonM: number): Promise<void> {
    const point = this._lieux()[lieu];
    if (!point) return Promise.resolve();
    const promesse = this.ecrire(lieu, { ...point, rayonM: bornerRayon(rayonM) });
    this.prevenir();
    return promesse;
  }

  oublier(lieu: LieuPersonnel): Promise<void> {
    const lieux = { ...this._lieux() };
    delete lieux[lieu];
    this._lieux.set(lieux);
    this.actualiserSuivi();
    this.prevenir();
    return this.depot.lieux.supprimer(lieu);
  }

  /** Lit « Mes lieux » dans la base (une fois ; `recharger` après un import ou un effacement). */
  charger(): Promise<void> {
    this.chargement ??= this.depot.lieux
      .lister()
      .then((liste) => {
        this._lieux.set(validerLieux(Object.fromEntries(liste.map(({ id, ...point }) => [id, point]))));
        this.actualiserSuivi();
        this.prevenir();
      })
      .catch((e: unknown) => {
        this.chargement = null;
        throw e;
      });
    return this.chargement;
  }

  recharger(): Promise<void> {
    this.chargement = null;
    return this.charger();
  }

  private ecrire(lieu: LieuPersonnel, point: LieuEnregistre): Promise<void> {
    this._lieux.update((l) => ({ ...l, [lieu]: point }));
    // Base refusée : le lieu reste connu pendant cette visite.
    return this.depot.lieux.enregistrer({ id: lieu, ...point }).then(
      () => undefined,
      () => undefined,
    );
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
