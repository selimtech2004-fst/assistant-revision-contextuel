/**
 * Logo SYNEL (piste B « L'appui ») : la page de cahier et l'écran s'appuient l'un sur l'autre, l'étudiant et
 * l'application qui se tiennent. Même géométrie que public/marque (gabarit généré par scripts/logo/fabriquer.py).
 * Couleurs par les variables du mode (--logo-*, styles/modes.css) : version claire sur papier, version pour fond
 * sombre le soir, dans la console et l'administration. Jusqu'à 24 px, le symbole simplifié (une ligne par fiche).
 */

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Le nom de l'application, partout où il s'affiche. */
export const NOM_APPLICATION = 'SYNEL';
/** Ce que fait l'application, après son nom. */
export const ACCROCHE_APPLICATION = 'votre partenaire de révision qui s’adapte à votre journée.';
/** La phrase de présentation (première diapositive, manifeste, description de la page, README). */
export const PHRASE_APPLICATION = `${NOM_APPLICATION} · ${ACCROCHE_APPLICATION}`;

let suivant = 0;

@Component({
  selector: 'app-logo',
  templateUrl: './logo.html',
  styleUrl: './logo.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    // Avec le mot, le texte « SYNEL » se lit tel quel ; sans lui, le symbole porte le nom (sauf s'il est décoratif :
    // le nom est écrit juste à côté).
    '[attr.role]': "mot() || decoratif() ? null : 'img'",
    '[attr.aria-label]': 'mot() || decoratif() ? null : nom',
    '[attr.aria-hidden]': "decoratif() ? 'true' : null",
    '[style.--taille-logo.px]': 'taille()',
  },
})
export class Logo {
  /** Côté du symbole, en pixels. */
  readonly taille = input(28);
  /** Ajoute « SYNEL » à droite du symbole (logo complet). */
  readonly mot = input(false);
  /** Le nom est déjà écrit à côté : le symbole est caché aux lecteurs d'écran. */
  readonly decoratif = input(false);

  protected readonly nom = NOM_APPLICATION;
  protected readonly petit = computed(() => this.taille() <= 24);
  /** Un masque par logo : plusieurs logos peuvent cohabiter dans la page. */
  protected readonly idMasque = `synel-jour-${++suivant}`;
  protected readonly refMasque = `url(#${this.idMasque})`;
}
