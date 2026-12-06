/**
 * Lancements suivants de /app : un court écran d'accueil (photo, « Bonjour, Selim », échéance et prochain cours),
 * puis l'application, seule au bout de DUREE_BIENVENUE_MS ou tout de suite avec « Continuer ».
 */

import { ChangeDetectionStrategy, Component, DestroyRef, InjectionToken, computed, inject, input, output } from '@angular/core';

import { Profil } from '../../modele';
import { HorlogeApplication } from '../../context/horloge-application';
import { joursJusqua } from '../../context/sources/releve-navigateur';
import { Avatar } from '../avatar/avatar';

/** Durée de l'écran d'accueil ; 0 : pas d'écran d'accueil (tests). */
export const DUREE_BIENVENUE_MS = new InjectionToken<number>('durée de l’écran d’accueil', {
  providedIn: 'root',
  factory: () => 1600,
});

/** « Examen dans 3 jours · cours à 10:00 » */
export function rappelProfil(profil: Profil, maintenant: Date): string {
  const morceaux: string[] = [];
  const jours = profil.dateExamen ? joursJusqua(profil.dateExamen, maintenant) : null;
  if (jours !== null) morceaux.push(jours === 0 ? "Examen aujourd'hui" : jours === 1 ? 'Examen demain' : `Examen dans ${jours} jours`);
  if (profil.prochainCours) morceaux.push(`cours à ${profil.prochainCours}`);
  return morceaux.join(' · ');
}

@Component({
  selector: 'app-ecran-bienvenue',
  imports: [Avatar],
  template: `
    <div class="bienvenue seyes" role="status">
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

  readonly profil = input.required<Profil>();
  readonly continuer = output<void>();

  protected readonly rappel = computed(() => rappelProfil(this.profil(), this.horlogeApp.maintenant()));

  constructor() {
    const minuterie = setTimeout(() => this.continuer.emit(), inject(DUREE_BIENVENUE_MS));
    inject(DestroyRef).onDestroy(() => clearTimeout(minuterie));
  }
}
