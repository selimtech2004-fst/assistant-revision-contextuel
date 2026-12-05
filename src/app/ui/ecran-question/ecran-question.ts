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
  protected readonly ambianceChoisie = signal<Ambiance | null>(null);
  protected readonly ambiances = AMBIANCES.map((a) => ({ valeur: a, texte: AMBIANCES_TEXTE[a] }));

  protected readonly puces = computed(() => pucesContexte(this.etape().contexte));
  protected readonly titre = computed(() => this.proposition()?.titre ?? 'Où êtes-vous ?');
  protected readonly message = computed(
    () => this.proposition()?.message ?? 'Corrigez ce que les capteurs ont détecté : vos réponses font foi pendant 10 minutes.',
  );
  protected readonly accepter = computed(() => this.proposition()?.accepter ?? 'Confirmer');
  protected readonly refus = computed(() => this.proposition()?.refuser ?? 'Retour');
  protected readonly questions = computed<Question[]>(() => this.proposition()?.questions ?? ['lieu', 'ambiance']);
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
    return [...new Set([...suggestions.keys(), ...LIEUX])].map((l) => ({
      valeur: l,
      texte: majuscule(LIBELLES_LIEUX[l]),
      suggestion: suggestions.get(l) ?? null,
    }));
  });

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
  }
}
