/**
 * Lecture des fichiers JSON de public/data (chemins relatifs : fonctionne aussi sous GitHub Pages).
 * rules.json et flashcards.json sont lus une fois par page (règles en vigueur et initialisation de la base
 * locale les demandent tous les deux) ; une lecture qui échoue sera retentée.
 */

import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import {
  CatalogueActivites,
  FichierRegles,
  ListeMatieres,
  Matiere,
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
  private readonly memoire = new Map<string, Promise<unknown>>();

  async regles(): Promise<FichierRegles> {
    const regles = await this.lireUneFois<FichierRegles>('rules.json');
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

  /** Matières proposées dans le profil (matieres.json), lues une fois par page. */
  async matieres(): Promise<Matiere[]> {
    const liste = await this.lireUneFois<ListeMatieres>('contenus/matieres.json');
    if (!liste || !Array.isArray(liste.matieres) || liste.matieres.length === 0) {
      throw new Error('matieres.json invalide : aucune matière.');
    }
    return liste.matieres;
  }

  catalogue(): Promise<CatalogueActivites> {
    return this.lire('contenus/activites.json');
  }

  flashcards(): Promise<PaquetFlashcards> {
    return this.lireUneFois('contenus/flashcards.json');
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

  private lireUneFois<T>(chemin: string): Promise<T> {
    let lecture = this.memoire.get(chemin) as Promise<T> | undefined;
    if (!lecture) {
      lecture = this.lire<T>(chemin).catch((e: unknown) => {
        this.memoire.delete(chemin);
        throw e;
      });
      this.memoire.set(chemin, lecture);
    }
    return lecture;
  }

  private lire<T>(chemin: string): Promise<T> {
    return firstValueFrom(this.http.get<T>(`data/${chemin}`));
  }
}
