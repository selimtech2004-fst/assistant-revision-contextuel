/**
 * Contenus lus à la demande (public/data/contenus) : les résumés (mode soir, lecture, écoute), le sujet d'annales
 * (écran PC et téléphone) et le QCM.
 * Chargés une seule fois ; une erreur de lecture laisse simplement le contenu absent.
 */

import { Injectable, inject, signal } from '@angular/core';

import { ChargeurDonnees } from '../context/sources/chargeur-donnees';
import { PaquetQcm, Resume, SujetAnnales } from '../modele';

@Injectable({ providedIn: 'root' })
export class ContenusRevision {
  private readonly chargeur = inject(ChargeurDonnees);
  private readonly _resumes = signal<Resume[] | null>(null);
  private readonly _annales = signal<SujetAnnales | null>(null);
  private readonly _qcm = signal<PaquetQcm | null>(null);
  private readonly enCours = new Set<'resumes' | 'annales' | 'qcm'>();

  readonly resumes = this._resumes.asReadonly();
  readonly annales = this._annales.asReadonly();
  readonly qcm = this._qcm.asReadonly();

  chargerResumes(): void {
    if (this._resumes() || this.enCours.has('resumes')) return;
    this.enCours.add('resumes');
    this.chargeur
      .resumes()
      .then((r) => this._resumes.set(r))
      .catch(() => this.enCours.delete('resumes'));
  }

  chargerQcm(): void {
    if (this._qcm() || this.enCours.has('qcm')) return;
    this.enCours.add('qcm');
    this.chargeur
      .qcm()
      .then((q) => this._qcm.set(q))
      .catch(() => this.enCours.delete('qcm'));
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
