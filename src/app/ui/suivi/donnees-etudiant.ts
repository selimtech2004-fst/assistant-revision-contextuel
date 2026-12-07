/**
 * « Mes données » (Mon profil, /app) : sauvegarde complète en JSON, import d'une sauvegarde, effacement.
 * Après un import ou un effacement, tout ce qui lit la base est relu : profil, lieux, règles, cartes, résultats,
 * brouillon des annales. Effacer ramène au premier lancement (présentation et création du profil).
 */

import { Injectable, inject } from '@angular/core';

import { Localisation } from '../../context/sources/localisation';
import { ProfilEtudiant } from '../../context/sources/profil-etudiant';
import { ReglesLocales } from '../../context/sources/regles-locales';
import { Depot, Sauvegarde } from '../../donnees/depot';
import { horodatage } from '../../donnees/depot-stockage';
import { TAILLE_MAX_SAUVEGARDE, RefusSauvegarde, lireSauvegarde } from '../../donnees/sauvegarde';
import { SessionAnnales } from '../annales/session-annales';
import { SeanceFlashcards } from '../flashcards/seance-flashcards';
import { PositionsVideo } from '../video/positions-video';
import { PrevuMatin } from '../prevu-matin/prevu-matin';
import { Rappels } from '../rappels/rappels.service';
import { SuiviRevision } from './suivi-revision';

/** « synel-2026-12-06.json » (le format interne reste « revision-contexte.sauvegarde ») */
export function nomSauvegarde(d: Date): string {
  return `synel-${horodatage(d).slice(0, 10)}.json`;
}

/** « 1 profil, 12 cartes (2 à vous), 3 QCM, 1 épreuve d'annales, 9 séances, 2 lieux » */
export function resumeSauvegarde(s: Sauvegarde): string {
  const c = s.collections;
  const pluriel = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;
  const perso = c.flashcards.filter((x) => x.origine === 'etudiant').length;
  return [
    pluriel(c.profils.length, 'profil', 'profils'),
    `${pluriel(c.flashcards.length, 'carte', 'cartes')} (${perso} à vous)`,
    pluriel(c.resultatsQcm.length, 'QCM', 'QCM'),
    pluriel(c.resultatsAnnales.length, "épreuve d'annales", "épreuves d'annales"),
    pluriel(c.sessions.length, 'séance', 'séances'),
    pluriel(c.lieux.length, 'lieu', 'lieux'),
  ].join(', ');
}

@Injectable({ providedIn: 'root' })
export class DonneesEtudiant {
  private readonly depot = inject(Depot);
  private readonly profil = inject(ProfilEtudiant);
  private readonly localisation = inject(Localisation);
  private readonly regles = inject(ReglesLocales);
  private readonly suivi = inject(SuiviRevision);
  private readonly seance = inject(SeanceFlashcards);
  private readonly annales = inject(SessionAnnales);
  private readonly positionsVideo = inject(PositionsVideo);
  private readonly prevuMatin = inject(PrevuMatin);
  private readonly rappels = inject(Rappels);

  get persistant(): boolean {
    return this.depot.persistant;
  }

  /** Le fichier de sauvegarde (toutes les collections) et son nom. */
  async exporter(maintenant: Date): Promise<{ nom: string; texte: string; resume: string }> {
    await this.regles.enregistrement();
    const sauvegarde = await this.depot.exporter();
    return { nom: nomSauvegarde(maintenant), texte: `${JSON.stringify(sauvegarde, null, 2)}\n`, resume: resumeSauvegarde(sauvegarde) };
  }

  /** Remplace toutes les données ; lève RefusSauvegarde (rien n'est touché) si le fichier ne convient pas. */
  async importer(texte: string): Promise<string> {
    if (texte.length > TAILLE_MAX_SAUVEGARDE) throw new RefusSauvegarde('Fichier trop lourd pour une sauvegarde (plus de 10 Mo).');
    const sauvegarde = lireSauvegarde(texte);
    await this.depot.importer(sauvegarde);
    await this.recharger();
    return resumeSauvegarde(sauvegarde);
  }

  /** Efface tout ; au prochain accès, la base repart des JSON de public/data. */
  async effacerTout(): Promise<void> {
    await this.regles.enregistrement();
    await this.depot.effacerTout();
    await this.recharger();
  }

  private async recharger(): Promise<void> {
    await Promise.all([
      this.profil.recharger(),
      this.localisation.recharger(),
      this.suivi.recharger(),
      this.annales.recharger(),
      this.positionsVideo.recharger(),
      this.prevuMatin.recharger(),
      this.rappels.recharger(),
      this.regles.recharger(),
    ]);
    this.seance.actualiser();
  }
}
