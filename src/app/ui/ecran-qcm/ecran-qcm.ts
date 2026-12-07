/**
 * QCM (qcm.json) : une question par fiche, quatre réponses, correction immédiate avec l'explication,
 * puis le score et les questions à revoir. Le « QCM rapide » (version courte, transport ou temps court)
 * garde les premières questions. Un QCM terminé est enregistré (résultats, progrès par chapitre, historique).
 */

import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { CatalogueActivites, EtapeAssistant } from '../../modele';
import { HorlogeApplication } from '../../context/horloge-application';
import { espaceSurCommande, toucheIgnoree } from '../clavier';
import { ContenusRevision } from '../contenus-revision';
import { ContexteLateral, Raccourci } from '../contexte-lateral/contexte-lateral';
import { Icone } from '../icone/icone';
import { SuiviRevision } from '../suivi/suivi-revision';

export const LETTRES = ['A', 'B', 'C', 'D', 'E', 'F'];

@Component({
  selector: 'app-ecran-qcm',
  imports: [Icone, ContexteLateral],
  templateUrl: './ecran-qcm.html',
  styleUrls: ['../activite-commune.css', '../deux-colonnes.css', '../panneau-lateral.css', './ecran-qcm.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown)': 'clavier($event)' },
})
export class EcranQcm {
  private readonly contenus = inject(ContenusRevision);
  private readonly injector = inject(Injector);
  private readonly hote = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly suivi = inject(SuiviRevision);
  /** L'horloge de l'application (simulée et accélérée dans /demo et dans le panneau Contexte). */
  private readonly horlogeApp = inject(HorlogeApplication);
  private debut = this.horlogeApp.maintenant();

  readonly titre = input('QCM');
  /** QCM rapide : les premières questions seulement. */
  readonly courte = input(false);
  readonly catalogue = input<CatalogueActivites | null>(null);
  /** Contexte affiché dans le panneau latéral (ordinateur) ; null : pas de bloc Contexte. */
  readonly etape = input<EtapeAssistant | null>(null);
  readonly fermer = output<void>();

  private readonly enonce = viewChild<ElementRef<HTMLElement>>('enonce');
  private readonly bilan = viewChild<ElementRef<HTMLElement>>('bilan');

  protected readonly lettres = LETTRES;
  protected readonly raccourcis: Raccourci[] = [
    { touches: ['1', '2', '3', '4'], action: 'Répondre (ou A à D)' },
    { touches: ['→', 'Entrée'], action: 'Question suivante' },
  ];
  protected readonly etatsTexte: Record<string, string> = { faite: 'juste', fausse: 'fausse', courante: 'en cours', 'a-venir': 'à faire' };
  protected readonly questions = computed(() => {
    const p = this.contenus.qcm();
    if (!p) return [];
    return this.courte() ? p.questions.slice(0, p.versionCourte) : p.questions;
  });
  protected readonly index = signal(0);
  /** Réponse choisie (indice) pour chaque question déjà jouée. */
  protected readonly reponses = signal<number[]>([]);
  protected readonly question = computed(() => this.questions()[this.index()] ?? null);
  protected readonly choisie = computed(() => this.reponses()[this.index()] ?? null);
  protected readonly repondues = computed(() => this.reponses().filter((r) => r !== undefined).length);
  protected readonly bonnes = computed(() => this.reponses().filter((r, i) => r === this.questions()[i]?.bonne).length);
  protected readonly terminee = computed(() => this.questions().length > 0 && this.index() >= this.questions().length);
  protected readonly derniere = computed(() => this.index() === this.questions().length - 1);
  protected readonly segments = computed(() =>
    this.questions().map((q, i) => {
      const r = this.reponses()[i];
      if (r !== undefined) return r === q.bonne ? 'faite' : 'fausse';
      return i === this.index() ? 'courante' : 'a-venir';
    }),
  );
  protected readonly aRevoir = computed(() =>
    this.questions().flatMap((q, i) => {
      const r = this.reponses()[i];
      return r !== undefined && r !== q.bonne ? [{ question: q, bonne: `${LETTRES[q.bonne]} · ${q.choix[q.bonne]}` }] : [];
    }),
  );
  /** « CH. 11 · ADAPTATION DYNAMIQUE » */
  protected readonly chapitre = computed(() => {
    const q = this.question();
    if (!q) return '';
    const titre = this.catalogue()?.chapitres.find((c) => c.numero === q.chapitre)?.titre;
    return `CH. ${q.chapitre}${titre ? ' · ' + titre : ''}`.toUpperCase();
  });
  protected readonly appreciation = computed(() => {
    const part = this.bonnes() / Math.max(1, this.questions().length);
    if (part === 1) return 'Sans faute.';
    if (part >= 0.7) return 'Bien : quelques points à revoir.';
    if (part >= 0.5) return 'À consolider : relisez les explications.';
    return 'À retravailler : relisez le résumé des chapitres.';
  });

  constructor() {
    this.contenus.chargerQcm();
  }

  protected choisir(choix: number): void {
    const q = this.question();
    if (!q || this.choisie() !== null || choix >= q.choix.length) return;
    this.reponses.update((r) => {
      const suite = [...r];
      suite[this.index()] = choix;
      return suite;
    });
  }

  /** Question suivante, ou le score après la dernière ; le focus suit (lecteur d'écran, clavier). */
  protected suivante(): void {
    if (this.choisie() === null) return;
    this.index.update((i) => i + 1);
    if (this.terminee()) this.enregistrer();
    afterNextRender(() => (this.enonce() ?? this.bilan())?.nativeElement.focus(), { injector: this.injector });
  }

  protected recommencer(): void {
    this.index.set(0);
    this.reponses.set([]);
    this.debut = this.horlogeApp.maintenant();
    afterNextRender(() => this.enonce()?.nativeElement.focus(), { injector: this.injector });
  }

  private enregistrer(): void {
    const reponses = this.questions().map((q, i) => ({ question: q.id, chapitre: q.chapitre, juste: this.reponses()[i] === q.bonne }));
    void this.suivi.terminerQcm(this.titre(), this.courte(), reponses, this.debut);
  }

  /**
   * Sur tout le document : 1 à 4 (ou A à D) choisissent, flèche droite passe à la suite une fois la réponse
   * donnée ; Entrée aussi, sauf sur un bouton (il s'active déjà lui-même).
   */
  protected clavier(e: KeyboardEvent): void {
    if (toucheIgnoree(e, this.hote.nativeElement) || !this.question()) return;
    const touche = e.key.toUpperCase();
    const choix = /^[1-6]$/.test(touche) ? Number(touche) - 1 : touche.length === 1 ? LETTRES.indexOf(touche) : -1;
    if (choix >= 0 && choix < (this.question()?.choix.length ?? 0) && this.choisie() === null) {
      e.preventDefault();
      this.choisir(choix);
    } else if ((e.key === 'ArrowRight' || (e.key === 'Enter' && !espaceSurCommande(e))) && this.choisie() !== null) {
      e.preventDefault();
      this.suivante();
    }
  }
}
