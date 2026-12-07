/**
 * Écran PC (maquette BureauBibliotheque) : terminal ordinateur, deux colonnes et raccourcis clavier.
 * Colonne principale : annales chronométrées jouables (6 questions, zone de réponse, brouillon gardé dans le navigateur)
 * quand les annales sont recommandées ; sinon l'activité recommandée et les autres.
 * Colonne de droite : plan du temps disponible, progression par chapitre, raccourcis.
 * Clavier : Alt+→ / Alt+← (questions), Ctrl+S (brouillon), F (mode concentration, hors zone de saisie).
 */

import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';

import { HorlogeApplication } from '../../context/horloge-application';
import { CatalogueActivites, EtapeAssistant, LIBELLES_LIEUX, LIBELLES_RESEAUX, Lieu, Reseau } from '../../modele';
import { PAS_CHRONO_MS, chrono, dureeCourte, dureeLongue, enParties, planDuTemps, questionsDuSujet } from '../annales/annales';
import { SessionAnnales } from '../annales/session-annales';
import { ContenusRevision } from '../contenus-revision';
import { Icone } from '../icone/icone';
import { Annulation, EtatReessai, MatieresEcran, activitesEcran, libelleCommencer, majuscule } from '../presentation';
import { IdsEnregistrement, SuiviRevision } from '../suivi/suivi-revision';

/** Enregistrement automatique du brouillon, après la dernière frappe. */
export const DELAI_BROUILLON_MS = 1500;

@Component({
  selector: 'app-ecran-bureau',
  imports: [Icone],
  templateUrl: './ecran-bureau.html',
  styleUrl: './ecran-bureau.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown)': 'clavier($event)',
    '[class.concentration]': 'concentration()',
  },
})
export class EcranBureau {
  private readonly session = inject(SessionAnnales);
  private readonly contenus = inject(ContenusRevision);
  /** L'horloge de l'application (simulée et accélérée dans /demo et dans le panneau Contexte). */
  private readonly horlogeApp = inject(HorlogeApplication);
  private readonly suivi = inject(SuiviRevision);
  /** Épreuve rendue dans cette ouverture (la rendre de nouveau remplace le résultat). */
  private rendue: IdsEnregistrement | undefined;
  /** « Épreuve rendue : 4/6 questions traitées · 18 min » */
  protected readonly messageRendu = signal<string | null>(null);

  readonly etape = input.required<EtapeAssistant>();
  readonly catalogue = input<CatalogueActivites | null>(null);
  readonly annulations = input<Annulation[]>([]);
  /** /app : bouton « Profil ». */
  readonly avecProfil = input(false);
  /** /app : « Réessayer » sous la note hors ligne (null : réseau simulé). */
  readonly reessai = input<EtatReessai | null>(null);
  /** Matière en cours (/app) : nommée dans la pastille d'examen. */
  readonly matieres = input<MatieresEcran | null>(null);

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
  protected readonly enParties = enParties;
  /** F : la colonne de droite et le bandeau disparaissent. */
  protected readonly concentration = signal(false);
  /** Activité ouverte dans la colonne principale ; null : la recommandée. */
  private readonly ouverte = signal<string | null>(null);
  /** Horloge réelle, une fois par seconde, pour le chronomètre. */
  private readonly maintenant = signal(this.horlogeApp.maintenant());
  private brouillonEnAttente: ReturnType<typeof setTimeout> | null = null;

  private readonly contexteCourant = computed(() => this.etape().contexte);
  private readonly valeurs = computed(() => this.contexteCourant().valeurs);
  protected readonly activites = computed(() => activitesEcran(this.etape(), this.catalogue()));
  protected readonly temps = computed(() => {
    const t = this.valeurs().tempsDisponibleMin;
    return typeof t === 'number' ? t : null;
  });
  private readonly calme = computed(() => this.contexteCourant().etiquettes.includes('Calme'));

  /** « Bibliothèque », « 38 dB · calme », « Wi-Fi », « Secteur », « 2 h devant vous » */
  protected readonly puces = computed(() => {
    const v = this.valeurs();
    const puces: string[] = [];
    puces.push(typeof v.lieu === 'string' ? majuscule(LIBELLES_LIEUX[v.lieu as Lieu]) : 'Lieu inconnu');
    if (typeof v.bruitDb === 'number') puces.push(`${v.bruitDb} dB${this.calme() ? ' · calme' : ''}`);
    const reseau = v.reseau as Reseau | null;
    puces.push(reseau ? (reseau === 'aucun' ? 'Hors ligne' : LIBELLES_RESEAUX[reseau]) : 'Réseau ?');
    if (v.enCharge === true) puces.push('Secteur');
    else if (typeof v.batterie === 'number') puces.push(`${v.batterie} %`);
    if (this.temps() !== null) puces.push(`${dureeCourte(this.temps()!)} devant vous`);
    return puces;
  });
  protected readonly examen = computed(() => {
    const j = this.valeurs().examenJours;
    const m = this.matieres();
    if (typeof j !== 'number') return m ? m.nom : null;
    return m ? `${m.nom} · examen J-${j}` : `Examen J-${j}`;
  });

