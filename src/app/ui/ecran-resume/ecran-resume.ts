/**
 * Résumé : une page de lecture par chapitre (resumes.json), aux couleurs du mode ; gros texte en transport.
 * Écoute (activité audio) : la même page, lue par la synthèse vocale du navigateur, avec lecture, pause
 * et vitesse. Le son reste interdit quand le moteur l'exclut (bruit fort ou inconnu, contexte incertain,
 * économie) : le bouton se désactive et une lecture en cours s'arrête aussitôt.
 * En refermant l'écran après au moins 20 s, la lecture (pages vues) rejoint l'historique des séances.
 */

import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { CatalogueActivites, ConfigurationInterface, EtapeAssistant } from '../../modele';
import { HorlogeApplication } from '../../context/horloge-application';
import { LecteurVocal, phrasesDuResume, texteVitesse } from '../audio/lecteur-vocal';
import { espaceSurCommande, toucheIgnoree } from '../clavier';
import { ContenusRevision } from '../contenus-revision';
import { ContexteLateral, Raccourci } from '../contexte-lateral/contexte-lateral';
import { Icone } from '../icone/icone';
import { SuiviRevision } from '../suivi/suivi-revision';

/** Une lecture plus courte (écran ouvert puis refermé) ne compte pas comme une séance. */
export const DUREE_MIN_LECTURE_S = 20;

