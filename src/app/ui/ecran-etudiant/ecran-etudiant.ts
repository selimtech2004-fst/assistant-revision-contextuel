/**
 * Écran de l'étudiant, version provisoire (étape 12) : il applique déjà toute la configuration d'écran
 * (mode, économie, hors ligne, affichage sûr, propositions, Pourquoi ?, Annuler), avec une mise en page simple.
 * Les écrans définitifs (flashcards, fin de session, PC deux colonnes…) viendront à l'étape suivante.
 *
 * Il ne dépend que d'AdaptationService : la console (/demo) l'affiche dans le téléphone, la future route /app l'affichera seul.
 */

import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { AdaptationService } from '../../engine/adaptation/adaptation.service';
import {
  AMBIANCES,
  Action,
  Ambiance,
  LIBELLES_LIEUX,
  LIBELLES_RESEAUX,
  LIEUX,
  Lieu,
  Reseau,
  ScoreActivite,
  TypeActivite,
  TypeProposition,
  nombre,
} from '../../modele';

const TYPES: Record<TypeActivite, string> = {
  annales: 'Annales',
  qcm: 'QCM',
  flashcards: 'Flashcards',
  audio: 'Audio',
  resume: 'Résumé',
};

const AMBIANCES_TEXTE: Record<Ambiance, string> = { calme: 'Calme', bruyant: 'Bruyant' };

/** Libellé du bouton Annuler de chaque adaptation forte. */
const ANNULER: Partial<Record<Action, string>> = {
  'mode-transport': 'Annuler le mode transport',
  'mode-soir': 'Annuler le mode soir',
  'seance-courte': 'Annuler la séance courte',
  'annales-en-tete': 'Ne plus mettre les annales en tête',
  'affichage-complet': "Annuler l'affichage complet",
};

@Component({
  selector: 'app-ecran-etudiant',
  templateUrl: './ecran-etudiant.html',
  styleUrl: './ecran-etudiant.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranEtudiant {
  private readonly assistant = inject(AdaptationService);

  protected readonly etape = this.assistant.etape;
  protected readonly configuration = this.assistant.configuration;
  protected readonly pourquoiOuvert = signal(false);
  protected readonly lieuChoisi = signal<Lieu | null>(null);
  protected readonly ambianceChoisie = signal<Ambiance | null>(null);
  protected readonly ambiances = AMBIANCES.map((a) => ({ valeur: a, texte: AMBIANCES_TEXTE[a] }));

  protected readonly heure = computed(() => this.etape()?.contexte.heure.slice(0, 5) ?? '');
  protected readonly reseau = computed(() => {
    const r = this.etape()?.contexte.valeurs.reseau as Reseau | null | undefined;
    return r ? (r === 'aucun' ? 'Hors ligne' : LIBELLES_RESEAUX[r]) : '';
  });
  protected readonly batterie = computed(() => {
    const b = this.etape()?.contexte.valeurs.batterie;
    return typeof b === 'number' ? `${nombre(b)} %` : '';
  });

  private readonly classement = computed(() => this.etape()?.decision.classement ?? []);
  protected readonly recommandee = computed(() => this.activite(this.configuration()?.activiteRecommandee ?? null));
  protected readonly alternative = computed(() => this.activite(this.configuration()?.alternative ?? null));
  protected readonly autres = computed(() => {
    const c = this.configuration();
    return this.classement().filter((s) => s.activiteId !== c?.activiteRecommandee && s.activiteId !== c?.alternative);
  });

  protected readonly proposition = computed(() => this.configuration()?.proposition ?? null);
  /** Lieux proposés dans « Où êtes-vous ? » : d'abord ceux que lisent les capteurs en désaccord. */
  protected readonly lieux = computed(() => {
    const lus = (this.etape()?.contexte.conflits ?? [])
      .flatMap((c) => c.lectures)
      .filter((l) => l.variable === 'lieu' && typeof l.valeur === 'string')
      .map((l) => l.valeur as Lieu);
    return [...new Set([...lus, ...LIEUX])].map((l) => ({ valeur: l, texte: majuscule(LIBELLES_LIEUX[l]) }));
  });
  protected readonly confirmationPrete = computed(() => {
    const p = this.proposition();
    if (!p) return false;
    return (!p.questions.includes('lieu') || this.lieuChoisi() !== null) &&
      (!p.questions.includes('ambiance') || this.ambianceChoisie() !== null);
  });

  protected readonly annulables = computed(() => {
    const e = this.etape();
    if (!e) return [];
    return e.configuration.annulables.map((id) => {
      const action = this.assistant.regle(id)?.action;
      return { id, texte: (action && ANNULER[action]) ?? `Annuler ${id}` };
    });
  });

  protected readonly surtitre = computed(() => {
    const c = this.configuration();
    if (!c) return '';
    if (c.affichageSur) return 'Affichage sûr';
    if (c.mode === 'transport') return 'Mode transport';
    if (c.mode === 'soir') return 'Ce soir';
    return 'À réviser maintenant';
  });

  protected type(s: ScoreActivite): string {
    return TYPES[s.type];
  }

  protected basculerPourquoi(): void {
    this.pourquoiOuvert.update((x) => !x);
  }

  protected annuler(regle: string): void {
    this.assistant.annuler(regle);
  }

  protected peuDeTemps(): void {
    this.assistant.signaler('appui-peu-de-temps');
  }

  protected repondre(type: TypeProposition, accepte: boolean): void {
    this.assistant.repondre(type, accepte);
    this.reinitialiserChoix();
  }

  protected confirmer(): void {
    const lieu = this.lieuChoisi();
    const ambiance = this.ambianceChoisie();
    this.assistant.corriger({ ...(lieu ? { lieu } : {}), ...(ambiance ? { ambiance } : {}) });
    this.reinitialiserChoix();
  }

  protected declarerAmbiance(ambiance: Ambiance): void {
    this.assistant.corriger({ ambiance });
  }

  private reinitialiserChoix(): void {
    this.lieuChoisi.set(null);
    this.ambianceChoisie.set(null);
  }

  private activite(id: string | null): ScoreActivite | null {
    return id ? (this.classement().find((s) => s.activiteId === id) ?? null) : null;
  }
}

function majuscule(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}
