/**
 * Accueil standard (maquette EcranStandard) : en-tête cahier Seyès, carte recommandée sur bristol, autres activités.
 * Sert aussi au mode soir, dont les textes suivent l'heure simulée : « Dernière ligne droite » avant minuit,
 * « Il est tard » de 00:00 à 06:00 (« ce matin » au lieu de « demain matin ») ; pause toutes les 25 min depuis le
 * début du mode soir ; la version courte proposée pour le matin est gardée (« Prévu hier soir » à l'accueil de jour).
 */

import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, output, untracked } from '@angular/core';

import { CatalogueActivites, EtapeAssistant } from '../../modele';
import { dureeCourte } from '../annales/annales';
import { ContenusRevision } from '../contenus-revision';
import { Icone } from '../icone/icone';
import { Logo } from '../logo/logo';
import {
  Annulation,
  EtatReessai,
  MatieresEcran,
  activitesEcran,
  examenDe,
  libelleCommencer,
  pauseConseillee,
  pucesContexte,
} from '../presentation';
import { CartePrevu } from '../prevu-matin/carte-prevu';
import { PrevuMatin, apresMinuit } from '../prevu-matin/prevu-matin';
import { SuiviRevision } from '../suivi/suivi-revision';

@Component({
  selector: 'app-ecran-standard',
  imports: [Icone, Logo, CartePrevu],
  templateUrl: './ecran-standard.html',
  styleUrl: './ecran-standard.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranStandard {
  private readonly contenus = inject(ContenusRevision);
  private readonly suivi = inject(SuiviRevision);
  private readonly prevuMatin = inject(PrevuMatin);
  private readonly hote = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly etape = input.required<EtapeAssistant>();
  readonly catalogue = input<CatalogueActivites | null>(null);
  readonly annulations = input<Annulation[]>([]);
  /** /app : bouton « Profil » dans la navigation. */
  readonly avecProfil = input(false);
  /** /app : « Réessayer » sous la note hors ligne (null : pas de bouton, réseau simulé). */
  readonly reessai = input<EtatReessai | null>(null);
  /** Heure depuis laquelle le mode soir est affiché (pause toutes les 25 min) ; null : l'heure du relevé. */
  readonly debutSoir = input<string | null>(null);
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
  /** « Prévu hier soir » : ouvre la version courte de l'activité. */
  readonly commencerCourte = output<string>();
  /** Ouvre « Combien de temps avez-vous ? ». */
  readonly demanderTemps = output<void>({ alias: 'temps' });
  readonly contexte = output<void>();
  readonly profil = output<void>();
  readonly ouvrirActivites = output<void>({ alias: 'activites' });
  readonly ouvrirProgres = output<void>({ alias: 'progres' });
  readonly reessayer = output<void>();
  /** « Rien ne tient dans le temps restant » : « Me le rappeler après le cours ». */
  readonly rappeler = output<void>();
  /** « Rien ne tient » : micro-activité d'une minute (une flashcard). */
  readonly micro = output<void>();

  /** « Me le rappeler après le cours » (sans cours connu : « plus tard »). */
  protected readonly libelleRappel = computed(() =>
    typeof this.etape().contexte.valeurs.prochainCours === 'string' ? 'Me le rappeler après le cours' : 'Me le rappeler plus tard',
  );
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
  /** De 00:00 à 06:00 : « Il est tard », « ce matin ». */
  protected readonly nuit = computed(() => this.soir() && apresMinuit(this.heure()));
  protected readonly dureeCourte = dureeCourte;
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
  /** « Il est tard et l'examen est demain : … » ; après minuit, l'heure : « Il est 01:20 et l'examen est demain : … ». */
  protected readonly phraseSoir = computed(() => {
    const j = this.etape().contexte.valeurs.examenJours;
    const examen = j === 0 ? " et l'examen est aujourd'hui" : j === 1 ? " et l'examen est demain" : '';
    return `Il est ${this.nuit() ? this.heure() : 'tard'}${examen} : on relit l'essentiel, sans nouvel exercice.`;
  });
  /** Idées du résumé recommandé (resumes.json). */
  protected readonly idees = computed(() => {
    const r = this.activites().recommandee;
    if (!this.soir() || r?.type !== 'resume') return [];
    return this.contenus.resumes()?.find((x) => x.activite === r.id)?.idees ?? [];
  });
  /** Une pause toutes les 25 minutes de travail, comptées depuis le début du mode soir (horloge simulée). */
  protected readonly pause = computed(() => {
    const heure = this.etape().contexte.heure;
    return pauseConseillee(this.debutSoir() ?? heure, heure);
  });
  /** Version courte la plus brève du catalogue, proposée pour le matin (« QCM rapide de 5 min »). */
  private readonly pourLeMatin = computed(() => {
    const courtes = (this.catalogue()?.activites ?? [])
      .flatMap((a) => (a.versionCourte && !a.enLigne ? [{ activite: a.id, ...a.versionCourte }] : []))
      .sort((a, b) => a.dureeMin - b.dureeMin);
    return courtes[0] ?? null;
  });
  /** « Demain matin : QCM rapide de 5 min » ; « Ce matin : … » après minuit. */
  protected readonly demain = computed(() => {
    const c = this.pourLeMatin();
    return c ? `${this.nuit() ? 'Ce matin' : 'Demain matin'} : ${c.titre} de ${c.dureeMin} min, gardé pour l’accueil` : null;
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
    // Le soir, la proposition pour le matin est enregistrée : elle reviendra en tête de l'accueil de jour.
    effect(() => {
      const c = this.soir() ? this.pourLeMatin() : null;
      if (c) untracked(() => void this.prevuMatin.prevoir(c.activite, c.titre, c.dureeMin));
    });
  }
}
