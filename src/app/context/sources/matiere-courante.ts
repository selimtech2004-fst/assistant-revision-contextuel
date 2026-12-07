/**
 * Matières de l'étudiant (/app) : la liste de matieres.json et la matière en cours.
 * La matière en cours (fonctions pures dans matieres.ts) est celle choisie dans Activités, sinon celle dont l'examen
 * est le plus proche, sinon la première suivie. La source « navigateur » en tire l'échéance d'examen (R5).
 * Le choix n'est pas enregistré : à la session suivante, l'examen le plus proche reprend la main.
 */

import { Injectable, computed, inject, signal } from '@angular/core';

import { MATIERE_PERVASIVE, Matiere } from '../../modele';
import { HorlogeApplication } from '../horloge-application';
import { ChargeurDonnees } from './chargeur-donnees';
import { MatiereEnCours, matiereEnCours } from './matieres';
import { ProfilEtudiant } from './profil-etudiant';

/** Liste de secours si matieres.json est injoignable : la matière des contenus à la racine. */
const SECOURS: Matiere[] = [MATIERE_PERVASIVE];

@Injectable({ providedIn: 'root' })
export class MatiereCourante {
  private readonly chargeur = inject(ChargeurDonnees);
  private readonly profil = inject(ProfilEtudiant);
  private readonly horloge = inject(HorlogeApplication);

  private readonly _liste = signal<Matiere[]>(SECOURS);
  private readonly _choisie = signal<string | null>(null);
  private chargement: Promise<void> | null = null;

  /** Toutes les matières proposées (matieres.json). */
  readonly liste = this._liste.asReadonly();
  /** Matière choisie dans Activités ; null : l'examen le plus proche décide. */
  readonly choisie = this._choisie.asReadonly();
  /** Matières suivies, dans l'ordre du profil, avec leur nom. */
  readonly suivies = computed(() => this.profil.profil().matieres.map((id) => this.matiere(id)));
  /** Matière en cours, recalculée quand le profil ou le choix change. */
  readonly courante = computed<MatiereEnCours>(() => this.enCours(this.horloge.maintenant()));

  charger(): Promise<void> {
    this.chargement ??= this.chargeur
      .matieres()
      .then((liste) => this._liste.set(liste))
      .catch(() => {
        this.chargement = null;
      });
    return this.chargement;
  }

  /** Matière en cours à cet instant (la source navigateur passe son heure, réelle ou simulée). */
  enCours(maintenant: Date): MatiereEnCours {
    return matiereEnCours(this.profil.profil(), this._choisie(), maintenant);
  }

  choisir(id: string | null): void {
    this._choisie.set(id);
  }

  /**
   * Nom, code et fichiers d'une matière. Un identifiant absent de matieres.json (liste injoignable, matière retirée)
   * garde son identifiant comme nom et les contenus d'Informatique pervasive.
   */
  matiere(id: string): Matiere {
    return (
      this._liste().find((m) => m.id === id) ?? {
        id,
        nom: id,
        code: id.slice(0, 2).toUpperCase(),
        description: '',
        fichiers: MATIERE_PERVASIVE.fichiers,
      }
    );
  }
}
