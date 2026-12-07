/**
 * Annales, sur téléphone comme sur ordinateur : choix du sujet (ou d'une partie de 20 min au plus sur téléphone et
 * en transport), épreuve chronométrée sur l'horloge de l'application avec pause et reprise, puis correction :
 * questions fermées corrigées automatiquement, questions ouvertes avec corrigé type et grille de barème cochée par
 * l'étudiant. La note sur 20 est enregistrée dans les progrès.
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

import { HorlogeApplication } from '../../../context/horloge-application';
import { CelluleTableau, NatureExercice, QuestionAnnale, SujetAnnales, TypeQuestionAnnale } from '../../../modele';
import { ContenusRevision } from '../../contenus-revision';
import { Icone } from '../../icone/icone';
import { IdsEnregistrement, SuiviRevision } from '../../suivi/suivi-revision';
import {
  CorrectionQuestion,
  ElementSujet,
  Epreuve,
  PAS_CHRONO_MS,
  aRemplir,
  chrono,
  cleCellule,
  cleJustification,
  corrigerQuestion,
  dureeCourte,
  enParties,
  epreuve,
  estRepondue,
  exercicesDe,
  nombreFr,
  noteSur20,
  partiesDuSujet,
  somme,
} from '../annales';
import { SessionAnnales, cleEpreuve } from '../session-annales';

/** Enregistrement automatique du brouillon après la dernière frappe. */
export const DELAI_BROUILLON_MS = 1500;

const NATURES: Record<NatureExercice, string> = {
  cours: 'Questions de cours',
  calcul: 'Exercice de calcul',
  'etude-de-cas': 'Étude de cas',
  'vrai-faux': 'Vrai ou faux justifié',
  tableau: 'Tableau à compléter',
};

const TYPES: Record<TypeQuestionAnnale, string> = {
  ouverte: 'question ouverte',
  numerique: 'réponse numérique',
  choix: 'choix unique',
  'vrai-faux': 'vrai ou faux',
  tableau: 'tableau',
};

type Phase = 'choix' | 'epreuve' | 'correction' | 'note';

@Component({
  selector: 'app-epreuve-annales',
  imports: [Icone],
  templateUrl: './epreuve-annales.html',
  styleUrl: './epreuve-annales.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.bureau]': "disposition() === 'bureau'",
    '(document:keydown)': 'clavier($event)',
  },
})
export class EpreuveAnnales {
  private readonly contenus = inject(ContenusRevision);
  protected readonly session = inject(SessionAnnales);
  private readonly horlogeApp = inject(HorlogeApplication);
  private readonly suivi = inject(SuiviRevision);
  private readonly injector = inject(Injector);

  /** Titre de l'activité (« Annales 2025 · sujet complet »). */
  readonly titre = input('Annales');
  /** Durée maximale d'une partie (téléphone, transport) ; null : sujets complets. */
  readonly partieMax = input<number | null>(null);
  readonly disposition = input<'telephone' | 'bureau'>('telephone');
  /** Téléphone : quitter les annales. */
  readonly fermer = output<void>();
  readonly voirProgres = output<void>();

  private readonly enonce = viewChild<ElementRef<HTMLElement>>('enonce');
  private readonly maintenant = signal(this.horlogeApp.maintenant());
  private brouillonEnAttente: ReturnType<typeof setTimeout> | null = null;
  /** Épreuve déjà corrigée dans cette ouverture : la corriger de nouveau remplace le résultat. */
  private rendue: { cle: string; ids: IdsEnregistrement } | null = null;

  protected readonly enParties = enParties;
  protected readonly nombreFr = nombreFr;
  protected readonly dureeCourte = dureeCourte;
  protected readonly cleJustification = cleJustification;
  protected readonly cleCellule = cleCellule;
  protected readonly aRemplir = aRemplir;
  protected readonly natures = NATURES;
  protected readonly types = TYPES;

