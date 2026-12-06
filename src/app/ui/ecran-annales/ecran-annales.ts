/**
 * Annales sur téléphone : le même sujet que l'écran PC (annales.json, version courte « partie 1 » comprise),
 * une question par écran. Même brouillon que sur PC (SessionAnnales, localStorage) : une réponse commencée
 * sur l'ordinateur se retrouve sur le téléphone. Enregistrement automatique 1,5 s après la dernière frappe,
 * et à la fermeture ; chronomètre de l'épreuve ; bilan des questions répondues à la fin, enregistré dans les
 * résultats (progrès, historique).
 */

import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { EtapeAssistant } from '../../modele';
import { HorlogeApplication } from '../../context/horloge-application';
import { PAS_CHRONO_MS, chrono, dureeCourte, enParties, questionsDuSujet } from '../annales/annales';
import { SessionAnnales } from '../annales/session-annales';
import { ContenusRevision } from '../contenus-revision';
import { Icone } from '../icone/icone';
import { IdsEnregistrement, SuiviRevision } from '../suivi/suivi-revision';

/** Même délai que l'écran PC. */
const DELAI_BROUILLON_MS = 1500;

@Component({
  selector: 'app-ecran-annales',
  imports: [Icone],
  templateUrl: './ecran-annales.html',
  styleUrls: ['../activite-commune.css', './ecran-annales.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranAnnales {
  private readonly contenus = inject(ContenusRevision);
  protected readonly session = inject(SessionAnnales);
  /** L'horloge de l'application (simulée et accélérée dans /demo et dans le panneau Contexte). */
  private readonly horlogeApp = inject(HorlogeApplication);
  private readonly injector = inject(Injector);
  private readonly suivi = inject(SuiviRevision);
  /** Épreuve déjà rendue dans cette ouverture : la rendre de nouveau remplace le résultat. */
  private rendue: IdsEnregistrement | undefined;

  readonly etape = input.required<EtapeAssistant>();
  readonly titre = input('Annales');
  /** Version courte : durée de la partie 1 (min) ; null : sujet complet. */
  readonly dureeCourteMin = input<number | null>(null);
  readonly fermer = output<void>();

  private readonly enonce = viewChild<ElementRef<HTMLElement>>('enonce');
  private readonly maintenant = signal(this.horlogeApp.maintenant());
  private brouillonEnAttente: ReturnType<typeof setTimeout> | null = null;

  protected readonly enParties = enParties;
  protected readonly bilan = signal(false);
  protected readonly questions = computed(() => {
    const s = this.contenus.annales();
    return s ? questionsDuSujet(s, this.dureeCourteMin()) : [];
  });
  private readonly numeros = computed(() => this.questions().map((q) => q.numero));
  protected readonly question = computed(
    () => this.questions().find((q) => q.numero === this.session.question()) ?? this.questions()[0] ?? null,
  );
  protected readonly position = computed(() => this.questions().indexOf(this.question()!));
  protected readonly derniere = computed(() => this.position() === this.questions().length - 1);
  protected readonly reponse = computed(() => {
    const q = this.question();
    return q ? (this.session.reponses()[q.numero] ?? '') : '';
  });
  protected readonly repondues = computed(() => this.questions().filter((q) => (this.session.reponses()[q.numero] ?? '').trim()));
  protected readonly segments = computed(() =>
    this.questions().map((q) =>
      q.numero === this.question()?.numero ? 'courante' : (this.session.reponses()[q.numero] ?? '').trim() ? 'faite' : 'a-venir',
    ),
  );
  protected readonly dureeTotale = computed(() => dureeCourte(this.questions().reduce((t, q) => t + q.dureeMin, 0)));
  protected readonly chrono = computed(() => chrono(this.session.ecoulees(this.maintenant())));
  protected readonly etatBrouillon = computed(() => {
    if (this.session.modifie()) return 'Brouillon modifié · enregistrement automatique';
    const a = this.session.enregistreA();
    return a ? `Brouillon enregistré à ${a}` : 'Brouillon enregistré dans ce navigateur';
  });

  constructor() {
    this.contenus.chargerAnnales();
    // Le chronomètre part à l'ouverture ; la question en cours revient dans le sujet affiché.
    effect(() => {
      if (!this.numeros().length) return;
      const heure = this.etape().contexte.heure;
      untracked(() => {
        this.session.demarrer(heure);
        if (!this.numeros().includes(this.session.question())) this.session.aller(this.numeros()[0], this.numeros());
      });
    });
    const tic = setInterval(() => this.maintenant.set(this.horlogeApp.maintenant()), PAS_CHRONO_MS);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(tic);
      if (this.brouillonEnAttente) this.enregistrer();
    });
  }

  protected saisir(texte: string): void {
    const q = this.question();
    if (!q) return;
    this.session.ecrire(q.numero, texte);
    if (this.brouillonEnAttente) clearTimeout(this.brouillonEnAttente);
    this.brouillonEnAttente = setTimeout(() => this.enregistrer(), DELAI_BROUILLON_MS);
  }

  protected suivante(): void {
    if (this.derniere()) {
      this.terminer();
      return;
    }
    this.session.suivante(this.numeros());
    this.focaliser();
  }

  protected precedente(): void {
    this.session.precedente(this.numeros());
    this.focaliser();
  }

  /** Bilan : questions répondues ou non ; le brouillon est enregistré. */
  protected terminer(): void {
    this.enregistrer();
    this.bilan.set(true);
    const maintenant = this.horlogeApp.maintenant();
    const ecoulees = this.session.ecoulees(maintenant);
    void this.suivi
      .terminerAnnales(
        this.titre(),
        this.dureeCourteMin() !== null,
        this.questions().length,
        this.repondues().length,
        ecoulees,
        new Date(maintenant.getTime() - ecoulees * 1000),
        this.rendue,
      )
      .then((ids) => (this.rendue = ids));
  }

  protected reprendre(numero: number): void {
    this.session.aller(numero, this.numeros());
    this.bilan.set(false);
    this.focaliser();
  }

  private enregistrer(): void {
    if (this.brouillonEnAttente) clearTimeout(this.brouillonEnAttente);
    this.brouillonEnAttente = null;
    this.session.enregistrer(this.session.horloge(this.horlogeApp.maintenant()));
  }

  private focaliser(): void {
    afterNextRender(() => this.enonce()?.nativeElement.focus(), { injector: this.injector });
  }
}
