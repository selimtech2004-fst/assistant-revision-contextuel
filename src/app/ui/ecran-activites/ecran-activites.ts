/**
 * Activités : tout le catalogue de la matière en cours dans son ordre (l'accueil, lui, suit le classement du contexte),
 * chacune avec sa durée et, si le moteur l'exclut maintenant, la raison. Et « Mes flashcards » : les cartes de
 * l'étudiant. Dans /app, le choix de la matière : une autre matière suivie, ou retour à l'examen le plus proche.
 */

import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { CatalogueActivites, EtapeAssistant } from '../../modele';
import { Icone } from '../icone/icone';
import { MatieresEcran, activitesEcran } from '../presentation';
import { SuiviRevision } from '../suivi/suivi-revision';

@Component({
  selector: 'app-ecran-activites',
  imports: [Icone],
  templateUrl: './ecran-activites.html',
  styleUrls: ['../feuille-commune.css', './ecran-activites.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranActivites {
  private readonly suivi = inject(SuiviRevision);

  readonly etape = input.required<EtapeAssistant>();
  readonly catalogue = input<CatalogueActivites | null>(null);
  readonly papier = input(true);
  /** Matières suivies (/app) ; null dans /demo : pas de choix de matière. */
  readonly matieres = input<MatieresEcran | null>(null);
  /** Une matière choisie ; null : revenir à l'examen le plus proche. */
  readonly choisirMatiere = output<string | null>();
  readonly commencer = output<string>();
  readonly mesCartes = output<void>();
  /** /app : écran Téléchargements (matières gardées pour réviser sans réseau). */
  readonly telechargements = output<void>();
  readonly fermer = output<void>();

  /** Ordre du catalogue ; durée, détail et exclusion d'après la décision en cours. */
  protected readonly activites = computed(() => {
    const classement = activitesEcran(this.etape(), this.catalogue()).classement;
    const recommandee = this.etape().configuration.activiteRecommandee;
    return (this.catalogue()?.activites ?? []).flatMap((a) => {
      const affichee = classement.find((x) => x.id === a.id);
      return affichee ? [{ ...affichee, recommandee: a.id === recommandee }] : [];
    });
  });
  protected readonly nombreCartes = computed(() => this.suivi.mesCartes().length);

  constructor() {
    void this.suivi.charger().catch(() => undefined);
  }
}
