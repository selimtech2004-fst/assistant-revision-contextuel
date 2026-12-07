/**
 * Base locale des tests. Sans ce fournisseur, chaque TestBed a son dépôt en mémoire, vide (jsdom n'a pas d'IndexedDB).
 * Avec lui, un même moteur passe d'un TestBed à l'autre : c'est le « prochain lancement » de l'application.
 */

import { HttpTestingController } from '@angular/common/http/testing';
import { Provider } from '@angular/core';

import flashcardsJson from '../../public/data/contenus/flashcards.json';
import matieresJson from '../../public/data/contenus/matieres.json';
import qcmJson from '../../public/data/contenus/qcm.json';
import videosJson from '../../public/data/contenus/videos.json';

import { CanalDiffusion } from '../app/donnees/canal';
import { FICHIERS_CONTENUS } from './contenus';
import { Depot } from '../app/donnees/depot';
import { depotEtudiant } from '../app/donnees/fournisseurs';
import { MoteurMemoire, MoteurStockage } from '../app/donnees/moteur';

export function fournirDepot(moteur: MoteurStockage = new MoteurMemoire()): Provider {
  return { provide: Depot, useFactory: () => depotEtudiant(moteur) };
}

/** Faux BroadcastChannel : un message part vers les autres canaux du même réseau, pas vers celui qui l'envoie. */
export class FauxCanal implements CanalDiffusion {
  private readonly ecouteurs = new Set<(e: MessageEvent) => void>();
  readonly envoyes: unknown[] = [];

  constructor(private readonly reseau: Set<FauxCanal> = new Set()) {
    reseau.add(this);
  }

  /** Un autre onglet sur le même réseau. */
  voisin(): FauxCanal {
    return new FauxCanal(this.reseau);
  }

  postMessage(message: unknown): void {
    this.envoyes.push(message);
    for (const autre of this.reseau) if (autre !== this) autre.recevoir(message);
  }

  recevoir(message: unknown): void {
    for (const e of this.ecouteurs) e(new MessageEvent('message', { data: message }));
  }

  addEventListener(_type: 'message', rappel: (e: MessageEvent) => void): void {
    this.ecouteurs.add(rappel);
  }

  removeEventListener(_type: 'message', rappel: (e: MessageEvent) => void): void {
    this.ecouteurs.delete(rappel);
  }

  close(): void {
    this.reseau.delete(this);
  }
}

/**
 * Répond aux lectures du suivi des révisions : flashcards.json (cartes du cours copiées dans la base au premier
 * accès) et qcm.json (questions par chapitre, pour les progrès). À appeler avant `http.verify()`.
 */
export function servirSuivi(http: HttpTestingController): void {
  for (const r of http.match('data/contenus/flashcards.json')) r.flush(structuredClone(flashcardsJson));
  for (const r of http.match('data/contenus/qcm.json')) r.flush(structuredClone(qcmJson));
  for (const r of http.match('data/contenus/matieres.json')) r.flush(structuredClone(matieresJson));
  for (const r of http.match('data/contenus/videos.json')) r.flush(structuredClone(videosJson));
}

/**
 * Répond à toutes les lectures de data/contenus/ (catalogue, cartes, QCM, résumés, annales de chaque matière), dans
 * n'importe quel ordre : /app lit la base, puis les contenus de la matière en cours. Un fichier inconnu reste en attente.
 */
export function servirContenus(http: HttpTestingController): void {
  const fichier = (url: string) => (url.startsWith('data/contenus/') ? url.slice('data/contenus/'.length) : '');
  for (const r of http.match((req) => fichier(req.url) in FICHIERS_CONTENUS)) {
    const corps = FICHIERS_CONTENUS[fichier(r.request.url)];
    // Téléchargements : le fichier tel quel (Blob), comme le réseau.
    if (r.request.responseType === 'blob') r.flush(new Blob([JSON.stringify(corps)], { type: 'application/json' }));
    else r.flush(structuredClone(corps) as object);
  }
}
