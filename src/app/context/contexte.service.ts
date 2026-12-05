/**
 * Chaîne de traitement du contexte : source → acquisition → gestionnaire de contexte.
 * Expose le contexte interprété en signaux pour la console et les écrans.
 */

import { Injectable, signal } from '@angular/core';

import { ContexteInterprete, Correction, Echantillon, FichierRegles, Preferences } from '../modele';
import { ContexteAcquis, acquerir } from './acquisition/acquisition';
import { GestionnaireContexte } from './context-manager/gestionnaire-contexte';
import { EvenementSource, SourceContexte } from './sources/source';

@Injectable({ providedIn: 'root' })
export class ContexteService {
  private regles: FichierRegles | null = null;
  private gestionnaire: GestionnaireContexte | null = null;
  private dernierAcquis: ContexteAcquis | null = null;
  private desabonner: (() => void) | null = null;

  private readonly _courant = signal<ContexteInterprete | null>(null);
  private readonly _historique = signal<ContexteInterprete[]>([]);
  private readonly _echantillon = signal<Echantillon | null>(null);
  private readonly _preferences = signal<Preferences | null>(null);

  readonly courant = this._courant.asReadonly();
  /** Tous les contextes interprétés depuis la dernière réinitialisation. */
  readonly historique = this._historique.asReadonly();
  /** Dernier relevé brut reçu. */
  readonly echantillon = this._echantillon.asReadonly();
  readonly preferences = this._preferences.asReadonly();

  configurer(regles: FichierRegles): void {
    this.regles = regles;
    this.gestionnaire = null;
    this.dernierAcquis = null;
    this.vider();
  }

  /** Branche une source (lecteur de scénario ou curseurs manuels) ; débranche la précédente. */
  ecouter(source: SourceContexte): void {
    this.desabonner?.();
    this.desabonner = source.abonner((evenement) => this.recevoir(evenement));
  }

  recevoir(evenement: EvenementSource): void {
    if (evenement.type === 'reinitialisation') {
      if (!this.regles) throw new Error('Règles non chargées : appeler configurer() avant la lecture.');
      this.gestionnaire = new GestionnaireContexte(this.regles, evenement.appareil);
      this.dernierAcquis = null;
      this.vider();
      this._preferences.set(evenement.preferences);
      return;
    }
    if (!this.gestionnaire) throw new Error('Aucune réinitialisation reçue avant le premier relevé.');
    const e = evenement.echantillon;
    if (e.correction) this.gestionnaire.corriger(e.correction, e.heure);
    this.dernierAcquis = acquerir(e);
    this._echantillon.set(e);
    this.publier(this.gestionnaire.traiter(this.dernierAcquis), false);
  }

  /** Réponse de l'étudiant (« Où êtes-vous ? », « Lieu bruyant ? ») : appliquée tout de suite au dernier relevé. */
  corriger(correction: Correction): void {
    if (!this.gestionnaire || !this.dernierAcquis) throw new Error('Aucun contexte à corriger.');
    this.gestionnaire.corriger(correction, this.dernierAcquis.heure);
    this.publier(this.gestionnaire.traiter(this.dernierAcquis), true);
  }

  private publier(contexte: ContexteInterprete, remplacer: boolean): void {
    this._courant.set(contexte);
    this._historique.update((h) => {
      const suite = remplacer ? [...h.slice(0, -1), contexte] : [...h, contexte];
      // Source en temps réel (/app) : on ne garde que les 2 000 derniers contextes.
      return suite.length > 2000 ? suite.slice(-2000) : suite;
    });
  }

  private vider(): void {
    this._courant.set(null);
    this._historique.set([]);
    this._echantillon.set(null);
  }
}
