/** Faux navigateur pour les tests de la source « navigateur » et de /app : heure, réseau et batterie réglables à la main. */

import { Batterie, Changement, EcranNavigateur, Navigateur } from '../app/context/sources/navigateur';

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
  private readonly rappels = new Set<(quoi: Changement) => void>();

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

  /** Simule un événement du navigateur (online/offline, batterie, redimensionnement). */
  changer(quoi: Changement): void {
    for (const r of [...this.rappels]) r(quoi);
  }

  avancer(secondes: number): void {
    this.date = new Date(this.date.getTime() + secondes * 1000);
  }
}