  /** Activité de la colonne principale, et sa version (complète ou courte). */
  protected readonly travail = computed(() => {
    const a = this.activites();
    const id = this.ouverte() ?? a.recommandee?.id ?? null;
    const affichee = a.classement.find((x) => x.id === id && !x.exclue) ?? a.recommandee;
    const score = this.etape().decision.classement.find((s) => s.activiteId === affichee?.id);
    return affichee ? { activite: affichee, courte: score?.version === 'courte' } : null;
  });
  protected readonly enAnnales = computed(() => this.travail()?.activite.type === 'annales');

  /** « Ordinateur, lieu calme et 2 heures devant vous : annales chronométrées, deux colonnes et raccourcis clavier. » */
  protected readonly phraseAffichage = computed(() => {
    const morceaux = ['Ordinateur'];
    if (this.calme()) morceaux.push('lieu calme');
    if (this.temps() !== null) morceaux.push(`${dureeLongue(this.temps()!)} devant vous`);
    const liste = morceaux.length > 1 ? `${morceaux.slice(0, -1).join(', ')} et ${morceaux.at(-1)}` : morceaux[0];
    const suite = this.enAnnales() ? 'annales chronométrées, deux colonnes et raccourcis clavier' : 'deux colonnes et raccourcis clavier';
    return `${liste} : ${suite}.`;
  });
  protected readonly notes = computed(() => {
    const c = this.etape().configuration;
    const notes: { icone: 'hors-ligne' | 'batterie'; texte: string }[] = [];
    if (c.horsLigne) notes.push({ icone: 'hors-ligne', texte: 'Hors ligne : seuls les contenus téléchargés restent disponibles.' });
    if (c.economie) notes.push({ icone: 'batterie', texte: 'Mode économie : animations coupées, audio et vidéo masqués.' });
    return notes;
  });

  // --- Annales chronométrées ---
  protected readonly sujet = this.contenus.annales;
  protected readonly questions = computed(() => {
    const s = this.sujet();
    const t = this.travail();
    if (!s || !t) return [];
    return questionsDuSujet(s, t.courte ? t.activite.dureeMin : null);
  });
  private readonly numeros = computed(() => this.questions().map((q) => q.numero));
  protected readonly question = computed(() => this.questions().find((q) => q.numero === this.session.question()) ?? this.questions()[0] ?? null);
  protected readonly surtitre = computed(() => this.travail()?.activite.titre.toUpperCase() ?? '');
  protected readonly titreSujet = computed(() => this.sujet()?.titre.split(' · ')[0] ?? '');
  protected readonly dureeTotaleMin = computed(() => this.questions().reduce((t, q) => t + q.dureeMin, 0));
  protected readonly restant = computed(() => Math.max(0, this.dureeTotaleMin() * 60 - this.session.ecoulees(this.maintenant())));
  protected readonly chrono = computed(() => chrono(this.restant()));
  protected readonly sur = computed(() => (this.restant() > 0 ? `restant sur ${dureeCourte(this.dureeTotaleMin())}` : 'temps écoulé'));
  protected readonly etatsQuestions = computed(() => {
    const courante = this.question()?.numero;
    const reponses = this.session.reponses();
    return this.questions().map((q) => ({
      numero: q.numero,
      etat: q.numero === courante ? 'en-cours' : reponses[q.numero]?.trim() ? 'redigee' : 'a-faire',
    }));
  });
  protected readonly libellesEtat: Record<string, string> = { 'en-cours': 'en cours', redigee: 'rédigée', 'a-faire': 'à faire' };
  protected readonly chapitreQuestion = computed(() => {
    const q = this.question();
    const c = this.catalogue()?.chapitres.find((x) => x.numero === q?.chapitre);
    return c ? c.titre.toLowerCase() : q ? `chapitre ${q.chapitre}` : '';
  });
  protected readonly reponse = computed(() => {
    const q = this.question();
    return q ? (this.session.reponses()[q.numero] ?? '') : '';
  });
  protected readonly premiere = computed(() => this.numeros()[0] === this.question()?.numero);
  protected readonly derniere = computed(() => this.numeros().at(-1) === this.question()?.numero);
  protected readonly etatBrouillon = computed(() => {
    if (this.session.modifie()) return 'Brouillon modifié · enregistrement automatique';
    const a = this.session.enregistreA();
    return a ? `Brouillon enregistré à ${a}` : 'Brouillon enregistré dans ce navigateur';
  });

