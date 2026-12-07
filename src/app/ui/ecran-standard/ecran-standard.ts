/** Accueil standard (maquette EcranStandard) : en-tête cahier Seyès, carte recommandée sur bristol, autres activités. Sert aussi au mode soir. */

import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, output } from '@angular/core';

import { CatalogueActivites, EtapeAssistant } from '../../modele';
import { ajouterSecondes } from '../annales/annales';
import { ContenusRevision } from '../contenus-revision';
import { Icone } from '../icone/icone';
import { Annulation, EtatReessai, MatieresEcran, activitesEcran, examenDe, libelleCommencer, pucesContexte } from '../presentation';
import { SuiviRevision } from '../suivi/suivi-revision';

@Component({
  selector: 'app-ecran-standard',
  imports: [Icone],
  templateUrl: './ecran-standard.html',
  styleUrl: './ecran-standard.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranStandard {
  private readonly contenus = inject(ContenusRevision);
  private readonly suivi = inject(SuiviRevision);
  private readonly hote = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly etape = input.required<EtapeAssistant>();
  readonly catalogue = input<CatalogueActivites | null>(null);
  readonly annulations = input<Annulation[]>([]);
  /** /app : bouton « Profil » dans la navigation. */
  readonly avecProfil = input(false);
  /** /app : « Réessayer » sous la note hors ligne (null : pas de bouton, réseau simulé). */
  readonly reessai = input<EtatReessai | null>(null);
  /** Matière en cours et pourquoi (/app) ; null dans /demo (Informatique pervasive). */
  readonly matieres = input<MatieresEcran | null>(null);
  /** « de réseaux » dans « Examen de réseaux dans » ; null : le titre d'Informatique pervasive. */
  protected readonly titreMatiere = computed(() => {
    const m = this.matieres();
    return m && m.courante !== 'pervasive' ? examenDe(m.nom) : null;
  });

  readonly pourquoi = output<void>();
  readonly annuler = output<string>();
  readonly commencer = output<string>();
  /** Ouvre « Combien de temps avez-vous ? ». */
  readonly demanderTemps = output<void>({ alias: 'temps' });
  readonly contexte = output<void>();
  readonly profil = output<void>();
  readonly ouvrirActivites = output<void>({ alias: 'activites' });
  readonly ouvrirProgres = output<void>({ alias: 'progres' });
  readonly reessayer = output<void>();

  protected readonly libelleCommencer = libelleCommencer;
  protected readonly configuration = computed(() => this.etape().configuration);
  /** Papier Seyès et bristol en mode standard seulement (le soir garde un fond sombre). */
  protected readonly papier = computed(() => this.configuration().mode === 'standard');
  /** Mode soir (maquette EcranSoir) : écran chaud, idées à relire, pause conseillée. */
  protected readonly soir = computed(() => this.configuration().mode === 'soir');
  /** Le soir, l'heure rejoint les puces (« 22:30 »). */
  protected readonly puces = computed(() => {
    const puces = pucesContexte(this.etape().contexte);
    return this.soir() ? [...puces, { texte: this.heure(), icone: 'aucune' as const }] : puces;
  });
  protected readonly heure = computed(() => this.etape().contexte.heure.slice(0, 5));
  protected readonly activites = computed(() => activitesEcran(this.etape(), this.catalogue()));
  /** L'alternative et les autres activités, dans l'ordre du classement. */
  protected readonly liste = computed(() => {
    const a = this.activites();
    return a.classement.filter((x) => x.id !== a.recommandee?.id);
  });
  /** Progression réelle (/app : cartes sues et QCM justes) ; dans /demo, celle de l'étudiant des scénarios. */
  protected readonly progression = computed(() => this.suivi.progres().global);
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
  /** « Il est tard et l'examen est demain : on relit l'essentiel, sans nouvel exercice. » */
  protected readonly phraseSoir = computed(() => {
    const j = this.etape().contexte.valeurs.examenJours;
    const examen = j === 0 ? " et l'examen est aujourd'hui" : j === 1 ? " et l'examen est demain" : '';
    return `Il est tard${examen} : on relit l'essentiel, sans nouvel exercice.`;
  });
  /** Idées du résumé recommandé (resumes.json). */
  protected readonly idees = computed(() => {
    const r = this.activites().recommandee;
    if (!this.soir() || r?.type !== 'resume') return [];
    return this.contenus.resumes()?.find((x) => x.activite === r.id)?.idees ?? [];
  });
  /** Une pause toutes les 25 minutes de travail. */
  protected readonly pause = computed(() => ajouterSecondes(this.etape().contexte.heure, 25 * 60));
  /** « Demain matin : QCM rapide de 5 min » (la version courte la plus brève du catalogue). */
  protected readonly demain = computed(() => {
    const courtes = (this.catalogue()?.activites ?? [])
      .flatMap((a) => (a.versionCourte && !a.enLigne ? [a.versionCourte] : []))
      .sort((a, b) => a.dureeMin - b.dureeMin);
    return courtes[0] ? `Demain matin : ${courtes[0].titre} de ${courtes[0].dureeMin} min` : null;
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

  /** « Accueil » de la navigation : on y est déjà, il remonte en haut de l'écran. */
  protected remonter(): void {
    this.hote.nativeElement.querySelector('.corps')?.scrollTo?.({ top: 0, behavior: 'smooth' });
  }

  constructor() {
    effect(() => {
      if (this.soir() && this.activites().recommandee?.type === 'resume') this.contenus.chargerResumes();
    });
  }
}
