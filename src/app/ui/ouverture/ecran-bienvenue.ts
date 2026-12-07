/**
 * Lancements suivants de /app : un court écran d'accueil (photo, « Bonjour, Selim », examen le plus proche et
 * prochain cours),
 * puis l'application, seule au bout de DUREE_BIENVENUE_MS ou tout de suite avec « Continuer ».
 */

import { ChangeDetectionStrategy, Component, DestroyRef, InjectionToken, computed, inject, input, output } from '@angular/core';

import { Profil } from '../../modele';
import { HorlogeApplication } from '../../context/horloge-application';
import { MatiereCourante } from '../../context/sources/matiere-courante';
import { examensAVenir } from '../../context/sources/matieres';
import { Avatar } from '../avatar/avatar';
import { Logo } from '../logo/logo';

/** Durée de l'écran d'accueil ; 0 : pas d'écran d'accueil (tests). */
export const DUREE_BIENVENUE_MS = new InjectionToken<number>('durée de l’écran d’accueil', {
  providedIn: 'root',
  factory: () => 1600,
});

/** « Réseaux : examen dans 3 jours · cours à 10:00 » (l'examen le plus proche des matières suivies). */
export function rappelProfil(profil: Profil, maintenant: Date, nom: (matiere: string) => string = (m) => m): string {
  const morceaux: string[] = [];
  const proche = examensAVenir(profil, maintenant)[0];
  if (proche) {
    const j = proche.jours;
    morceaux.push(`${nom(proche.matiere)} : ${j === 0 ? "examen aujourd'hui" : j === 1 ? 'examen demain' : `examen dans ${j} jours`}`);
  }
  if (profil.prochainCours) morceaux.push(`cours à ${profil.prochainCours}`);
  return morceaux.join(' · ');
}

@Component({
  selector: 'app-ecran-bienvenue',
  imports: [Avatar, Logo],
  template: `
    <div class="bienvenue seyes" role="status">
      <app-logo [taille]="30" [mot]="true" />
      <app-avatar [nom]="profil().nom" [photo]="profil().photo" [taille]="96" />
      <h1>{{ profil().nom ? 'Bonjour, ' + profil().nom : 'Bonjour' }}</h1>
      @if (rappel()) {
        <p class="chapeau mono">{{ rappel() }}</p>
      }
      <button type="button" class="principal" (click)="continuer.emit()">Continuer</button>
    </div>
  `,
  styleUrls: ['../feuille-commune.css', './ouverture.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranBienvenue {
  /** L'horloge de l'application (simulée et accélérée dans /demo et dans le panneau Contexte). */
  private readonly horlogeApp = inject(HorlogeApplication);
  private readonly matieres = inject(MatiereCourante);

  readonly profil = input.required<Profil>();
  readonly continuer = output<void>();

  protected readonly rappel = computed(() => rappelProfil(this.profil(), this.horlogeApp.maintenant(), (id) => this.matieres.matiere(id).nom));

  constructor() {
    const minuterie = setTimeout(() => this.continuer.emit(), inject(DUREE_BIENVENUE_MS));
    inject(DestroyRef).onDestroy(() => clearTimeout(minuterie));
  }
}