  protected readonly phase = signal<Phase>('choix');
  /** Critères cochés par question, pendant la correction. */
  protected readonly coches = signal<Record<string, number[]>>({});
  protected readonly noteEnregistree = signal<{ note: number; points: number; total: number } | null>(null);

  protected readonly fichier = this.contenus.annales;
  protected readonly matiere = this.contenus.matiere;
  protected readonly sujets = computed(() => this.fichier()?.sujets ?? []);

  /** Pour l'écran de choix : temps passé, questions répondues, dernières notes. */
  protected readonly cartes = computed(() => {
    const brouillons = this.session.brouillons();
    const resultats = this.suivi.resultatsAnnales();
    const max = this.partieMax();
    return this.sujets().map((s) => {
      const b = brouillons[s.id];
      const elements = epreuve(s, null)!.elements;
      const repondues = b ? elements.filter((e) => estRepondue(e.question, b.reponses)).length : 0;
      const secondes = b ? Object.values(b.chronos).reduce((t, v) => t + v, 0) : 0;
      const notes = resultats.filter((r) => r.sujet === s.id && typeof r.note20 === 'number').sort((a, c) => c.le.localeCompare(a.le));
      const complete = notes.find((r) => r.partie === null || r.partie === undefined);
      const parties =
        max === null
          ? []
          : partiesDuSujet(s, max).map((p) => {
              const faite = notes.find((r) => r.partie === p.numero);
              return {
                numero: p.numero,
                exercices: exercicesDe(p.elements),
                dureeMin: p.dureeMin,
                points: p.points,
                commencee: !!b?.chronos[cleEpreuve(p.numero)],
                note: faite ? `${nombreFr(faite.points ?? 0)}/${nombreFr(faite.total ?? p.points)} pts` : null,
              };
            });
      return {
        sujet: s,
        exercices: s.exercices.length,
        questions: elements.length,
        repondues,
        minutes: Math.round(secondes / 60),
        commence: repondues > 0 || secondes > 0,
        derniereNote: complete ? `${nombreFr(complete.note20!)}/20` : null,
        parties,
      };
    });
  });

  // --- Épreuve ouverte ---
  protected readonly courante = computed<Epreuve | null>(() => {
    const e = this.session.epreuve();
    const s = this.sujets().find((x) => x.id === e?.sujet);
    return e && s ? epreuve(s, e.partie, this.partieMax() ?? undefined) : null;
  });
  private readonly ids = computed(() => this.courante()?.elements.map((e) => e.question.id) ?? []);
  protected readonly element = computed<ElementSujet | null>(() => {
    const els = this.courante()?.elements ?? [];
    return els.find((e) => e.question.id === this.session.question()) ?? els[0] ?? null;
  });
  protected readonly position = computed(() => {
    const el = this.element();
    return el ? this.courante()!.elements.indexOf(el) : -1;
  });
  protected readonly premiere = computed(() => this.position() <= 0);
  protected readonly derniere = computed(() => this.position() === this.ids().length - 1);
  protected readonly etats = computed(() => {
    const courante = this.element()?.question.id;
    const reponses = this.session.reponses();
    return (this.courante()?.elements ?? []).map(({ question }) => ({
      id: question.id,
      etat: question.id === courante ? 'en-cours' : estRepondue(question, reponses) ? 'redigee' : 'a-faire',
    }));
  });
  protected readonly libellesEtat: Record<string, string> = { 'en-cours': 'en cours', redigee: 'rédigée', 'a-faire': 'à faire' };
  protected readonly titreEpreuve = computed(() => {
    const e = this.courante();
    if (!e) return '';
    return e.partie === null ? e.sujet.titre : `${e.sujet.titre} · partie ${e.partie} / ${partiesDuSujet(e.sujet, this.partieMax()!).length}`;
  });
  protected readonly restant = computed(() => {
    const e = this.courante();
    return e ? Math.max(0, e.dureeMin * 60 - this.session.ecoulees(this.maintenant())) : 0;
  });
  protected readonly chrono = computed(() => chrono(this.restant()));
  protected readonly sur = computed(() => {
    const e = this.courante();
    if (!e) return '';
    return this.restant() > 0 ? `restant sur ${dureeCourte(e.dureeMin)}` : 'temps écoulé';
  });
  protected readonly enPause = computed(() => this.phase() === 'epreuve' && !this.session.enCours());
  protected readonly etatBrouillon = computed(() => {
    if (this.session.modifie()) return 'Brouillon modifié · enregistrement automatique';
    const a = this.session.enregistreA();
    return a ? `Brouillon enregistré à ${a}` : 'Brouillon enregistré dans ce navigateur';
  });
  /** L'énoncé de l'exercice est rappelé à sa première question dans l'épreuve, et à la demande ensuite. */
  protected readonly debutExercice = computed(() => {
    const el = this.element();
    const els = this.courante()?.elements ?? [];
    return !!el && els.find((e) => e.exercice === el.exercice) === el;
  });

