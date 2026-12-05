/**
 * Contenus lus à la demande (public/data/contenus) : les résumés pour le mode soir, le sujet d'annales pour l'écran PC.
 * Chargés une seule fois ; une erreur de lecture laisse simplement le contenu absent.
 */

import { Injectable, inject, signal } from '@angular/core';

import { ChargeurDonnees } from '../context/sources/chargeur-donnees';
import { Resume, SujetAnnales } from '../modele';

@Injectable({ providedIn: 'root' })
export class ContenusRevision {
  private readonly chargeur = inject(ChargeurDonnees);
  private readonly _resumes = signal<Resume[] | null>(null);
  private readonly _annales = signal<SujetAnnales | null>(null);
  private readonly enCours = new Set<'resumes' | 'annales'>();

  readonly resumes = this._resumes.asReadonly();
  readonly annales = this._annales.asReadonly();

  chargerResumes(): void {
    if (this._resumes() || this.enCours.has('resumes')) return;
    this.enCours.add('resumes');
    this.chargeur
      .resumes()
      .then((r) => this._resumes.set(r))
      .catch(() => this.enCours.delete('resumes'));
  }

  chargerAnnales(): void {
    if (this._annales() || this.enCours.has('annales')) return;
    this.enCours.add('annales');
    this.chargeur
      .annales()
      .then((a) => this._annales.set(a))
      .catch(() => this.enCours.delete('annales'));
  }
}
