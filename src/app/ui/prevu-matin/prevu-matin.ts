/**
 * « Prévu hier soir » : en mode soir, l'accueil propose pour le matin la version courte la plus brève du catalogue
 * (« QCM rapide de 5 min »). La proposition est gardée dans la base locale (collection « parametres »,
 * « prevu-matin ») et revient en tête de l'accueil à la première ouverture de jour (06:00–22:00), avec Commencer et
 * Ignorer. Prévue avant minuit, elle vaut pour ce jour-là et le lendemain ; prévue après minuit, pour ce matin-là.
 * /demo a sa propre instance (FOURNISSEURS_DEMONSTRATION), sur son dépôt en mémoire.
 */

import { Injectable, inject, signal } from '@angular/core';

import { HorlogeApplication } from '../../context/horloge-application';
import { dateLocale, ecartJours } from '../../context/sources/releve-navigateur';
import { Depot } from '../../donnees/depot';
import { horodatage } from '../../donnees/depot-stockage';

export const PARAMETRE_PREVU = 'prevu-matin';
/** La nuit (mode soir) va de 22:00 à 06:00 : la carte n'apparaît qu'en dehors. */
export const DEBUT_JOUR_H = 6;
export const DEBUT_NUIT_H = 22;

export interface Prevu {
  /** Activité du catalogue dont on ouvre la version courte. */
  activite: string;
  /** « QCM rapide » */
  titre: string;
  dureeMin: number;
  /** Quand elle a été prévue (horloge de l'application, « AAAA-MM-JJTHH:MM:SS »). */
  le: string;
}

/** 22:00–06:00 (la plage du mode soir de rules.json). */
export function estNuit(heure: string): boolean {
  const h = Number(heure.slice(0, 2));
  return h >= DEBUT_NUIT_H || h < DEBUT_JOUR_H;
}

/** Prévue après minuit (« ce matin ») plutôt qu'en soirée (« demain matin »). */
export function apresMinuit(heure: string): boolean {
  return Number(heure.slice(0, 2)) < DEBUT_JOUR_H;
}

/** Date (« AAAA-MM-JJ ») du soir auquel appartient cet instant : la veille pour une heure d'avant 06:00. */
export function soireeDe(date: string, heure: string): string {
  const [a, m, j] = date.split('-').map(Number);
  return dateLocale(new Date(a, m - 1, j - (apresMinuit(heure) ? 1 : 0)));
}

/**
 * La carte s'affiche de jour, le jour même (démonstration : S3 puis S1, ou l'heure réglée dans /app) ou le lendemain
 * d'une proposition faite en soirée ; seulement le jour même pour une proposition faite après minuit.
 */
export function prevuVisible(p: Prevu, maintenant: Date): boolean {
  const heure = heureCourte(maintenant);
  if (estNuit(heure)) return false;
  const passes = -ecartJours(p.le.slice(0, 10), maintenant);
  return passes >= 0 && passes <= (apresMinuit(p.le.slice(11, 16)) ? 0 : 1);
}

function heureCourte(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function validerPrevu(brut: unknown): Prevu | null {
  if (typeof brut !== 'object' || brut === null) return null;
  const p = brut as Record<string, unknown>;
  return typeof p['activite'] === 'string' &&
    typeof p['titre'] === 'string' &&
    typeof p['dureeMin'] === 'number' &&
    p['dureeMin'] > 0 &&
    typeof p['le'] === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(p['le'])
    ? { activite: p['activite'], titre: p['titre'], dureeMin: p['dureeMin'], le: p['le'] }
    : null;
}

@Injectable({ providedIn: 'root' })
export class PrevuMatin {
  private readonly depot = inject(Depot);
  private readonly horloge = inject(HorlogeApplication);
  private readonly _prevu = signal<Prevu | null>(null);
  private chargement: Promise<void> | null = null;

  readonly prevu = this._prevu.asReadonly();

  charger(): Promise<void> {
    this.chargement ??= this.depot.parametres
      .lire(PARAMETRE_PREVU)
      .then((p) => this._prevu.set(validerPrevu(p?.valeur)))
      .catch(() => {
        this.chargement = null;
      });
    return this.chargement;
  }

  /** Après un import ou « Tout effacer ». */
  recharger(): Promise<void> {
    this.chargement = null;
    return this.charger();
  }

  /** Le soir : garde la proposition (une seule ; la même activité la même nuit n'est pas réécrite). */
  async prevoir(activite: string, titre: string, dureeMin: number): Promise<void> {
    await this.charger();
    const maintenant = this.horloge.maintenant();
    const avant = this._prevu();
    if (avant && avant.activite === activite && avant.titre === titre && memeNuit(avant.le, maintenant)) return;
    const prevu: Prevu = { activite, titre, dureeMin, le: horodatage(maintenant) };
    this._prevu.set(prevu);
    await this.depot.parametres.enregistrer({ id: PARAMETRE_PREVU, valeur: prevu });
  }

  /** Commencée ou ignorée : la carte disparaît. */
  async retirer(): Promise<void> {
    this._prevu.set(null);
    await this.depot.parametres.supprimer(PARAMETRE_PREVU);
  }
}

/** Même nuit : même soirée (22:30 et 01:00 le lendemain sont la même nuit). */
function memeNuit(le: string, maintenant: Date): boolean {
  return soireeDe(le.slice(0, 10), le.slice(11, 16)) === soireeDe(dateLocale(maintenant), heureCourte(maintenant));
}
