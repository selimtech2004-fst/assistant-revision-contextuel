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
  DestroyRef,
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
import { EcranReprise } from '../rappels/ecran-reprise';
import { FenetreRappel } from '../rappels/fenetre-rappel';
import { Rappel, Reprise, dateDe, positionFlashcards, texteQuand } from '../rappels/rappels';
import { Rappels } from '../rappels/rappels.service';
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
  | 'video'
  | 'rappel'
  | 'reprise';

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
  'rappel',
  'reprise',
];

/** Écrans d'information : ils décrivent le contexte d'avant et se referment quand le mode change. */
const VUES_INFORMATION: readonly Vue[] = ['pourquoi', 'contexte', 'temps', 'profil', 'activites', 'progres'];
/** Fenêtres posées au-dessus de l'écran en cours ; « question » : « Où êtes-vous ? » demandé par le système. */
type Fenetre = 'question' | 'contexte' | 'temps' | 'pourquoi' | 'rappel';
const VUES_FENETRE: readonly Vue[] = ['contexte', 'temps', 'pourquoi', 'rappel'];

/** Texte du choix d'un rappel, dans l'annonce qui suit sa programmation. */
const MOTIFS_RAPPEL: Record<Rappel['choix'], string> = {
  'apres-cours': 'après le cours',
  'avant-cours': 'avant votre prochain cours',
  heure: 'à l’heure choisie',
  'demain-matin': 'demain matin',
};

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
    FenetreRappel,
    EcranReprise,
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
  protected readonly rappels = inject(Rappels);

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
  /** « Rappel programmé : aujourd'hui à 10:30 (après le cours). » après « Me le rappeler » ; Annuler possible. */
  protected readonly annonceRappel = signal<{ id: string; texte: string } | null>(null);
  private minuterieAnnonce: ReturnType<typeof setTimeout> | null = null;
  /**
   * Ce que « Me le rappeler » fera reprendre : la séance de cartes commencée (à sa carte), sinon l'activité
   * ouverte, sinon la recommandée, sinon l'accueil.
   */
  protected readonly repriseRappel = computed<Reprise>(() => {
    const s = this.seance;
    if (s.su() + s.aRevoir() > 0 && !s.terminee()) {
      return { vue: 'flashcards', activite: null, titre: 'Flashcards', position: positionFlashcards(s.index(), s.total(), s.aRevoir()), seance: s.instantane() };
    }
    const ouverte = this.activiteOuverte();
    if (ouverte) return { vue: 'activite', activite: ouverte.id, titre: ouverte.titre, position: 'à reprendre au début' };
    const id = this.configuration()?.activiteRecommandee ?? null;
    const recommandee = id ? this.catalogue()?.activites.find((a) => a.id === id) : undefined;
    if (recommandee) return { vue: 'activite', activite: recommandee.id, titre: recommandee.titre, position: 'recommandée à ce moment-là' };
    // Rien ne tenait dans le temps restant : la première du classement, mise de côté faute de temps.
    const tete = this.etape()?.decision.classement[0];
    if (tete) {
      const position = `${tete.dureeMin} min, ne tenait pas dans le temps restant`;
      return { vue: 'activite', activite: tete.activiteId, titre: tete.titre, position };
    }
    return { vue: 'accueil', activite: null, titre: 'Révision', position: 'reprendre à l’accueil' };
  });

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
    const v = this.vue();
    // Sur la fin de session, seule « Me le rappeler » s'ouvre au-dessus.
    if (p) return p.type === 'reprise' ? (v === 'rappel' ? 'rappel' : null) : 'question';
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
    // Rappels : relus de la base ; un clic sur la notification (ou sur le bandeau) ouvre « Reprendre ».
    void this.rappels.charger();
    inject(DestroyRef).onDestroy(() => this.minuterieAnnonce && clearTimeout(this.minuterieAnnonce));
    effect(() => {
      if (this.rappels.aReprendre()) untracked(() => this.ouvrir('reprise'));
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
    if (vue !== 'accueil') this.annoncer(null);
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
    this.annoncer(null);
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

  /** « Me le rappeler plus tard » (fin de session) : la fenêtre des choix s'ouvre au-dessus. */
  protected demanderRappel(): void {
    this.rappels.preparerSon();
    this.vue.set('rappel');
  }

  /** Rappel programmé : la fin de session est acceptée (R6), retour à l'accueil avec l'annonce. */
  protected rappelProgramme(rappel: Rappel): void {
    if (this.finDeSession()) this.assistant.repondre('reprise', true);
    this.accueil();
    this.annoncer(rappel);
  }

  /**
   * « Rien ne tient dans le temps restant » : « Me le rappeler après le cours » programme tout de suite ; sans cours
   * connu, ou avant la première demande de notification (explication d'abord), la fenêtre s'ouvre.
   */
  protected async rappelerApresCours(): Promise<void> {
    this.rappels.preparerSon();
    const cours = this.etape()?.contexte.valeurs.prochainCours;
    if (typeof cours !== 'string' || this.rappels.permissionActuelle() === 'a-demander') {
      this.vue.set('rappel');
      return;
    }
    const rappel = await this.rappels.programmer('apres-cours', this.repriseRappel());
    if (rappel) this.annoncer(rappel);
  }

  /** Micro-activité d'une minute : une seule flashcard. */
  protected microActivite(): void {
    this.annoncer(null);
    void this.seance.micro();
    this.vue.set('flashcards');
  }

  protected async annulerRappel(id: string): Promise<void> {
    this.annoncer(null);
    await this.rappels.annuler(id);
  }

  /** « Reprendre » : la séance de cartes à la même carte, l'activité, ou l'accueil ; le rappel est retiré. */
  protected reprendre(rappel: Rappel): void {
    void this.rappels.terminer(rappel.id);
    const r = rappel.reprise;
    if (r.vue === 'flashcards' && r.seance) {
      void this.seance.reprendre(r.seance);
      this.vue.set('flashcards');
    } else if (r.vue === 'activite' && r.activite) {
      this.vue.set('accueil');
      this.commencer(r.activite);
    } else {
      this.accueil();
    }
  }

  protected repriseVersProgres(rappel: Rappel): void {
    void this.rappels.terminer(rappel.id);
    this.ouvrir('progres');
  }

  protected laisserRappel(rappel: Rappel): void {
    void this.rappels.terminer(rappel.id);
    this.accueil();
  }

  /** Annonce de la programmation (8 s), ou rien. */
  private annoncer(rappel: Rappel | null): void {
    if (this.minuterieAnnonce) clearTimeout(this.minuterieAnnonce);
    this.minuterieAnnonce = null;
    if (!rappel) {
      this.annonceRappel.set(null);
      return;
    }
    const quand = texteQuand(dateDe(rappel.le), dateDe(rappel.cree));
    const motif = rappel.reporte ? 'plage de repos : pas de rappel la nuit' : MOTIFS_RAPPEL[rappel.choix];
    this.annonceRappel.set({ id: rappel.id, texte: `Rappel programmé ${quand} (${motif}).` });
    this.minuterieAnnonce = setTimeout(() => this.annonceRappel.set(null), 8000);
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
