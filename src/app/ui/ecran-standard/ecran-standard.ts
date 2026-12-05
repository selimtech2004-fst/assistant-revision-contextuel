/** Accueil standard (maquette EcranStandard) : en-tête cahier Seyès, carte recommandée sur bristol, autres activités. Sert aussi au mode soir. */

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { CatalogueActivites, EtapeAssistant } from '../../modele';
import { Icone } from '../icone/icone';
import { Annulation, EtatReessai, activitesEcran, libelleCommencer, progression, pucesContexte } from '../presentation';

@Component({
  selector: 'app-ecran-standard',
  imports: [Icone],
  templateUrl: './ecran-standard.html',
  styleUrl: './ecran-standard.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranStandard {
  readonly etape = input.required<EtapeAssistant>();
  readonly catalogue = input<CatalogueActivites | null>(null);
  readonly annulations = input<Annulation[]>([]);
  /** /app : bouton « Profil » dans la navigation. */
  readonly avecProfil = input(false);
  /** /app : « Réessayer » sous la note hors ligne (null : pas de bouton, réseau simulé). */
  readonly reessai = input<EtatReessai | null>(null);

  readonly pourquoi = output<void>();
  readonly annuler = output<string>();
  readonly commencer = output<string>();
  readonly peuDeTemps = output<void>();
  readonly contexte = output<void>();
  readonly profil = output<void>();
  readonly reessayer = output<void>();

  protected readonly libelleCommencer = libelleCommencer;
  protected readonly configuration = computed(() => this.etape().configuration);
  /** Papier Seyès et bristol en mode standard seulement (le soir garde un fond sombre). */
  protected readonly papier = computed(() => this.configuration().mode === 'standard');
  protected readonly puces = computed(() => pucesContexte(this.etape().contexte));
  protected readonly heure = computed(() => this.etape().contexte.heure.slice(0, 5));
  protected readonly activites = computed(() => activitesEcran(this.etape(), this.catalogue()));
  /** L'alternative et les autres activités, dans l'ordre du classement. */
  protected readonly liste = computed(() => {
    const a = this.activites();
    return a.classement.filter((x) => x.id !== a.recommandee?.id);
  });
  protected readonly progression = computed(() => progression(this.catalogue()));
  protected readonly segments = computed(() => Array.from({ length: 10 }, (_, i) => i < Math.round(this.progression() / 10)));
  protected readonly temps = computed(() => {
    const t = this.etape().contexte.valeurs.tempsDisponibleMin;
    return typeof t === 'number' ? t : null;
  });
  protected readonly joursExamen = computed(() => this.configuration().badgeExamen?.replace('J-', '') ?? '');
  /** « Examen dans 3 jours · 30 min avant le cours » */
  protected readonly infos = computed(() => {
    const v = this.etape().contexte.valeurs;
    const morceaux: string[] = [];
    if (typeof v.examenJours === 'number') {
      morceaux.push(v.examenJours <= 1 ? (v.examenJours === 0 ? "Examen aujourd'hui" : 'Examen demain') : `Examen dans ${v.examenJours} jours`);
    }
    if (typeof v.tempsDisponibleMin === 'number' && v.prochainCours) morceaux.push(`${v.tempsDisponibleMin} min avant le cours`);
    return morceaux.join(' · ');
  });
  /** États signalés sous l'en-tête. */
  protected readonly notes = computed(() => {
    const c = this.configuration();
    const notes: { icone: 'info' | 'hors-ligne' | 'batterie'; texte: string }[] = [];
    if (c.affichageSur) notes.push({ icone: 'info', texte: 'Contexte incertain : affichage simple, aucune adaptation.' });
    if (c.horsLigne) notes.push({ icone: 'hors-ligne', texte: 'Hors ligne : seuls les contenus téléchargés restent disponibles.' });
    if (c.economie) notes.push({ icone: 'batterie', texte: 'Mode économie : animations coupées, audio et vidéo masqués.' });
    return notes;
  });
}
