/**
 * Matières de l'étudiant (/app) : la liste de matieres.json et la matière en cours.
 * La matière en cours (fonctions pures dans matieres.ts) est celle choisie dans Activités, sinon celle dont l'examen
 * est le plus proche, sinon la première suivie. La source « navigateur » en tire l'échéance d'examen (R5).
 * Le choix n'est pas enregistré : à la session suivante, l'examen le plus proche reprend la main.
 * Une matière dont les contenus n'ont pas pu être lus (hors ligne, non téléchargée) est écartée jusqu'au retour du
 * réseau ou jusqu'à son téléchargement.
 */

import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';

import { MATIERE_PERVASIVE, Matiere } from '../../modele';
import { Telechargements } from '../../donnees/telechargements';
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
  private readonly telechargements = inject(Telechargements);

  private readonly _liste = signal<Matiere[]>(SECOURS);
  private readonly _choisie = signal<string | null>(null);
  /** Contenus illisibles (hors ligne, non téléchargés). */
  private readonly _illisibles = signal<ReadonlySet<string>>(new Set());
  private chargement: Promise<void> | null = null;

  /** Toutes les matières proposées (matieres.json). */
  readonly liste = this._liste.asReadonly();
  /** Matière choisie dans Activités ; null : l'examen le plus proche décide. */
  readonly choisie = this._choisie.asReadonly();
  /** Matières suivies, dans l'ordre du profil, avec leur nom. */
  readonly suivies = computed(() => this.profil.profil().matieres.map((id) => this.matiere(id)));
  /** Matières lisibles sans réseau (incluse et téléchargées). */
  readonly disponiblesHorsLigne = computed(() => this.telechargements.disponibles(this._liste()));
  /** Écartées : illisibles et toujours pas téléchargées. */
  readonly indisponibles = computed<ReadonlySet<string>>(() => {
    const disponibles = this.disponiblesHorsLigne();
    return new Set([...this._illisibles()].filter((id) => !disponibles.has(id)));
  });
  /** Matière en cours, recalculée quand le profil ou le choix change. */
  readonly courante = computed<MatiereEnCours>(() => this.enCours(this.horloge.maintenant()), {
    // L'horloge avance sans cesse : un nouvel objet seulement si quelque chose change.
    equal: (a, b) => a.id === b.id && a.raison === b.raison && a.examen === b.examen && a.jours === b.jours && a.remplace === b.remplace,
  });

  constructor() {
    // Retour du réseau : les matières écartées redeviennent lisibles.
    if (typeof window === 'undefined') return;
    const enLigne = () => this.retablir();
    window.addEventListener('online', enLigne);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('online', enLigne));
  }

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
    return matiereEnCours(this.profil.profil(), this._choisie(), maintenant, this.indisponibles());
  }

  /** Choix dans Activités ; choisir une matière écartée réessaie de la lire. */
  choisir(id: string | null): void {
    if (id && this._illisibles().has(id)) this._illisibles.update((s) => new Set([...s].filter((x) => x !== id)));
    this._choisie.set(id);
  }

  /** Les contenus de cette matière n'ont pas pu être lus : une autre matière suivie la remplace. */
  marquerIllisible(id: string): void {
    if (!this._illisibles().has(id)) this._illisibles.update((s) => new Set([...s, id]));
  }

  retablir(): void {
    if (this._illisibles().size) this._illisibles.set(new Set());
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
