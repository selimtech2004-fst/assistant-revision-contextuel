/**
 * Curseurs manuels de la console : le présentateur règle chaque capteur à la main.
 * L'horloge simulée avance d'une seconde par seconde réelle (multipliée par `acceleration`),
 * pour que les durées des règles (« pendant 30 s ») s'écoulent aussi en mode manuel.
 */

import { Injectable, signal } from '@angular/core';

import {
  Appareil,
  ContexteBrut,
  Echantillon,
  GROUPE_VARIABLE,
  Mesure,
  Preferences,
  ValeurVariable,
  VariableBrute,
} from '../../modele';
import { enSecondes, versHeure } from '../horloge';
import { Auditeur, Diffuseur, SourceContexte } from './source';

export interface OptionsReglage {
  confiance?: number;
  /** Simule une permission refusée (ex. micro). */
  refus?: boolean;
}

@Injectable({ providedIn: 'root' })
export class SourceManuelle implements SourceContexte {
  static readonly PAS_MS = 1000;

  private readonly diffuseur = new Diffuseur();
  private readonly _courant = signal<Echantillon | null>(null);
  private readonly _actif = signal(false);
  private minuterie: ReturnType<typeof setInterval> | null = null;

  /** Dernier relevé envoyé. */
  readonly courant = this._courant.asReadonly();
  readonly actif = this._actif.asReadonly();
  /** Secondes simulées par seconde réelle. */
  readonly acceleration = signal(1);

  abonner(auditeur: Auditeur): () => void {
    return this.diffuseur.abonner(auditeur);
  }

  /** Part d'un relevé (souvent l'état courant d'un scénario) et démarre l'horloge. */
  demarrer(base: ContexteBrut, appareil: Appareil, preferences: Preferences): void {
    this.arreter();
    const depart: Echantillon = {
      heure: versHeure(this.secondesValides(base.heure)),
      plateforme: structuredClone(base.plateforme),
      utilisateur: structuredClone(base.utilisateur),
      environnement: structuredClone(base.environnement),
      libelle: 'Réglage manuel',
    };
    this.diffuseur.emettre({ type: 'reinitialisation', appareil, preferences });
    this.publier(depart);
    this._actif.set(true);
    this.minuterie = setInterval(() => this.avancer(), SourceManuelle.PAS_MS);
  }

  /** Change la valeur d'un capteur et envoie aussitôt un relevé. */
  modifier(variable: VariableBrute, valeur: ValeurVariable, options: OptionsReglage = {}): void {
    const courant = this.exiger();
    const groupe = GROUPE_VARIABLE[variable];
    const mesures = { ...(courant[groupe] as unknown as Record<string, Mesure<ValeurVariable>>) };
    const avant = mesures[variable];
    mesures[variable] = {
      valeur,
      source: avant.source,
      confiance: options.confiance ?? avant.confiance,
      ...(options.refus ? { refus: true } : {}),
    };
    this.publier({ ...courant, [groupe]: mesures } as Echantillon);
  }

  /** Règle l'horloge simulée (« HH:MM » ou « HH:MM:SS »). */
  reglerHeure(heure: string): void {
    const courant = this.exiger();
    this.publier({ ...courant, heure: versHeure(this.secondesValides(heure)) });
  }

  arreter(): void {
    if (this.minuterie !== null) clearInterval(this.minuterie);
    this.minuterie = null;
    this._actif.set(false);
  }

  private avancer(): void {
    const courant = this.exiger();
    const pas = Math.max(1, Math.round(this.acceleration()));
    this.publier({ ...courant, heure: versHeure(enSecondes(courant.heure) + pas) });
  }

  private publier(echantillon: Echantillon): void {
    this._courant.set(echantillon);
    this.diffuseur.emettre({ type: 'echantillon', echantillon });
  }

  private secondesValides(heure: string): number {
    const s = enSecondes(heure);
    if (Number.isNaN(s)) throw new Error(`Heure invalide : « ${heure} »`);
    return s;
  }

  private exiger(): Echantillon {
    const courant = this._courant();
    if (!courant) throw new Error('La source manuelle n’est pas démarrée.');
    return courant;
  }
}
