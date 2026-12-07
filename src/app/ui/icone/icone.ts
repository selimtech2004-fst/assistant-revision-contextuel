/** Icônes à trait (SVG inline, couleur du texte), reprises des maquettes. Jamais d'émojis. */

import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type NomIcone =
  | 'annales'
  | 'qcm'
  | 'flashcards'
  | 'audio'
  | 'resume'
  | 'maison'
  | 'bus'
  | 'lieu'
  | 'curseurs'
  | 'fleche'
  | 'info'
  | 'son-coupe'
  | 'texte'
  | 'main'
  | 'hors-ligne'
  | 'batterie'
  | 'local'
  | 'retourner'
  | 'fermer'
  | 'accueil'
  | 'progres'
  | 'contexte'
  | 'profil'
  | 'micro'
  | 'plus'
  | 'modifier'
  | 'supprimer'
  | 'photo'
  | 'exporter'
  | 'importer'
  | 'coche'
  | 'telecharger'
  | 'video'
  | 'lecture'
  | 'pause'
  | 'son'
  | 'sous-titres'
  | 'reculer'
  | 'verrou'
  | 'cloche';

@Component({
  selector: 'app-icone',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[attr.data-icone]': 'nom()' },
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }
    svg {
      fill: none;
      stroke: currentColor;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `,
  template: `
    <svg [attr.width]="taille()" [attr.height]="taille()" viewBox="0 0 24 24" [attr.stroke-width]="trait()">
      @switch (nom()) {
        @case ('annales') {
          <path d="M7 3h7l4 4v14H7z" /><path d="M14 3v4h4" /><path d="M10 12h5M10 16h5" />
        }
        @case ('qcm') {
          <rect x="4" y="4" width="16" height="16" rx="2" /><path d="M8.5 12.5l2.5 2.5 5-6" />
        }
        @case ('flashcards') {
          <rect x="6" y="7" width="14" height="12" rx="1.5" /><path d="M4 15V6a1.5 1.5 0 0 1 1.5-1.5H16" />
        }
        @case ('audio') {
          <path d="M4 14v-2a8 8 0 0 1 16 0v2" /><rect x="3.5" y="14" width="4" height="6" rx="1.5" />
          <rect x="16.5" y="14" width="4" height="6" rx="1.5" />
        }
        @case ('resume') {
          <path d="M5 5h14M5 10h14M5 15h9M5 20h6" />
        }
        @case ('maison') {
          <path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" />
        }
        @case ('bus') {
          <rect x="4" y="3" width="16" height="15" rx="3" /><path d="M4 11h16" /><path d="M8 21l1.5-3" />
          <path d="M16 21l-1.5-3" />
        }
        @case ('lieu') {
          <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" />
        }
        @case ('curseurs') {
          <path d="M4 7h10" /><path d="M18 7h2" /><circle cx="16" cy="7" r="2" /><path d="M4 17h4" />
          <path d="M12 17h8" /><circle cx="10" cy="17" r="2" />
        }
        @case ('fleche') {
          <path d="M5 12h14" /><path d="M13 6l6 6-6 6" />
        }
        @case ('info') {
          <circle cx="12" cy="12" r="9" /><path d="M12 8v4" /><path d="M12 16h.01" />
        }
        @case ('son-coupe') {
          <path d="M11 5 6 9H3v6h3l5 4z" /><path d="M22 9l-6 6" /><path d="M16 9l6 6" />
        }
        @case ('texte') {
          <path d="M4 7V4h16v3" /><path d="M9 20h6" /><path d="M12 4v16" />
        }
        @case ('main') {
          <path d="M9 11V5a2 2 0 0 1 4 0v6" />
          <path d="M13 9a2 2 0 0 1 4 0v4a7 7 0 0 1-7 7h-.5A5.5 5.5 0 0 1 5 16.2L3.6 13a1.7 1.7 0 0 1 2.9-1.6L9 14" />
        }
        @case ('hors-ligne') {
          <path d="M2 8.5a15 15 0 0 1 20 0" /><path d="M5.5 12a10 10 0 0 1 13 0" /><path d="M9 15.5a5 5 0 0 1 6 0" />
          <path d="M3 3l18 18" />
        }
        @case ('batterie') {
          <rect x="2" y="7" width="17" height="10" rx="2" /><path d="M22 11v2" /><path d="M6 10v4" />
        }
        @case ('local') {
          <rect x="7" y="2" width="10" height="20" rx="2" /><path d="M11 18h2" />
        }
        @case ('retourner') {
          <path d="M17 3l4 4-4 4" /><path d="M3 11V9a2 2 0 0 1 2-2h16" /><path d="M7 21l-4-4 4-4" />
          <path d="M21 13v2a2 2 0 0 1-2 2H3" />
        }
        @case ('fermer') {
          <path d="M6 6l12 12" /><path d="M18 6L6 18" />
        }
        @case ('accueil') {
          <path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" />
        }
        @case ('progres') {
          <path d="M4 20V10" /><path d="M10 20V4" /><path d="M16 20v-7" /><path d="M22 20H2" />
        }
        @case ('profil') {
          <circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" />
        }
        @case ('contexte') {
          <circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
          <path d="M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" />
        }
        @case ('micro') {
          <rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0" /><path d="M12 18v4" />
        }
        @case ('plus') {
          <path d="M12 5v14" /><path d="M5 12h14" />
        }
        @case ('modifier') {
          <path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13 7l4 4" />
        }
        @case ('supprimer') {
          <path d="M4 7h16" /><path d="M9 7V4h6v3" /><path d="M6 7l1 13h10l1-13" />
        }
        @case ('photo') {
          <path d="M3 8h4l2-3h6l2 3h4v12H3z" /><circle cx="12" cy="13" r="3.5" />
        }
        @case ('exporter') {
          <path d="M12 3v12" /><path d="M7 10l5 5 5-5" /><path d="M4 19h16" />
        }
        @case ('importer') {
          <path d="M12 15V3" /><path d="M7 8l5-5 5 5" /><path d="M4 19h16" />
        }
        @case ('coche') {
          <path d="M5 12.5l4.5 4.5L19 7" />
        }
        @case ('telecharger') {
          <path d="M12 4v10" /><path d="M8 10.5l4 4 4-4" /><path d="M4 15v5h16v-5" />
        }
        @case ('video') {
          <rect x="3" y="5" width="18" height="14" rx="2" /><path d="M10 9.5v5l4.5-2.5z" />
        }
        @case ('lecture') {
          <path d="M7 4.5v15L19.5 12z" />
        }
        @case ('pause') {
          <path d="M8 5v14" /><path d="M16 5v14" />
        }
        @case ('son') {
          <path d="M11 5 6 9H3v6h3l5 4z" /><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M18.5 5.5a9 9 0 0 1 0 13" />
        }
        @case ('sous-titres') {
          <rect x="3" y="5" width="18" height="14" rx="2" /><path d="M7 15h4" /><path d="M13 15h4" /><path d="M7 11h10" />
        }
        @case ('verrou') {
          <rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7.5a4 4 0 0 1 8 0V11" />
        }
        @case ('cloche') {
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" />
        }
        @case ('reculer') {
          <path d="M4 12a8 8 0 1 0 2.3-5.7" /><path d="M4 4v4.5h4.5" />
        }
      }
    </svg>
  `,
})
export class Icone {
  readonly nom = input.required<NomIcone>();
  readonly taille = input(20);
  readonly trait = input(2);
}
