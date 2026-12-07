/**
 * Lecture des fichiers JSON de public/data (chemins relatifs : fonctionne aussi sous GitHub Pages).
 * rules.json et flashcards.json sont lus une fois par page (règles en vigueur et initialisation de la base
 * locale les demandent tous les deux) ; une lecture qui échoue sera retentée.
 * Sans réseau, un fichier téléchargé (écran Téléchargements) est relu dans le magasin de fichiers.
 */

import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import {
  CatalogueActivites,
  CatalogueVideos,
  FichierRegles,
  ListeMatieres,
  MATIERE_PERVASIVE,
  Matiere,
  PaquetFlashcards,
  PaquetQcm,
  ReferenceScenario,
  Resume,
  Scenario,
  FichierAnnales,
} from '../../modele';
import { MAGASIN_FICHIERS } from '../../donnees/magasin-fichiers';

/** « reseaux/qcm.json » → « contenus/reseaux/qcm.json » ; refuse tout chemin qui sortirait de contenus/. */
export function cheminContenu(fichier: string): string {
  if (!/^[a-z0-9-]+(\/[a-z0-9-]+)*\.json$/.test(fichier)) throw new Error(`Fichier de contenu invalide : « ${fichier} »`);
  return `contenus/${fichier}`;
}

@Injectable({ providedIn: 'root' })
export class ChargeurDonnees {
  private readonly http = inject(HttpClient);
  private readonly magasin = inject(MAGASIN_FICHIERS);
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

  /** Fichiers d'une matière (matieres.json) ; sans argument, ceux d'Informatique pervasive. */
  catalogue(fichier = MATIERE_PERVASIVE.fichiers.activites): Promise<CatalogueActivites> {
    return this.lire(cheminContenu(fichier));
  }

  flashcards(fichier = MATIERE_PERVASIVE.fichiers.flashcards): Promise<PaquetFlashcards> {
    return this.lireUneFois(cheminContenu(fichier));
  }

  /** Sujets d'annales d'une matière (annales.json) : au moins un sujet, chacun avec ses exercices. */
  async annales(fichier = MATIERE_PERVASIVE.fichiers.annales!): Promise<FichierAnnales> {
    const annales = await this.lire<FichierAnnales>(cheminContenu(fichier));
    if (!annales || !Array.isArray(annales.sujets) || !annales.sujets.length || annales.sujets.some((s) => !Array.isArray(s?.exercices))) {
      throw new Error(`${fichier} invalide : « sujets » manquant.`);
    }
    return annales;
  }

  resumes(fichier = MATIERE_PERVASIVE.fichiers.resumes): Promise<Resume[]> {
    return this.lire(cheminContenu(fichier));
  }

  qcm(fichier = MATIERE_PERVASIVE.fichiers.qcm): Promise<PaquetQcm> {
    return this.lire(cheminContenu(fichier));
  }

  /** Vidéos d'une matière (videos.json) : titres, fichiers sous data/videos/, sous-titres. */
  async videos(fichier = MATIERE_PERVASIVE.fichiers.videos!): Promise<CatalogueVideos> {
    const catalogue = await this.lire<CatalogueVideos>(cheminContenu(fichier));
    if (!catalogue || !Array.isArray(catalogue.videos)) throw new Error(`${fichier} invalide : « videos » manquant.`);
    return catalogue;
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

  /** Le réseau d'abord (contenus à jour), puis la copie téléchargée ; sans copie, l'erreur du réseau. */
  private async lire<T>(chemin: string): Promise<T> {
    try {
      return await firstValueFrom(this.http.get<T>(`data/${chemin}`));
    } catch (e) {
      const copie = await this.magasin.lire(`data/${chemin}`).catch(() => null);
      if (!copie) throw e;
      return JSON.parse(await copie.text()) as T;
    }
  }
}
