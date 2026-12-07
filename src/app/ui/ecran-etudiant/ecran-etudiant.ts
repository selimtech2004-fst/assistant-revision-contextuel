/**
 * Écran de l'étudiant : choisit l'écran à afficher selon la configuration produite par la chaîne
 * (question, fin de session, Pourquoi ?, activités, transport, standard ou soir) et transmet ses gestes.
 * Toutes les activités sont jouables : flashcards, QCM, résumé, écoute du résumé, annales (une question par
 * écran sur téléphone ; sur PC, les annales sont dans l'écran bureau).
 *
 * Navigation : Activités (tout le catalogue, « Mes flashcards »), Progrès (vraies données du dépôt), Contexte,
 * Profil (/app). Les résultats viennent du dépôt : IndexedDB dans /app, mémoire isolée dans /demo.
 *
 * Il ne dépend que d'AdaptationService et du suivi : la console (/demo) l'affiche dans le téléphone, /app l'affiche
 * seul (`autonome` : écran « Mon profil » et bouton « Réessayer » sur la vraie connexion).
 * Le changement de mode fond les couleurs (.transition-mode) et chaque nouvel écran apparaît en douceur ;
 * en mode économie, les durées passent à 0 (styles/modes.css).
 */

import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';

import { AdaptationService } from '../../engine/adaptation/adaptation.service';
import { Ambiance, Correction, ModeVisuel, TypeActivite, TypeProposition, Video } from '../../modele';
import { SessionAnnales } from '../annales/session-annales';
import { EcranActivites } from '../ecran-activites/ecran-activites';
import { EcranAnnales } from '../ecran-annales/ecran-annales';
import { EcranBureau } from '../ecran-bureau/ecran-bureau';
import { EcranFinSession } from '../ecran-fin-session/ecran-fin-session';
import { EcranFlashcard } from '../ecran-flashcard/ecran-flashcard';
import { EcranMesCartes } from '../ecran-mes-cartes/ecran-mes-cartes';
import { EcranTelechargements } from '../ecran-telechargements/ecran-telechargements';
import { EcranVideo } from '../ecran-video/ecran-video';
import { Icone } from '../icone/icone';
import { EcranProfil } from '../ecran-profil/ecran-profil';
import { EcranProgres } from '../ecran-progres/ecran-progres';
import { EcranPourquoi } from '../ecran-pourquoi/ecran-pourquoi';
import { EcranQcm } from '../ecran-qcm/ecran-qcm';
import { EcranQuestion } from '../ecran-question/ecran-question';
import { EcranResume } from '../ecran-resume/ecran-resume';
import { EcranStandard } from '../ecran-standard/ecran-standard';
import { EcranTemps } from '../ecran-temps/ecran-temps';
import { EcranTransport } from '../ecran-transport/ecran-transport';
import { SeanceFlashcards } from '../flashcards/seance-flashcards';
import {
  Annulation,
  EtatReessai,
  MatieresEcran,
  affichageBureau,
  debutDuMode,
  interdictionAudio,
  libelleAnnuler,
  retourTemps,
  texteVerrou,
} from '../presentation';
import { SuiviRevision } from '../suivi/suivi-revision';
import { adaptationsDuTrajet } from '../trajet';

/** Écran ouvert par l'étudiant ; l'accueil suit le mode (standard, transport, soir). */
type Vue =
  | 'accueil'
  | 'flashcards'
  | 'pourquoi'
  | 'contexte'
  | 'temps'
  | 'activite'
  | 'profil'
  | 'activites'
  | 'progres'
  | 'mes-cartes'
  | 'telechargements'
  | 'video';

/**
 * Activité ouverte (hors flashcards), figée à l'ouverture : un QCM rapide ouvert dans le bus reste à 5 questions
 * même si le mode transport s'arrête pendant la séance.
 */
interface ActiviteOuverte {
  id: string;
  type: Exclude<TypeActivite, 'flashcards'>;
  titre: string;
  chapitre: number | null;
  /** Version courte (QCM rapide, annales partie 1) ; sa durée en minutes. */
  courte: boolean;
  dureeMin: number;
}

