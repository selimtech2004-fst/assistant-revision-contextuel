/**
 * « Où êtes-vous ? » (maquette EcranIncertain) : feuille posée sur l'affichage sûr, lieu et ambiance.
 * Sert aussi à « Modifier le contexte détecté » (sans proposition : l'étudiant corrige de lui-même).
 */

import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

import {
  AMBIANCES,
  Ambiance,
  Correction,
  EtapeAssistant,
  LIBELLES_LIEUX,
  LIBELLES_SOURCES,
  LIEUX,
  Lieu,
  Proposition,
  Question,
} from '../../modele';
import { confiance, majuscule, pucesContexte } from '../presentation';

const AMBIANCES_TEXTE: Record<Ambiance, string> = { calme: 'Calme', bruyant: 'Bruyant' };
/** Lieux les plus probables d'un étudiant en déplacement, après ceux qu'ont lus les capteurs. */
const ORDRE_PROPOSITION: readonly Lieu[] = ['bus', 'campus', 'bibliotheque', 'maison', 'cafeteria', 'salle', 'rue'];
const LIEUX_VISIBLES = 4;
const SEUIL_LIEU = 0.6;

@Component({
  selector: 'app-ecran-question',
  templateUrl: './ecran-question.html',
  styleUrl: './ecran-question.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranQuestion {
  readonly etape = input.required<EtapeAssistant>();
  /** null : correction demandée par l'étudiant (bouton « Modifier le contexte détecté »). */
  readonly proposition = input<Proposition | null>(null);

  readonly confirmer = output<Correction>();
  readonly refuser = output<void>();

  protected readonly lieuChoisi = signal<Lieu | null>(null);
  /** « Où êtes-vous ? » montre 4 lieux (maquette EcranIncertain) ; « Autre lieu » affiche les autres. */
  protected readonly tousLesLieux = signal(false);
  protected readonly ambianceChoisie = signal<Ambiance | null>(null);
  protected readonly ambiances = AMBIANCES.map((a) => ({ valeur: a, texte: AMBIANCES_TEXTE[a] }));

  /** Le lieu en cause est affiché « Lieu ? » sous la feuille. */
  protected readonly puces = computed(() => {
    const ctx = this.etape().contexte;
    const puces = pucesContexte(ctx);
    const douteux = ctx.conflits.some((c) => c.variable === 'lieu') || ctx.details.lieu.confiance < SEUIL_LIEU;
    return douteux && this.proposition() ? [{ ...puces[0], texte: 'Lieu ?' }, ...puces.slice(1)] : puces;
  });
  protected readonly titre = computed(() => this.proposition()?.titre ?? 'Où êtes-vous ?');
  protected readonly message = computed(
    () => this.proposition()?.message ?? 'Corrigez ce que les capteurs ont détecté : vos réponses font foi pendant 10 minutes.',
  );
  protected readonly accepter = computed(() => this.proposition()?.accepter ?? 'Confirmer');
  protected readonly refus = computed(() => this.proposition()?.refuser ?? 'Retour');
  protected readonly questions = computed<Question[]>(() => this.proposition()?.questions ?? ['lieu', 'ambiance']);
  /** « Autour de vous » accompagne toujours « Où êtes-vous ? » ; la réponse n'est exigée que si le micro manque. */
  protected readonly ambianceVisible = computed(
    () => this.questions().includes('ambiance') || this.proposition()?.type === 'confirmation-lieu',
  );
  /** « CONTEXTE INCERTAIN · CONFIANCE 0,42 » */
  protected readonly etiquette = computed(() => {
    const ctx = this.etape().contexte;
    if (!this.proposition()) return 'CORRECTION DU CONTEXTE';
    return ctx.fiable ? 'CONFIRMATION DEMANDÉE' : `CONTEXTE INCERTAIN · CONFIANCE ${confiance(ctx.confianceGlobale)}`;
  });

  /** Les lieux lus par les capteurs en désaccord viennent d'abord, avec leur source. */
  protected readonly lieux = computed(() => {
    const suggestions = new Map<Lieu, string>();
    for (const c of this.etape().contexte.conflits) {
      for (const l of c.lectures) {
        if (l.variable === 'lieu' && typeof l.valeur === 'string' && !suggestions.has(l.valeur as Lieu)) {
          suggestions.set(l.valeur as Lieu, `suggéré par le ${LIBELLES_SOURCES[l.source]}`);
        }
      }
    }
    const tous = [...new Set([...suggestions.keys(), ...(this.proposition() ? ORDRE_PROPOSITION : LIEUX)])].map((l) => ({
      valeur: l,
      texte: majuscule(LIBELLES_LIEUX[l]),
      suggestion: suggestions.get(l) ?? null,
    }));
    if (!this.proposition() || this.tousLesLieux()) return tous;
    const visibles = tous.slice(0, LIEUX_VISIBLES);
    const choisi = tous.find((l) => l.valeur === this.lieuChoisi());
    return choisi && !visibles.includes(choisi) ? [...visibles, choisi] : visibles;
  });
  protected readonly lieuxMasques = computed(() => !!this.proposition() && !this.tousLesLieux() && this.lieux().length < LIEUX.length);

  protected readonly pret = computed(
    () =>
      (!this.questions().includes('lieu') || this.lieuChoisi() !== null) &&
      (!this.questions().includes('ambiance') || this.ambianceChoisie() !== null) &&
      (this.lieuChoisi() !== null || this.ambianceChoisie() !== null),
  );

  protected envoyer(): void {
    const lieu = this.lieuChoisi();
    const ambiance = this.ambianceChoisie();
    this.confirmer.emit({ ...(lieu ? { lieu } : {}), ...(ambiance ? { ambiance } : {}) });
    this.lieuChoisi.set(null);
    this.ambianceChoisie.set(null);
    this.tousLesLieux.set(false);
  }
}
