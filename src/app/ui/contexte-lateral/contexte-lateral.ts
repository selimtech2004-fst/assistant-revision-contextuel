/**
 * Bas du panneau latéral des écrans d'activité sur ordinateur : le contexte détecté (puces de l'accueil et
 * adaptations en vigueur) et les raccourcis clavier de l'écran. Les blocs se rangent dans le panneau de l'écran
 * hôte (hôte en display: contents).
 */

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { EtapeAssistant } from '../../modele';
import { Icone } from '../icone/icone';
import { pucesContexte } from '../presentation';

export interface Raccourci {
  touches: string[];
  action: string;
}

/** « Mode transport : écran simplifié » ; « Son coupé » ; « Hors ligne »… */
export function adaptationsEnVigueur(etape: EtapeAssistant): string[] {
  const c = etape.configuration;
  const lignes: string[] = [];
  if (c.affichageSur) lignes.push('Affichage sûr : contexte incertain, aucune adaptation');
  else if (c.mode === 'transport') lignes.push('Mode transport : écran simplifié, activités courtes');
  else if (c.mode === 'soir') lignes.push('Mode soir : écran chaud, relecture sans nouvel exercice');
  else lignes.push('Mode standard');
  if (!c.son) lignes.push('Son coupé : activités visuelles');
  if (c.horsLigne) lignes.push('Hors ligne : contenus téléchargés seulement');
  if (c.economie) lignes.push('Mode économie : animations coupées');
  return lignes;
}

@Component({
  selector: 'app-contexte-lateral',
  imports: [Icone],
  styleUrl: '../panneau-lateral.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  template: `
    @if (etape(); as e) {
      <section class="bloc-panneau" aria-labelledby="panneau-contexte">
        <h2 class="titre-panneau" id="panneau-contexte">Contexte</h2>
        <ul class="puces-contexte">
          @for (p of puces(); track p.texte) {
            <li>
              @if (p.icone !== 'aucune') {
                <app-icone [nom]="p.icone" [taille]="14" />&ngsp;
              }
              {{ p.texte }}
            </li>
          }
        </ul>
        @for (l of adaptations(); track l) {
          <p class="note-panneau">{{ l }}</p>
        }
      </section>
    }
    @if (raccourcis().length) {
      <section class="bloc-panneau" aria-labelledby="panneau-raccourcis">
        <h2 class="titre-panneau" id="panneau-raccourcis">Raccourcis</h2>
        <dl class="raccourcis">
          @for (r of raccourcis(); track r.action) {
            <dt>
              @for (t of r.touches; track t) {
                <kbd>{{ t }}</kbd>
              }
            </dt>
            <dd>{{ r.action }}</dd>
          }
        </dl>
      </section>
    }
  `,
})
export class ContexteLateral {
  readonly etape = input<EtapeAssistant | null>(null);
  readonly raccourcis = input<Raccourci[]>([]);

  protected readonly puces = computed(() => {
    const e = this.etape();
    return e ? pucesContexte(e.contexte) : [];
  });
  protected readonly adaptations = computed(() => {
    const e = this.etape();
    return e ? adaptationsEnVigueur(e) : [];
  });
}
