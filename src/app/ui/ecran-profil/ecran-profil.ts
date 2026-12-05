/**
 * « Mon profil » (/app) : prochain cours, date d'examen, préférence visuel ou texte, enregistrés dans le navigateur.
 * Ces valeurs remplacent l'agenda simulé des scénarios : temps disponible et R6, échéance et R5, bonus de préférence.
 * « Mes lieux » : maison, campus et bibliothèque pris à la position actuelle (avec permission), enregistrés aussitôt ;
 * la source « navigateur » reconnaît ensuite le lieu dans un rayon de 150 m.
 */

import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';

import { StyleApprentissage } from '../../modele';
import { Localisation } from '../../context/sources/localisation';
import {
  LIEUX_PERSONNELS,
  LieuPersonnel,
  RAYON_LIEU_M,
  confiancePosition,
  nomLieu,
} from '../../context/sources/mes-lieux';
import { ErreurPosition, NAVIGATEUR } from '../../context/sources/navigateur';
import { ProfilEtudiant, estDate } from '../../context/sources/profil-etudiant';
import { joursJusqua } from '../../context/sources/releve-navigateur';
import { Icone } from '../icone/icone';

const deux = (n: number) => String(n).padStart(2, '0');

const ERREURS_POSITION: Record<ErreurPosition, string> = {
  refusee: 'Permission refusée : autorisez la localisation pour ce site dans le navigateur. En attendant, le lieu reste manuel.',
  indisponible: "Position introuvable : vérifiez que la localisation de l'appareil est activée, puis réessayez.",
  delai: "Le GPS n'a pas répondu à temps : réessayez.",
  'non-prise-en-charge': 'Ce navigateur ne donne pas la position : le lieu reste manuel (panneau Contexte).',
};

/** Ce que vaut la précision de la position enregistrée pour reconnaître le lieu ensuite. */
export function messageEnregistrement(precisionM: number): string {
  const p = Math.round(precisionM);
  const confiance = confiancePosition(precisionM);
  if (confiance <= 0) return `Position enregistrée, mais trop imprécise (± ${p} m) pour reconnaître le lieu : réessayez dehors ou sur le téléphone.`;
  if (confiance < 0.6) return `Position enregistrée, précision faible (± ${p} m) : le lieu sera incertain et l'application vous demandera confirmation.`;
  return `Position enregistrée · précision ± ${p} m.`;
}

/** « 2026-12-07T08:30 » → « 07/12 à 08:30 » */
function dateCourte(le: string): string {
  const [date, heure] = le.split('T');
  const [, m, j] = date.split('-');
  return `${j}/${m} à ${heure}`;
}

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
  private readonly localisation = inject(Localisation);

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

  protected readonly rayon = RAYON_LIEU_M;
  /** Lieu dont la position est en cours de lecture. */
  protected readonly enCours = signal<LieuPersonnel | null>(null);
  /** Résultat du dernier « Utiliser ma position actuelle », par lieu. */
  protected readonly messages = signal<Partial<Record<LieuPersonnel, string>>>({});

  protected readonly mesLieux = computed(() => {
    const lieux = this.localisation.lieux();
    const ici = this.localisation.reconnu()?.lieu;
    return LIEUX_PERSONNELS.map((lieu) => {
      const point = lieux[lieu];
      return {
        lieu,
        nom: nomLieu(lieu),
        detail: point ? `enregistré le ${dateCourte(point.le)} · ± ${Math.round(point.precisionM)} m` : 'non enregistré',
        enregistre: !!point,
        ici: ici === lieu,
      };
    });
  });

  protected async utiliserPosition(lieu: LieuPersonnel): Promise<void> {
    this.enCours.set(lieu);
    const r = await this.localisation.enregistrerIci(lieu);
    this.enCours.set(null);
    this.messages.update((m) => ({ ...m, [lieu]: r.ok ? messageEnregistrement(r.position.precisionM) : ERREURS_POSITION[r.erreur] }));
  }

  protected oublier(lieu: LieuPersonnel): void {
    this.localisation.oublier(lieu);
    this.messages.update((m) => ({ ...m, [lieu]: 'Lieu oublié : il ne sera plus reconnu.' }));
  }

  protected enregistrer(): void {
    this.profil.enregistrer({
      prochainCours: this.cours() || null,
      dateExamen: this.examen() || null,
      style: this.style(),
    });
    this.enregistre.emit();
  }
}