  // --- Colonne de droite ---
  protected readonly titrePlan = computed(() => {
    const t = this.temps();
    if (t === null) return 'Plan de la séance';
    return t % 60 === 0 && t >= 60 ? `Plan des ${dureeLongue(t)}` : `Plan de ${dureeCourte(t)}`;
  });
  protected readonly plan = computed(() => {
    const t = this.temps();
    const travail = this.travail();
    if (t === null || !travail) return [];
    const annales = travail.activite.type === 'annales';
    return planDuTemps(
      this.contexteCourant().heure,
      t,
      { libelle: annales ? 'Annales chronométrées' : travail.activite.titre, dureeMin: annales ? this.dureeTotaleMin() || travail.activite.dureeMin : travail.activite.dureeMin },
      annales ? 'Correction et points faibles' : 'Révision des points faibles',
    );
  });
  /** Progression réelle (/app) ou celle de l'étudiant des scénarios (/demo). */
  protected readonly chapitres = computed(() => this.suivi.progres().chapitres);
  protected readonly autres = computed(() => this.activites().classement.filter((x) => x.id !== this.travail()?.activite.id));

  constructor() {
    this.contenus.chargerAnnales();
    // Le chronomètre part quand les annales s'affichent ; la question revient dans le sujet affiché.
    effect(() => {
      if (!this.enAnnales() || !this.questions().length) return;
      const heure = this.contexteCourant().heure;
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

  protected allerA(numero: number): void {
    this.session.aller(numero, this.numeros());
  }

  protected suivante(): void {
    this.session.suivante(this.numeros());
  }

  protected precedente(): void {
    this.session.precedente(this.numeros());
  }

  /** « Terminer l'épreuve » (dernière question) : brouillon enregistré, résultat ajouté aux progrès. */
  protected rendre(): void {
    this.enregistrer();
    const t = this.travail();
    const maintenant = this.horlogeApp.maintenant();
    const ecoulees = this.session.ecoulees(maintenant);
    const questions = this.questions();
    const repondues = questions.filter((q) => this.session.reponse(q.numero).trim()).length;
    this.messageRendu.set(
      `Épreuve rendue : ${repondues}/${questions.length} questions traitées · ${Math.max(1, Math.round(ecoulees / 60))} min. Voir Progrès.`,
    );
    void this.suivi
      .terminerAnnales(
        t?.activite.titre ?? 'Annales',
        t?.courte ?? false,
        questions.length,
        repondues,
        ecoulees,
        new Date(maintenant.getTime() - ecoulees * 1000),
        this.rendue,
      )
      .then((ids) => (this.rendue = ids));
  }

  protected saisir(texte: string): void {
    const q = this.question();
    if (!q) return;
    this.session.ecrire(q.numero, texte);
    if (this.brouillonEnAttente) clearTimeout(this.brouillonEnAttente);
    this.brouillonEnAttente = setTimeout(() => this.enregistrer(), DELAI_BROUILLON_MS);
  }

  protected enregistrer(): void {
    if (this.brouillonEnAttente) clearTimeout(this.brouillonEnAttente);
    this.brouillonEnAttente = null;
    this.session.enregistrer(this.session.horloge(this.horlogeApp.maintenant()));
  }

  protected ouvrir(id: string, type: string): void {
    if (type === 'annales') this.ouverte.set(id);
    else this.commencer.emit(id);
  }

  protected basculerConcentration(): void {
    this.concentration.update((c) => !c);
  }

  /** Raccourcis : Alt+→ / Alt+← et Ctrl+S dans les annales, F partout hors zone de saisie. */
  protected clavier(e: KeyboardEvent): void {
    const annales = this.enAnnales() && !!this.question();
    if (annales && e.altKey && !e.ctrlKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      e.preventDefault();
      if (e.key === 'ArrowRight') this.suivante();
      else this.precedente();
    } else if (annales && (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      this.enregistrer();
    } else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'f' && !saisieEnCours(e.target)) {
      e.preventDefault();
      this.basculerConcentration();
    }
  }
}

function saisieEnCours(cible: EventTarget | null): boolean {
  if (!(cible instanceof HTMLElement)) return false;
  return cible.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(cible.tagName);
}
