/** Faux navigateur pour les tests de la source « navigateur » et de /app : heure, réseau, batterie et position réglables à la main. */

import { PositionGps } from '../app/context/sources/mes-lieux';
import { Batterie, Changement, EcranNavigateur, Navigateur, ResultatMicro, ResultatPosition } from '../app/context/sources/navigateur';

/** Quelque part à Tunis, à ± 15 m. */
export const POSITION_MAISON: PositionGps = { latitude: 36.8, longitude: 10.18, precisionM: 15 };
/** À 4,2 km de la maison. */
export const POSITION_CAMPUS: PositionGps = { latitude: 36.838, longitude: 10.18, precisionM: 15 };


export class FauxNavigateur implements Navigateur {
  /** Lundi 7 décembre 2026, 08:30:00 (heure locale). */
  date = new Date(2026, 11, 7, 8, 30, 0);
  ecranCourant: EcranNavigateur = { largeur: 390, hauteur: 844, tactile: true };
  connecte = true;
  type: string | null = 'wifi';
  batterieCourante: Batterie | null = { niveau: 80, enCharge: false };
  /** Réponse du serveur à « Réessayer ». */
  serveurRepond = true;
  /** Nombre de requêtes envoyées au serveur. */
  verifications = 0;
  /** Réponse du GPS : position, ou erreur (permission refusée…). */
  gps: ResultatPosition = { ok: true, position: POSITION_MAISON };
  /** Nombre de demandes « Utiliser ma position actuelle ». */
  demandesPosition = 0;
  /** Écoutes du micro en cours. */
  readonly micros = new Set<(resultat: ResultatMicro) => void>();
  private readonly rappels = new Set<(quoi: Changement) => void>();
  private readonly suivis = new Set<(resultat: ResultatPosition) => void>();

  /** Suivis de position en cours. */
  get suivisPosition(): number {
    return this.suivis.size;
  }

  get abonnes(): number {
    return this.rappels.size;
  }

  maintenant(): Date {
    return new Date(this.date);
  }

  ecran(): EcranNavigateur {
    return { ...this.ecranCourant };
  }

  enLigne(): boolean {
    return this.connecte;
  }

  typeConnexion(): string | null {
    return this.type;
  }

  batterie(): Promise<Batterie | null> {
    return Promise.resolve(this.batterieCourante ? { ...this.batterieCourante } : null);
  }

  joindreServeur(): Promise<boolean> {
    this.verifications++;
    return Promise.resolve(this.serveurRepond);
  }

  surChangement(rappel: (quoi: Changement) => void): () => void {
    this.rappels.add(rappel);
    return () => this.rappels.delete(rappel);
  }

  position(): Promise<ResultatPosition> {
    this.demandesPosition++;
    return Promise.resolve(structuredClone(this.gps));
  }

  /** Comme watchPosition : la première réponse arrive un peu après. */
  suivrePosition(rappel: (resultat: ResultatPosition) => void): () => void {
    this.suivis.add(rappel);
    queueMicrotask(() => this.suivis.has(rappel) && rappel(structuredClone(this.gps)));
    return () => this.suivis.delete(rappel);
  }

  ecouterMicro(rappel: (resultat: ResultatMicro) => void): () => void {
    this.micros.add(rappel);
    return () => this.micros.delete(rappel);
  }

  /** Le micro entend ce niveau (dB), ou renvoie une erreur (permission refusée…). */
  entendre(resultat: ResultatMicro | number): void {
    const r: ResultatMicro = typeof resultat === 'number' ? { ok: true, db: resultat } : resultat;
    for (const m of [...this.micros]) m(r);
  }

  /** Simule un déplacement ou une erreur du GPS, envoyé aux suivis en cours. */
  deplacer(gps: ResultatPosition | PositionGps): void {
    this.gps = 'ok' in gps ? gps : { ok: true, position: gps };
    for (const r of [...this.suivis]) r(structuredClone(this.gps));
  }

  /** Simule un événement du navigateur (online/offline, batterie, redimensionnement). */
  changer(quoi: Changement): void {
    for (const r of [...this.rappels]) r(quoi);
  }

  avancer(secondes: number): void {
    this.date = new Date(this.date.getTime() + secondes * 1000);
  }
}
