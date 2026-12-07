/**
 * La carte de « Mes lieux », vue par l'application : afficher les lieux (repère et cercle du rayon), la position
 * actuelle, se centrer, signaler un clic ou un repère déplacé. Leaflet et les tuiles OpenStreetMap la dessinent
 * (`carte-leaflet.ts`, chargé à la demande) ; les tests fournissent une fausse carte par `FABRIQUE_CARTE`.
 */

import { InjectionToken } from '@angular/core';

import { LieuPersonnel } from '../../context/sources/mes-lieux';

export interface Coordonnees {
  latitude: number;
  longitude: number;
}

export interface PointCarte extends Coordonnees {
  lieu: LieuPersonnel;
  nom: string;
  /** Lettre du repère : M, C, B. */
  lettre: string;
  rayonM: number;
}

export interface OptionsCarte {
  centre: Coordonnees;
  zoom: number;
  surClic(point: Coordonnees): void;
  surDeplacement(lieu: LieuPersonnel, point: Coordonnees): void;
  /** Des tuiles n'arrivent pas (réseau coupé, serveur muet) / arrivent de nouveau. */
  surTuiles(ok: boolean): void;
}

export interface VueCarte {
  afficher(points: readonly PointCarte[], ici: (Coordonnees & { precisionM: number }) | null): void;
  centrer(point: Coordonnees, zoom?: number): void;
  /** Cadre tous les lieux (et leur rayon). */
  cadrer(points: readonly PointCarte[]): void;
  centre(): Coordonnees;
  /** La taille du conteneur a changé (écran ouvert, rotation). */
  ajuster(): void;
  detruire(): void;
}

export type FabriqueCarte = (element: HTMLElement, options: OptionsCarte) => Promise<VueCarte>;

/** Vue par défaut à l'ouverture, sans lieu ni position : Tunis. */
export const CENTRE_PAR_DEFAUT: Coordonnees = { latitude: 36.8065, longitude: 10.1815 };
export const ZOOM_PAR_DEFAUT = 12;
/** Zoom d'un lieu seul ou d'une adresse choisie : la rue est lisible. */
export const ZOOM_LIEU = 16;

export const FABRIQUE_CARTE = new InjectionToken<FabriqueCarte>('Fabrique de la carte de Mes lieux', {
  providedIn: 'root',
  factory: () => (element, options) => import('./carte-leaflet').then((m) => m.creerCarteLeaflet(element, options)),
});
