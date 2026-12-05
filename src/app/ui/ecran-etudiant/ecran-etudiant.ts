/**
 * Écran de l'étudiant : choisit l'écran à afficher selon la configuration produite par la chaîne
 * (question, fin de session, Pourquoi ?, flashcards, transport, standard ou soir) et transmet ses gestes.
 *
 * Il ne dépend que d'AdaptationService : la console (/demo) l'affiche dans le téléphone, /app l'affiche seul
 * (`autonome` : écran « Mon profil » et bouton « Réessayer » sur la vraie connexion).
 * Le changement de mode fond les couleurs (.transition-mode) et chaque nouvel écran apparaît en douceur ;
 * en mode économie, les durées passent à 0 (styles/modes.css).
 */

import {
  ChangeDetectionStrategy,
  Component,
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
import { Ambiance, Correction, ModeVisuel, TypeProposition } from '../../modele';
import { SessionAnnales } from '../annales/session-annales';
import { EcranBureau } from '../ecran-bureau/ecran-bureau';
import { EcranFinSession } from '../ecran-fin-session/ecran-fin-session';
import { EcranFlashcard } from '../ecran-flashcard/ecran-flashcard';
import { EcranProfil } from '../ecran-profil/ecran-profil';
import { EcranPourquoi } from '../ecran-pourquoi/ecran-pourquoi';
import { EcranQuestion } from '../ecran-question/ecran-question';
import { EcranStandard } from '../ecran-standard/ecran-standard';
import { EcranTransport } from '../ecran-transport/ecran-transport';
import { SeanceFlashcards } from '../flashcards/seance-flashcards';
import { Icone } from '../icone/icone';
import { Annulation, EtatReessai, LIBELLES_ANNULER, activitesEcran, affichageBureau } from '../presentation';
import { adaptationsDuTrajet } from '../trajet';

/** Écran ouvert par l'étudiant ; l'accueil suit le mode (standard, transport, soir). */
type Vue = 'accueil' | 'flashcards' | 'pourquoi' | 'contexte' | 'activite' | 'profil';

/** Écrans d'information : ils décrivent le contexte d'avant et se referment quand le mode change. */
const VUES_INFORMATION: readonly Vue[] = ['pourquoi', 'contexte', 'profil'];

@Component({
  selector: 'app-ecran-etudiant',
  imports: [
    EcranStandard,
    EcranBureau,
    EcranTransport,
    EcranFlashcard,
    EcranPourquoi,
    EcranQuestion,
    EcranFinSession,
    EcranProfil,
    Icone,
  ],
  templateUrl: './ecran-etudiant.html',
  styleUrl: './ecran-etudiant.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranEtudiant {
  private readonly assistant = inject(AdaptationService);
  private readonly seance = inject(SeanceFlashcards);
  private readonly annales = inject(SessionAnnales);

  /** /app : écran seul, branché sur le vrai navigateur (« Mon profil », « Réessayer »). */
  readonly autonome = input(false);
  /** État du bouton « Réessayer » de l'écran hors ligne ; null : pas de bouton (réseau simulé). */
  readonly reessai = input<EtatReessai | null>(null);
  readonly reessayer = output<void>();
  readonly profilEnregistre = output<void>();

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
  /** Activité ouverte hors flashcards (contenu non simulé). */
  protected readonly activiteOuverte = signal<string | null>(null);

  protected readonly proposition = computed(() => this.configuration()?.proposition ?? null);
  /** « Où êtes-vous ? » et la fin de session remplacent l'écran. */
  protected readonly propositionEcran = computed(() => {
    const p = this.proposition();
    return p?.affichage === 'ecran' ? p : null;
  });
  /** Économie et « Lieu bruyant ? » s'affichent en bandeau, sous l'écran en cours. */
  protected readonly propositionBandeau = computed(() => {
    const p = this.proposition();
    return p?.affichage === 'bandeau' ? p : null;
  });
  /** Ordinateur en mode standard : écran PC à deux colonnes (maquette BureauBibliotheque). */
  protected readonly bureau = computed(() => affichageBureau(this.configuration()));
  /** Feuilles claires (questions, bandeau) au-dessus du mode transport ; le soir garde ses couleurs. */
  protected readonly modeFeuille = computed(() => (this.configuration()?.mode === 'soir' ? 'soir' : 'standard'));

  protected readonly annulations = computed<Annulation[]>(() =>
    (this.configuration()?.annulables ?? []).map((regle) => {
      const action = this.assistant.regle(regle)?.action ?? null;
      return { regle, action, texte: (action && LIBELLES_ANNULER[action]) ?? `Annuler ${regle}` };
    }),
  );
  protected readonly actionPourquoi = computed(() => {
    const regle = this.configuration()?.pourquoi.regle;
    return regle ? (this.assistant.regle(regle)?.action ?? null) : null;
  });
  protected readonly activite = computed(() => {
    const id = this.activiteOuverte();
    const e = this.etape();
    if (!id || !e) return null;
    return activitesEcran(e, this.catalogue()).classement.find((a) => a.id === id) ?? null;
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
    // Scénario rejoué depuis le début : activité fermée, séance de cartes et chronomètre des annales remis à zéro.
    effect(() => {
      this.assistant.session();
      untracked(() => {
        this.activiteOuverte.set(null);
        this.seance.recommencer();
        this.annales.reinitialiserChrono();
      });
    });
  }

  protected ouvrir(vue: Vue): void {
    this.vue.set(vue);
  }

  protected accueil(): void {
    this.vue.set('accueil');
    this.activiteOuverte.set(null);
  }

  protected commencer(id: string): void {
    const type = this.catalogue()?.activites.find((a) => a.id === id)?.type;
    if (type === 'flashcards') {
      void this.seance.preparer();
      if (this.seance.terminee()) this.seance.recommencer();
      this.vue.set('flashcards');
    } else {
      this.activiteOuverte.set(id);
      this.vue.set('activite');
    }
  }

  protected annuler(regle: string): void {
    this.assistant.annuler(regle);
  }

  protected annulerDepuisPourquoi(regle: string): void {
    this.assistant.annuler(regle);
    this.accueil();
  }

  protected peuDeTemps(): void {
    this.assistant.signaler('appui-peu-de-temps');
  }

  protected repondre(type: TypeProposition, accepte: boolean): void {
    this.assistant.repondre(type, accepte);
  }

  protected corriger(correction: Correction, retour: boolean): void {
    this.assistant.corriger(correction);
    if (retour) this.accueil();
  }

  protected declarerAmbiance(ambiance: Ambiance): void {
    this.assistant.corriger({ ambiance });
  }

  protected profilEnregistreFerme(): void {
    this.accueil();
    this.profilEnregistre.emit();
  }
}
