/**
 * « Mon profil » (/app) : prochain cours, date d'examen, préférence visuel ou texte, enregistrés dans le navigateur.
 * Ces valeurs remplacent l'agenda simulé des scénarios : temps disponible et R6, échéance et R5, bonus de préférence.
 */

import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';

import { StyleApprentissage } from '../../modele';
import { NAVIGATEUR } from '../../context/sources/navigateur';
import { ProfilEtudiant, estDate } from '../../context/sources/profil-etudiant';
import { joursJusqua } from '../../context/sources/releve-navigateur';
import { Icone } from '../icone/icone';

const deux = (n: number) => String(n).padStart(2, '0');

@Component({
  selector: 'app-ecran-profil',
  imports: [Icone],
  templateUrl: './ecran-profil.html',
  styleUrl: './ecran-profil.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranProfil {
  private readonly profil = inject(ProfilEtudiant);
  private readonly navigateur = inject(NAVIGATEUR);

  /** Papier Seyès et bristol (mode standard) ; le soir garde son fond sombre. */
  readonly papier = input(true);
  readonly enregistre = output<void>();
  readonly fermer = output<void>();

  protected readonly cours = signal(this.profil.profil().prochainCours ?? '');
  protected readonly examen = signal(this.profil.profil().dateExamen ?? '');
  protected readonly style = signal<StyleApprentissage>(this.profil.profil().style);
  protected readonly styles: { valeur: StyleApprentissage; titre: string; detail: string }[] = [
    { valeur: 'visuel', titre: 'Visuel', detail: 'cartes, schémas · flashcards +10' },
    { valeur: 'texte', titre: 'Texte', detail: 'résumés à lire · résumés +10' },
  ];

  private readonly maintenant = this.navigateur.maintenant();
  /** Pas de date d'examen dans le passé. */
  protected readonly aujourdhui = `${this.maintenant.getFullYear()}-${deux(this.maintenant.getMonth() + 1)}-${deux(this.maintenant.getDate())}`;
  /** « J-3 » sous la date choisie. */
  protected readonly echeance = computed(() => {
    const date = this.examen();
    if (!estDate(date)) return null;
    const jours = joursJusqua(date, this.maintenant);
    return jours === null ? 'date passée ou à plus d’un an' : `J-${jours}`;
  });

  protected enregistrer(): void {
    this.profil.enregistrer({
      prochainCours: this.cours() || null,
      dateExamen: this.examen() || null,
      style: this.style(),
    });
    this.enregistre.emit();
  }
}
