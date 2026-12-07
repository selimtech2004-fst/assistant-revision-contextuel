/** « Pourquoi ? » (maquette EcranPourquoi) : règle, valeurs et confiance, conditions, classement avec scores et exclusions. */

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import {
  Action,
  CatalogueActivites,
  EtapeAssistant,
  LIBELLES_INITIATIVES,
  LIBELLES_SOURCES,
  LIBELLES_TYPES_ADAPTATION,
} from '../../modele';
import { Annulation, activitesEcran, confiance, majuscule, questionPourquoi } from '../presentation';

@Component({
  selector: 'app-ecran-pourquoi',
  templateUrl: './ecran-pourquoi.html',
  styleUrl: './ecran-pourquoi.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranPourquoi {
  readonly etape = input.required<EtapeAssistant>();
  readonly catalogue = input<CatalogueActivites | null>(null);
  /** Action de la règle expliquée (titre de l'écran). */
  readonly action = input<Action | null>(null);
  readonly annulations = input<Annulation[]>([]);

  readonly fermer = output<void>();
  readonly annuler = output<string>();

  protected readonly configuration = computed(() => this.etape().configuration);
  protected readonly explication = computed(() => this.configuration().pourquoi);
  protected readonly heure = computed(() => this.etape().contexte.heure.slice(0, 5));
  /** La feuille reste claire au-dessus du mode transport, comme sur la maquette ; le soir garde ses couleurs. */
  protected readonly modeFeuille = computed(() => (this.configuration().mode === 'soir' ? 'soir' : 'standard'));

  protected readonly titre = computed(() => {
    const a = this.action();
    if (a && this.explication().regle) return questionPourquoi(a, this.catalogue());
    return this.configuration().affichageSur ? 'Pourquoi cet affichage sûr ?' : 'Pourquoi ce classement ?';
  });
  /** « Règle R1 · 08:42 · décidé par le système » */
  protected readonly sousTitre = computed(() => {
    const x = this.explication();
    if (!x.regle) return x.titre;
    return [`Règle ${x.regle}`, x.depuis?.slice(0, 5), x.initiative ? LIBELLES_INITIATIVES[x.initiative] : null]
      .filter(Boolean)
      .join(' · ');
  });
  /** « Adaptation : présentation + interaction » */
  protected readonly types = computed(() => {
    const t = this.explication().typesAdaptation.map((x) => LIBELLES_TYPES_ADAPTATION[x]).join(' + ');
    return t ? `Adaptation : ${t}` : '';
  });

  protected readonly valeurs = computed(() =>
    this.explication().valeurs.map((v) => ({
      libelle: majuscule(v.libelle),
      source: LIBELLES_SOURCES[v.source],
      texte: v.statut === 'estimee' ? `≈ ${v.texte}` : v.texte,
      pourcent: Math.round(v.confiance * 100),
      confiance: v.statut === 'inconnue' ? '—' : confiance(v.confiance),
      faible: v.statut === 'inconnue' || v.confiance < 0.6,
    })),
  );

  protected readonly classement = computed(() => activitesEcran(this.etape(), this.catalogue()).classement);
  protected readonly recommandee = computed(() => this.configuration().activiteRecommandee);

  /** Annuler l'adaptation expliquée, si elle s'annule. */
  protected readonly annulation = computed(() => this.annulations().find((a) => a.regle === this.explication().regle) ?? null);
  protected readonly garder = computed(() => {
    const a = this.action();
    return a === 'mode-transport' || a === 'mode-soir' ? 'Garder ce mode' : 'Garder';
  });
}
