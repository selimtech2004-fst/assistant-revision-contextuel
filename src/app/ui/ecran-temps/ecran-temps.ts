/**
 * « Combien de temps avez-vous ? » (remplace l'ancien bouton « J'ai peu de temps ») : 5, 10, 15 ou 20 minutes.
 * La réponse règle le temps disponible (il se décompte ensuite avec l'horloge), reclasse les activités et déclenche
 * R4 (séance courte) ; l'accueil affiche toujours un retour, même si rien ne change.
 */

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { EtapeAssistant, nombre } from '../../modele';
import { TEMPS_PROPOSES } from '../presentation';

@Component({
  selector: 'app-ecran-temps',
  templateUrl: './ecran-temps.html',
  styleUrl: './ecran-temps.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranTemps {
  readonly etape = input.required<EtapeAssistant>();

  readonly choisir = output<number>();
  readonly fermer = output<void>();

  protected readonly durees = TEMPS_PROPOSES;

  /** « Détecté : 22 min avant le cours » ou « Vous aviez indiqué 10 min, il en reste 7 ». */
  protected readonly actuel = computed(() => {
    const d = this.etape().contexte.details.tempsDisponibleMin;
    if (typeof d.valeur !== 'number') return 'Temps disponible inconnu pour l’instant.';
    const minutes = nombre(d.valeur);
    return d.statut === 'corrigee' ? `Votre dernière réponse : il reste ${minutes} min.` : `Détecté : ${minutes} min avant votre prochain engagement.`;
  });
  /** Durée détectée la plus proche, mise en avant. */
  protected readonly proche = computed(() => {
    const v = this.etape().contexte.valeurs.tempsDisponibleMin;
    if (typeof v !== 'number') return null;
    return this.durees.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));
  });
}
