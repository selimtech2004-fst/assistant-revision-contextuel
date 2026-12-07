/** Fausse notification pour les tests des rappels : permission réglable, notifications et sons comptés, clic simulé. */

import { ALERTES, Alertes, EtatPermission, NotificationRappel } from '../app/ui/rappels/alertes';

export class FaussesAlertes implements Alertes {
  etat: EtatPermission = 'accordee';
  /** Réponse de l'étudiant à la demande du navigateur. */
  reponse: EtatPermission = 'accordee';
  demandes = 0;
  sons = 0;
  readonly notifications: NotificationRappel[] = [];
  private clic: ((id: string) => void) | null = null;

  permission(): EtatPermission {
    return this.etat;
  }

  async demander(): Promise<EtatPermission> {
    this.demandes++;
    this.etat = this.reponse;
    return this.etat;
  }

  async notifier(n: NotificationRappel): Promise<boolean> {
    if (this.etat !== 'accordee') return false;
    this.notifications.push(n);
    return true;
  }

  sonner(): void {
    this.sons++;
  }

  preparerSon(): void {
    // Rien à préparer.
  }

  ecouterClics(rappel: (id: string) => void): void {
    this.clic = rappel;
  }

  /** Clic sur la notification. */
  cliquer(id: string): void {
    this.clic?.(id);
  }
}

export const fournirAlertes = (alertes: FaussesAlertes) => ({ provide: ALERTES, useValue: alertes });
