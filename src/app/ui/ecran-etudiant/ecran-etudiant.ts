/**
 * Écran de l'étudiant : choisit l'écran à afficher selon la configuration produite par la chaîne
 * (question, fin de session, Pourquoi ?, flashcards, transport, standard ou soir) et transmet ses gestes.
 *
 * Il ne dépend que d'AdaptationService : la console (/demo) l'affiche dans le téléphone, la future route /app l'affichera seul.
 * Le changement de mode fond les couleurs (.transition-mode) et chaque nouvel écran apparaît en douceur ;
 * en mode économie, les durées passent à 0 (styles/modes.css).
 */

import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';

import { AdaptationService } from '../../engine/adaptation/adaptation.service';
import { Ambiance, Correction, TypeProposition } from '../../modele';
import { EcranFinSession } from '../ecran-fin-session/ecran-fin-session';
import { EcranFlashcard } from '../ecran-flashcard/ecran-flashcard';
import { EcranPourquoi } from '../ecran-pourquoi/ecran-pourquoi';
import { EcranQuestion } from '../ecran-question/ecran-question';
import { EcranStandard } from '../ecran-standard/ecran-standard';
import { EcranTransport } from '../ecran-transport/ecran-transport';
import { SeanceFlashcards } from '../flashcards/seance-flashcards';
import { Icone } from '../icone/icone';
import { Annulation, LIBELLES_ANNULER, activitesEcran } from '../presentation';

/** Écran ouvert par l'étudiant ; l'accueil suit le mode (standard, transport, soir). */
type Vue = 'accueil' | 'flashcards' | 'pourquoi' | 'contexte' | 'activite';

@Component({
  selector: 'app-ecran-etudiant',
  imports: [EcranStandard, EcranTransport, EcranFlashcard, EcranPourquoi, EcranQuestion, EcranFinSession, Icone],
  templateUrl: './ecran-etudiant.html',
  styleUrl: './ecran-etudiant.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranEtudiant {
  private readonly assistant = inject(AdaptationService);
  private readonly seance = inject(SeanceFlashcards);

  protected readonly etape = this.assistant.etape;
  protected readonly configuration = this.assistant.configuration;
  protected readonly catalogue = this.assistant.catalogue;
  protected readonly vue = signal<Vue>('accueil');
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
  protected readonly ambiances: { valeur: Ambiance; texte: string }[] = [
    { valeur: 'calme', texte: 'Calme' },
    { valeur: 'bruyant', texte: 'Bruyant' },
  ];

  constructor() {
    // Scénario rejoué depuis le début : retour à l'accueil, séance de cartes remise à zéro.
    effect(() => {
      this.assistant.session();
      untracked(() => {
        this.vue.set('accueil');
        this.activiteOuverte.set(null);
        this.seance.recommencer();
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
}
