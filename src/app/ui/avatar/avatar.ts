/** Portrait de l'étudiant : sa photo, sinon ses initiales, sinon l'icône de profil. Décoratif (le nom est écrit à côté). */

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { Icone } from '../icone/icone';

/** « Selim Louati » → « SL » ; « nyhel » → « N ». */
export function initiales(nom: string): string {
  return nom
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((mot) => mot[0].toLocaleUpperCase('fr'))
    .join('');
}

@Component({
  selector: 'app-avatar',
  imports: [Icone],
  template: `
    @if (photo(); as p) {
      <img [src]="p" alt="" [width]="taille()" [height]="taille()" />
    } @else if (lettres()) {
      <span class="initiales">{{ lettres() }}</span>
    } @else {
      <app-icone nom="profil" [taille]="taille() / 2" />
    }
  `,
  styles: `
    :host {
      display: inline-grid;
      flex: none;
      place-items: center;
      overflow: hidden;
      border: 1.5px solid var(--bordure);
      border-radius: 50%;
      background: var(--surface-accent);
      color: var(--accent);
    }
    img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .initiales {
      font-weight: 800;
      font-stretch: 88%;
      line-height: 1;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[style.width.px]': 'taille()',
    '[style.height.px]': 'taille()',
    '[style.font-size.px]': 'taille() * 0.4',
  },
})
export class Avatar {
  readonly nom = input('');
  readonly photo = input<string | null>(null);
  readonly taille = input(48);

  protected readonly lettres = computed(() => initiales(this.nom()));
}