/** Écrans d'une colonne (lecture, activités) : centrés sur ordinateur, sans « deux colonnes » dans la pastille. */
const VUES_ETROITES: readonly Vue[] = [
  'flashcards',
  'pourquoi',
  'activite',
  'profil',
  'activites',
  'progres',
  'mes-cartes',
  'telechargements',
  'video',
  'temps',
];

/** Écrans d'information : ils décrivent le contexte d'avant et se referment quand le mode change. */
const VUES_INFORMATION: readonly Vue[] = ['pourquoi', 'contexte', 'temps', 'profil', 'activites', 'progres'];
/** Fenêtres posées au-dessus de l'écran en cours ; « question » : « Où êtes-vous ? » demandé par le système. */
type Fenetre = 'question' | 'contexte' | 'temps' | 'pourquoi';
const VUES_FENETRE: readonly Vue[] = ['contexte', 'temps', 'pourquoi'];

@Component({
  selector: 'app-ecran-etudiant',
  imports: [
    Icone,
    EcranStandard,
    EcranBureau,
    EcranTransport,
    EcranFlashcard,
    EcranPourquoi,
    EcranQuestion,
    EcranFinSession,
    EcranProfil,
    EcranQcm,
    EcranResume,
    EcranAnnales,
    EcranActivites,
    EcranProgres,
    EcranMesCartes,
    EcranTelechargements,
    EcranVideo,
    EcranTemps,
  ],
  templateUrl: './ecran-etudiant.html',
  styleUrl: './ecran-etudiant.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranEtudiant {
  private readonly assistant = inject(AdaptationService);
  private readonly seance = inject(SeanceFlashcards);
  private readonly annales = inject(SessionAnnales);
  private readonly suivi = inject(SuiviRevision);

  /** /app : écran seul, branché sur le vrai navigateur (« Mon profil », « Réessayer »). */
  readonly autonome = input(false);
  /** État du bouton « Réessayer » de l'écran hors ligne ; null : pas de bouton (réseau simulé). */
  readonly reessai = input<EtatReessai | null>(null);
  readonly reessayer = output<void>();
  readonly profilEnregistre = output<void>();
  /** Matières de l'étudiant (/app) : nommées sur l'accueil, choisies dans Activités ; null dans /demo. */
  readonly matieres = input<MatieresEcran | null>(null);
  /** Une matière choisie dans Activités ; null : retour à l'examen le plus proche. */
  readonly choisirMatiere = output<string | null>();

  private readonly hote = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  protected readonly etape = this.assistant.etape;
  protected readonly configuration = this.assistant.configuration;
  protected readonly catalogue = this.assistant.catalogue;
  /**
   * Retour à l'accueil quand le scénario repart du début, et quand le mode change pendant qu'un écran
   * d'information est ouvert : un clic sur 08:42 avec « Pourquoi ? » ouvert montre bien l'écran transport.
   * Une activité en cours (flashcards) continue, aux couleurs du nouveau mode.
   */
  protected readonly vue = linkedSignal<{ session: number; mode: ModeVisuel | null }, Vue>({
    source: () => ({ session: this.assistant.session(), mode: this.configuration()?.mode ?? null }),
    computation: (s, avant) => {
      if (!avant || s.session !== avant.source.session) return 'accueil';
      const modeChange = s.mode !== null && avant.source.mode !== null && s.mode !== avant.source.mode;
      return modeChange && VUES_INFORMATION.includes(avant.value) ? 'accueil' : avant.value;
    },
  });
  /** Frise de la fin de session : les adaptations vécues depuis le début (calculée seulement si l'écran s'affiche). */
  protected readonly trajet = computed(() => adaptationsDuTrajet(this.assistant.deroulement()));
  /** Début du mode soir en cours (pause conseillée toutes les 25 min). */
  protected readonly debutSoir = computed(() => debutDuMode(this.assistant.deroulement(), 'soir'));
  /** Activité ouverte hors flashcards : QCM, résumé, écoute, annales sur téléphone. */
  protected readonly activiteOuverte = signal<ActiviteOuverte | null>(null);
  /** Vidéo ouverte depuis Activités. */
  protected readonly videoOuverte = signal<Video | null>(null);
  /** Son interdit maintenant (bruit fort ou inconnu, contexte incertain, économie) : l'écoute s'arrête. */
  protected readonly interdictionAudio = computed(() => {
    const e = this.etape();
    return e ? interdictionAudio(e) : null;
  });

  /** Retour de « Combien de temps avez-vous ? », affiché sur l'accueil jusqu'au prochain geste. */
  protected readonly retour = signal<string | null>(null);

  protected readonly proposition = computed(() => this.configuration()?.proposition ?? null);
  /** « Où êtes-vous ? » (fenêtre au-dessus de l'écran en cours) et la fin de session (qui remplace l'écran). */
  protected readonly propositionEcran = computed(() => {
    const p = this.proposition();
    return p?.affichage === 'ecran' ? p : null;
  });
  protected readonly finDeSession = computed(() => {
    const p = this.propositionEcran();
    return p?.type === 'reprise' ? p : null;
  });
  /** Fenêtre ouverte : l'écran en cours reste affiché derrière, voilé et inerte. */
  protected readonly fenetre = computed<Fenetre | null>(() => {
    const p = this.propositionEcran();
    if (p) return p.type === 'reprise' ? null : 'question';
    const v = this.vue();
    return VUES_FENETRE.includes(v) ? (v as Fenetre) : null;
  });
  /** Écran affiché derrière une fenêtre : celui d'où elle a été ouverte (l'accueil pour Pourquoi, Combien de temps…). */
  protected readonly vueFond = computed<Vue>(() => (VUES_FENETRE.includes(this.vue()) ? 'accueil' : this.vue()));
  /** Économie et « Lieu bruyant ? » s'affichent en bandeau, sous l'écran en cours. */
  protected readonly propositionBandeau = computed(() => {
    const p = this.proposition();
    return p?.affichage === 'bandeau' ? p : null;
  });
  /** Ordinateur en mode standard : écran PC à deux colonnes (maquette BureauBibliotheque). */
  protected readonly bureau = computed(() => affichageBureau(this.configuration()));
  /** Puce « Contexte fixé par vous » : lieu et ambiance fixés par l'étudiant, jusqu'à quand. */
  protected readonly verrou = computed(() => {
    const ctx = this.etape()?.contexte;
    return ctx && !this.finDeSession() ? texteVerrou(ctx) : null;
  });
  /** Écrans d'information (profil, progrès, activités…) : feuilles claires, ou aux couleurs du soir. */
  protected readonly modeFeuille = computed(() => (this.configuration()?.mode === 'soir' ? 'soir' : 'standard'));

  protected readonly annulations = computed<Annulation[]>(() =>
    (this.configuration()?.annulables ?? []).map((regle) => {
      const action = this.assistant.regle(regle)?.action ?? null;
      return { regle, action, texte: (action && libelleAnnuler(action, this.catalogue())) ?? `Annuler ${regle}` };
    }),
  );
  protected readonly actionPourquoi = computed(() => {
    const regle = this.configuration()?.pourquoi.regle;
    return regle ? (this.assistant.regle(regle)?.action ?? null) : null;
  });
  /** Bandeau économie (maquette EcranEconomie) : niveau de la batterie et ce que le mode change. */
  protected readonly batterie = computed(() => {
    const b = this.etape()?.contexte.valeurs.batterie;
    return typeof b === 'number' ? b : null;
  });
  protected readonly niveauBatterie = computed(() => Math.max(2, Math.round((30 * (this.batterie() ?? 0)) / 100)));
  protected readonly ecoChange = ['Animations coupées', 'Vidéo et audio masqués', 'Synchro en pause'];
  protected readonly ecoReste = ['Vos flashcards', 'Votre progression', 'Le minuteur'];
  protected readonly ambiances: { valeur: Ambiance; texte: string }[] = [
    { valeur: 'calme', texte: 'Calme' },
    { valeur: 'bruyant', texte: 'Bruyant' },
  ];

  constructor() {
    // Cartes, résultats et séances (progrès de l'accueil, écran Progrès).
    void this.suivi.charger().catch(() => undefined);
    // Scénario rejoué depuis le début : activité fermée, séance de cartes et chronomètre des annales remis à zéro.
    effect(() => {
      this.assistant.session();
      untracked(() => {
        this.activiteOuverte.set(null);
        this.retour.set(null);
        this.seance.recommencer();
        this.annales.reinitialiserChrono();
      });
    });
    // Fenêtre ouverte : le focus va dans la feuille (l'écran derrière est inerte).
    effect(() => {
      if (!this.fenetre()) return;
      afterNextRender(
        () => {
          const feuille = this.hote.nativeElement.querySelector<HTMLElement>('.fenetre [role="dialog"]');
          if (feuille && !feuille.contains(document.activeElement)) {
            feuille.tabIndex = -1;
            feuille.focus({ preventScroll: true });
          }
        },
        { injector: this.injector },
      );
    });
    // « Où êtes-vous ? » ouvert par l'étudiant : la pastille du panneau dit « Affichage sûr », comme l'écran.
    effect(() => {
      const correction = this.vue() === 'contexte' && !this.propositionEcran();
      const etroit = !this.propositionEcran() && VUES_ETROITES.includes(this.vue());
      untracked(() => this.assistant.signalerEcran({ correction, etroit }));
    });
  }

  /** Un clic sur le voile (hors de la feuille) ferme la fenêtre ; « Où êtes-vous ? » attend une réponse. */
  protected clicFenetre(evenement: MouseEvent, fenetre: Fenetre): void {
    const cible = evenement.target as HTMLElement | null;
    if (!cible?.closest('[role="dialog"]')) this.fermerFenetre(fenetre);
  }

  protected fermerFenetre(fenetre: Fenetre): void {
    if (fenetre !== 'question') this.accueil();
  }

  protected ouvrirVideo(video: Video): void {
    this.videoOuverte.set(video);
    this.ouvrir('video');
  }

  protected ouvrir(vue: Vue): void {
    this.retour.set(null);
    this.vue.set(vue);
  }

  protected accueil(): void {
    this.vue.set('accueil');
    this.activiteOuverte.set(null);
  }

  /** `courte` : version courte demandée (« Prévu hier soir : QCM rapide »), quel que soit le classement. */
  protected commencer(id: string, courte = false): void {
    const activite = this.catalogue()?.activites.find((a) => a.id === id);
    if (!activite) return;
    if (activite.type === 'flashcards') {
      void this.seance.preparer();
      if (this.seance.terminee()) this.seance.recommencer();
      this.vue.set('flashcards');
      return;
    }
    const score = this.etape()?.decision.classement.find((s) => s.activiteId === id);
    this.activiteOuverte.set({
      id,
      type: activite.type,
      titre: courte && activite.versionCourte ? activite.versionCourte.titre : (score?.titre ?? activite.titre),
      chapitre: activite.chapitre,
      courte: courte || score?.version === 'courte',
      dureeMin: courte && activite.versionCourte ? activite.versionCourte.dureeMin : (score?.dureeMin ?? activite.dureeMin),
    });
    this.vue.set('activite');
  }

  /** « Revoir ces cartes » (Progrès) ou « Réviser maintenant » (Mes flashcards) : nouvelle séance. */
  protected reviserCartes(): void {
    void this.seance.preparer().then(() => this.seance.recommencer());
    this.seance.recommencer();
    this.vue.set('flashcards');
  }

  protected annuler(regle: string): void {
    this.assistant.annuler(regle);
  }

  protected annulerDepuisPourquoi(regle: string): void {
    this.assistant.annuler(regle);
    this.accueil();
  }

  /** Réponse à « Combien de temps avez-vous ? » : retour à l'accueil, avec ce qui a changé (ou pas). */
  protected declarerTemps(minutes: number): void {
    const avant = this.etape();
    this.assistant.declarerTemps(minutes);
    const apres = this.etape();
    this.accueil();
    if (apres) this.retour.set(retourTemps(avant, apres, minutes));
  }

  protected repondre(type: TypeProposition, accepte: boolean): void {
    this.assistant.repondre(type, accepte);
  }

  protected corriger(correction: Correction, retour: boolean): void {
    this.assistant.corriger(correction);
    if (retour) this.accueil();
  }

  protected deverrouiller(): void {
    this.assistant.deverrouiller();
  }

  protected declarerAmbiance(ambiance: Ambiance): void {
    this.assistant.corriger({ ambiance });
  }

  protected profilEnregistreFerme(): void {
    this.accueil();
    this.profilEnregistre.emit();
  }
}
