/**
 * Une ligne du simulateur de capteurs : nom, choix « Réel » (navigateur, profil) ou « Simulé » (réglage du panneau),
 * ce que le capteur réel lit, le réglage simulé (projeté par le panneau) et la panne simulée.
 */

import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { LIBELLES_PANNES, Panne } from '../../context/sources/releve-navigateur';

@Component({
  selector: 'app-ligne-capteur',
  templateUrl: './ligne-capteur.html',
  styleUrl: './ligne-capteur.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'group', '[attr.aria-labelledby]': "'capteur-' + capteur()", '[class.en-panne]': 'panne() !== null' },
})
export class LigneCapteur {
  readonly capteur = input.required<string>();
  readonly nom = input.required<string>();
  readonly reel = input.required<boolean>();
  /** Ce que lit le capteur (réel) ou l'heure de l'horloge ; null : rien à afficher. */
  readonly lecture = input<string | null>(null);
  /** D'où vient la valeur réelle (« navigateur », « Mon profil »). */
  readonly origine = input('navigateur');
  readonly pannes = input<readonly Panne[]>([]);
  readonly panne = input<Panne | null>(null);

  readonly choisirReel = output<boolean>();
  readonly choisirPanne = output<Panne | null>();

  protected readonly libelles = LIBELLES_PANNES;
}