  // --- Correction ---
  protected readonly corrections = computed<CorrectionQuestion[]>(() => {
    const reponses = this.session.reponses();
    const coches = this.coches();
    return (this.courante()?.elements ?? []).map((e) => corrigerQuestion(e.question, reponses, coches[e.question.id] ?? []));
  });
  protected readonly total = computed(() => this.courante()?.points ?? 0);
  protected readonly obtenus = computed(() => somme(this.corrections().map((c) => c.obtenus)));
  protected readonly auto = computed(() => ({
    obtenus: somme(this.corrections().map((c) => c.auto)),
    max: somme(this.corrections().map((c) => c.autoMax)),
  }));
  protected readonly note = computed(() => noteSur20(this.obtenus(), this.total()));

  constructor() {
    this.contenus.chargerAnnales();
    // Une épreuve déjà ouverte (retour d'un autre écran) reprend ; sinon, le choix du sujet.
    effect(() => {
      const e = this.courante();
      untracked(() => {
        if (e && this.phase() === 'choix') {
          this.phase.set('epreuve');
          this.session.demarrer();
        } else if (!e && this.phase() !== 'choix') {
          this.phase.set('choix');
        }
      });
    });
    const tic = setInterval(() => this.maintenant.set(this.horlogeApp.maintenant()), PAS_CHRONO_MS);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(tic);
      if (this.brouillonEnAttente) clearTimeout(this.brouillonEnAttente);
      void this.session.fermer(this.heure());
    });
  }

  // --- Choix ---

  protected commencer(sujet: SujetAnnales, partie: number | null): void {
    this.session.ouvrir(sujet.id, partie);
    this.coches.set({});
    this.noteEnregistree.set(null);
    const ids = this.ids();
    if (!ids.includes(this.session.question() ?? '')) this.session.aller(ids[0], ids);
    this.phase.set('epreuve');
    this.session.demarrer();
    this.focaliser();
  }

  protected recommencer(sujet: SujetAnnales): void {
    void this.session.recommencer(sujet.id, this.heure());
  }

  protected retourAuChoix(): void {
    void this.session.fermer(this.heure());
    this.phase.set('choix');
  }

  // --- Épreuve ---

  protected allerA(id: string): void {
    this.session.aller(id, this.ids());
  }

  protected suivante(): void {
    this.session.suivante(this.ids());
    this.focaliser();
  }

  protected precedente(): void {
    this.session.precedente(this.ids());
    this.focaliser();
  }

  protected basculerPause(): void {
    if (this.session.enCours()) {
      this.session.pause();
      this.enregistrer();
    } else {
      this.session.demarrer();
      this.focaliser();
    }
  }

  protected saisir(cle: string, valeur: string): void {
    this.session.ecrire(cle, valeur);
    if (this.brouillonEnAttente) clearTimeout(this.brouillonEnAttente);
    this.brouillonEnAttente = setTimeout(() => this.enregistrer(), DELAI_BROUILLON_MS);
  }

  protected enregistrer(): void {
    if (this.brouillonEnAttente) clearTimeout(this.brouillonEnAttente);
    this.brouillonEnAttente = null;
    void this.session.enregistrer(this.heure());
  }

  /** Remise de la copie : chronomètre arrêté, brouillon enregistré, correction. */
  protected rendre(): void {
    this.session.pause();
    this.enregistrer();
    this.phase.set('correction');
    this.focaliser();
  }

  protected reprendreEpreuve(): void {
    this.phase.set('epreuve');
    this.session.demarrer();
  }

  // --- Correction ---

  protected cocher(id: string, indice: number, coche: boolean): void {
    this.coches.update((c) => {
      const avant = c[id] ?? [];
      return { ...c, [id]: coche ? [...new Set([...avant, indice])] : avant.filter((i) => i !== indice) };
    });
  }

  protected question(id: string): ElementSujet | undefined {
    return this.courante()?.elements.find((e) => e.question.id === id);
  }

  /** Enregistre la note sur 20 dans les progrès (corrigée de nouveau : remplace la précédente). */
  protected enregistrerNote(): void {
    const e = this.courante();
    if (!e) return;
    const maintenant = this.horlogeApp.maintenant();
    const dureeS = this.session.ecoulees(maintenant);
    const repondues = e.elements.filter((x) => estRepondue(x.question, this.session.reponses())).length;
    const note = this.note();
    const cle = `${e.sujet.id}:${cleEpreuve(e.partie)}`;
    const avant = this.rendue?.cle === cle ? this.rendue.ids : undefined;
    this.noteEnregistree.set({ note, points: this.obtenus(), total: this.total() });
    this.phase.set('note');
    void this.suivi
      .terminerAnnales(
        {
          titre: e.partie === null ? e.sujet.titre : `${e.sujet.titre} · partie ${e.partie}`,
          sujet: e.sujet.id,
          partie: e.partie,
          questions: e.elements.length,
          repondues,
          dureeS,
          debut: new Date(maintenant.getTime() - dureeS * 1000),
          points: this.obtenus(),
          total: this.total(),
          note20: note,
        },
        avant,
      )
      .then((ids) => (this.rendue = { cle, ids }));
  }

  // --- Affichage ---

  protected reponse(cle: string): string {
    return this.session.reponses()[cle] ?? '';
  }

  protected texteCellule(cellule: CelluleTableau): string {
    return 'texte' in cellule ? cellule.texte : '';
  }

  /** « 2 pts », « 1,5 pt » */
  protected points(n: number): string {
    return `${nombreFr(n)} pt${n >= 2 ? 's' : ''}`;
  }

  protected saisieLisible(q: QuestionAnnale): string {
    const r = this.session.reponses()[q.id] ?? '';
    if (q.type === 'choix') return r === '' ? 'sans réponse' : q.choix[Number(r)] ?? 'sans réponse';
    if (q.type === 'vrai-faux') return r === 'vrai' ? 'Vrai' : r === 'faux' ? 'Faux' : 'sans réponse';
    return r.trim() || 'sans réponse';
  }

  /** Raccourcis de l'épreuve : Alt+→ / Alt+← (questions), Ctrl+S (brouillon). */
  protected clavier(e: KeyboardEvent): void {
    if (this.phase() !== 'epreuve' || this.enPause() || !this.element()) return;
    if (e.altKey && !e.ctrlKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      e.preventDefault();
      if (e.key === 'ArrowRight') this.suivante();
      else this.precedente();
    } else if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      this.enregistrer();
    }
  }

  private heure(): string {
    const d = this.horlogeApp.maintenant();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  private focaliser(): void {
    afterNextRender(() => this.enonce()?.nativeElement.focus(), { injector: this.injector });
  }
}