@Component({
  selector: 'app-ecran-resume',
  imports: [Icone, ContexteLateral],
  templateUrl: './ecran-resume.html',
  styleUrls: ['../activite-commune.css', '../deux-colonnes.css', '../panneau-lateral.css', './ecran-resume.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [LecteurVocal],
  host: { '[class.grand]': "configuration().mode === 'transport'", '(document:keydown)': 'clavier($event)' },
})
export class EcranResume {
  private readonly contenus = inject(ContenusRevision);
  protected readonly lecteur = inject(LecteurVocal);
  private readonly suivi = inject(SuiviRevision);
  /** L'horloge de l'application (simulée et accélérée dans /demo et dans le panneau Contexte). */
  private readonly horlogeApp = inject(HorlogeApplication);
  private readonly ouverture = this.horlogeApp.maintenant();
  private readonly hote = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Chapitres dont la page a été affichée. */
  private readonly pagesVues = new Set<number>();
  /** Nombre de pages vues, pour le panneau latéral. */
  private readonly nombreVues = signal(0);

  readonly configuration = input.required<ConfigurationInterface>();
  readonly catalogue = input<CatalogueActivites | null>(null);
  /** Chapitre de la première page affichée (celui de l'activité). */
  readonly chapitre = input<number | null>(null);
  /** Activité audio : la page est lue à voix haute. */
  readonly ecoute = input(false);
  /** Raison pour laquelle le son est interdit maintenant ; null : permis. */
  readonly interdiction = input<string | null>(null);
  /** Contexte affiché dans le panneau latéral (ordinateur) ; null : pas de bloc Contexte. */
  readonly etape = input<EtapeAssistant | null>(null);
  readonly fermer = output<void>();

  private readonly article = viewChild<ElementRef<HTMLElement>>('article');

  protected readonly texteVitesse = texteVitesse;
  protected readonly pages = computed(() => [...(this.contenus.resumes() ?? [])].sort((a, b) => a.chapitre - b.chapitre));
  protected readonly index = linkedSignal(() => Math.max(0, this.pages().findIndex((p) => p.chapitre === this.chapitre())));
  protected readonly page = computed(() => this.pages()[this.index()] ?? null);
  protected readonly precedente = computed(() => this.pages()[this.index() - 1] ?? null);
  protected readonly suivante = computed(() => this.pages()[this.index() + 1] ?? null);
  /** « CH. 8 · MODÉLISATION DU CONTEXTE » */
  protected readonly surtitre = computed(() => {
    const p = this.page();
    if (!p) return '';
    const titre = this.catalogue()?.chapitres.find((c) => c.numero === p.chapitre)?.titre;
    return `CH. ${p.chapitre}${titre ? ' · ' + titre : ''}`.toUpperCase();
  });
  /** Ligne d'état du lecteur, annoncée aux lecteurs d'écran. */
  protected readonly etatLecture = computed(() => {
    if (!this.lecteur.disponible) return 'Ce navigateur ne sait pas lire à voix haute : le texte reste lisible ci-dessous.';
    const interdit = this.interdiction();
    if (interdit) return `Écoute interdite : ${interdit}. Le texte reste lisible ci-dessous.`;
    const message = this.lecteur.message();
    if (message) return message;
    const position = `phrase ${Math.min(this.lecteur.index() + 1, this.lecteur.total())} / ${this.lecteur.total()}`;
    switch (this.lecteur.etat()) {
      case 'lecture':
        return `Lecture · ${position}`;
      case 'pause':
        return `En pause · ${position}`;
      case 'fin':
        return 'Lecture terminée';
      default:
        return `Prêt à lire · ${this.lecteur.total()} phrases`;
    }
  });
  /** « 1 chapitre lu sur 6 », « 4 chapitres lus sur 6 » */
  protected readonly pagesLues = computed(() => {
    const n = this.nombreVues();
    return `${n} chapitre${n > 1 ? 's' : ''} lu${n > 1 ? 's' : ''} sur ${this.pages().length}`;
  });
  protected readonly raccourcis = computed<Raccourci[]>(() => [
    { touches: ['←', '→'], action: 'Chapitre précédent ou suivant' },
    ...(this.ecoute() ? [{ touches: ['Espace'], action: 'Lecture ou pause' }] : []),
  ]);
  protected readonly libelleLecture = computed(() => {
    const e = this.lecteur.etat();
    return e === 'lecture' ? 'PAUSE' : e === 'pause' ? 'REPRENDRE' : e === 'fin' ? 'RÉÉCOUTER' : 'LECTURE';
  });

  constructor() {
    this.contenus.chargerResumes();
    // Autre page : la voix se tait, la lecture repartira du début de ce chapitre.
    effect(() => {
      const page = this.page();
      untracked(() => this.lecteur.charger(page ? phrasesDuResume(page) : []));
    });
    effect(() => {
      const page = this.page();
      if (!page) return;
      this.pagesVues.add(page.chapitre);
      untracked(() => this.nombreVues.set(this.pagesVues.size));
    });
    inject(DestroyRef).onDestroy(() => {
      const duree = (this.horlogeApp.maintenant().getTime() - this.ouverture.getTime()) / 1000;
      if (duree < DUREE_MIN_LECTURE_S || !this.pagesVues.size) return;
      const chapitres = [...this.pagesVues].sort((a, b) => a - b).join(', ');
      const titre = `${this.ecoute() ? 'Écoute du résumé' : 'Résumé'} · ch. ${chapitres}`;
      void this.suivi.terminerLecture(titre, this.ecoute(), this.pagesVues.size, this.ouverture);
    });
    // Le son devient interdit (bruit fort ou inconnu, économie…) : la lecture s'arrête.
    effect(() => {
      const raison = this.interdiction();
      if (raison) untracked(() => this.lecteur.interrompre(raison));
    });
  }

  protected basculerLecture(): void {
    if (this.lecteur.enLecture()) this.lecteur.pause();
    else if (!this.interdiction()) this.lecteur.lire();
  }

  protected aller(pas: 1 | -1): void {
    this.allerA(this.index() + pas);
  }

  /** Page d'un chapitre (sommaire du panneau, flèches) ; le focus va sur la page, lue depuis le haut. */
  protected allerA(cible: number): void {
    if (cible < 0 || cible >= this.pages().length) return;
    this.index.set(cible);
    const article = this.article()?.nativeElement;
    article?.scrollTo?.({ top: 0 });
    article?.focus();
  }

  /** Sur tout le document : ← → changent de chapitre ; en écoute, Espace lance ou met en pause la lecture. */
  protected clavier(e: KeyboardEvent): void {
    if (toucheIgnoree(e, this.hote.nativeElement) || !this.page()) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      this.aller(e.key === 'ArrowRight' ? 1 : -1);
    } else if (e.key === ' ' && this.ecoute() && !espaceSurCommande(e)) {
      e.preventDefault();
      this.basculerLecture();
    }
  }
}
