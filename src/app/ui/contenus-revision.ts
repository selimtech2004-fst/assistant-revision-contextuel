/**
 * Contenus de la matière en cours, lus à la demande (public/data/contenus, chemins de matieres.json) : les résumés
 * (mode soir, lecture, écoute), les sujets d'annales (écran PC et téléphone), le QCM et les vidéos (Activités).
 * Chaque contenu est lu une fois par matière ; une erreur de lecture le laisse absent (il sera redemandé).
 * Changer de matière vide les contenus et relit ceux qui avaient déjà été demandés. Une matière sans annales
 * (`fichiers.annales` null) n'en a simplement pas.
 * /demo a sa propre instance (FOURNISSEURS_DEMONSTRATION), qui reste sur Informatique pervasive.
 */

import { Injectable, inject, signal } from '@angular/core';

import { ChargeurDonnees } from '../context/sources/chargeur-donnees';
import { CatalogueVideos, FichierAnnales, MATIERE_PERVASIVE, Matiere, PaquetQcm, Resume } from '../modele';

type Contenu = 'resumes' | 'annales' | 'qcm' | 'videos';

@Injectable({ providedIn: 'root' })
export class ContenusRevision {
  private readonly chargeur = inject(ChargeurDonnees);
  private readonly _matiere = signal<Matiere>(MATIERE_PERVASIVE);
  private readonly _resumes = signal<Resume[] | null>(null);
  private readonly _annales = signal<FichierAnnales | null>(null);
  private readonly _qcm = signal<PaquetQcm | null>(null);
  private readonly _videos = signal<CatalogueVideos | null>(null);
  private readonly enCours = new Set<Contenu>();
  /** Contenus déjà demandés : relus après un changement de matière. */
  private readonly demandes = new Set<Contenu>();

  /** Matière dont les contenus sont servis. */
  readonly matiere = this._matiere.asReadonly();
  readonly resumes = this._resumes.asReadonly();
  readonly annales = this._annales.asReadonly();
  readonly qcm = this._qcm.asReadonly();
  readonly videos = this._videos.asReadonly();

  /** Autre matière : les contenus de la précédente disparaissent, ceux déjà demandés sont relus. */
  choisirMatiere(matiere: Matiere): void {
    if (matiere.id === this._matiere().id && matiere.fichiers === this._matiere().fichiers) return;
    this._matiere.set(matiere);
    this._resumes.set(null);
    this._annales.set(null);
    this._qcm.set(null);
    this._videos.set(null);
    this.enCours.clear();
    if (this.demandes.has('resumes')) this.chargerResumes();
    if (this.demandes.has('annales')) this.chargerAnnales();
    if (this.demandes.has('qcm')) this.chargerQcm();
    if (this.demandes.has('videos')) this.chargerVideos();
  }

  chargerResumes(): void {
    this.charger('resumes', this._resumes, (f) => this.chargeur.resumes(f.resumes));
  }

  chargerQcm(): void {
    this.charger('qcm', this._qcm, (f) => this.chargeur.qcm(f.qcm));
  }

  /** Une matière sans vidéo (`fichiers.videos` absent) n'en a simplement pas. */
  chargerVideos(): void {
    this.charger('videos', this._videos, (f) => (f.videos ? this.chargeur.videos(f.videos) : null));
  }

  chargerAnnales(): void {
    this.charger('annales', this._annales, (f) => (f.annales ? this.chargeur.annales(f.annales) : null));
  }

  private charger<T>(
    contenu: Contenu,
    cible: { (): T | null; set(v: T | null): void },
    lire: (fichiers: Matiere['fichiers']) => Promise<T> | null,
  ): void {
    this.demandes.add(contenu);
    if (cible() || this.enCours.has(contenu)) return;
    const matiere = this._matiere();
    const lecture = lire(matiere.fichiers);
    if (!lecture) return;
    this.enCours.add(contenu);
    lecture
      .then((valeur) => {
        // Réponse d'une matière quittée entre-temps : ignorée.
        if (this._matiere() === matiere) cible.set(valeur);
      })
      .catch(() => {
        if (this._matiere() === matiere) this.enCours.delete(contenu);
      });
  }
}
