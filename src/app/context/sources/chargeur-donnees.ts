/** Lecture des fichiers JSON de public/data (chemins relatifs : fonctionne aussi sous GitHub Pages). */

import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import {
  CatalogueActivites,
  FichierRegles,
  PaquetFlashcards,
  PaquetQcm,
  ReferenceScenario,
  Resume,
  Scenario,
  SujetAnnales,
} from '../../modele';

@Injectable({ providedIn: 'root' })
export class ChargeurDonnees {
  private readonly http = inject(HttpClient);

  async regles(): Promise<FichierRegles> {
    const regles = await this.lire<FichierRegles>('rules.json');
    if (!regles || !Array.isArray(regles.regles) || typeof regles.seuilConfiance !== 'number') {
      throw new Error('rules.json invalide : « regles » ou « seuilConfiance » manquant.');
    }
    return regles;
  }

  listeScenarios(): Promise<ReferenceScenario[]> {
    return this.lire<ReferenceScenario[]>('scenarios/index.json');
  }

  async scenario(fichier: string): Promise<Scenario> {
    if (!/^[\w-]+\.json$/.test(fichier)) throw new Error(`Nom de scénario invalide : « ${fichier} »`);
    const scenario = await this.lire<Scenario>(`scenarios/${fichier}`);
    if (!scenario || !Array.isArray(scenario.echantillons) || scenario.echantillons.length === 0) {
      throw new Error(`Scénario invalide : ${fichier} ne contient aucun échantillon.`);
    }
    if (!scenario.echantillons.some((e) => !e.cachee)) {
      throw new Error(`Scénario invalide : ${fichier} n'a aucun état visible.`);
    }
    return scenario;
  }

  catalogue(): Promise<CatalogueActivites> {
    return this.lire('contenus/activites.json');
  }

  flashcards(): Promise<PaquetFlashcards> {
    return this.lire('contenus/flashcards.json');
  }

  annales(): Promise<SujetAnnales> {
    return this.lire('contenus/annales.json');
  }

  resumes(): Promise<Resume[]> {
    return this.lire('contenus/resumes.json');
  }

  qcm(): Promise<PaquetQcm> {
    return this.lire('contenus/qcm.json');
  }

  private lire<T>(chemin: string): Promise<T> {
    return firstValueFrom(this.http.get<T>(`data/${chemin}`));
  }
}
