/**
 * Lecture à voix haute d'un résumé : phrase par phrase, avec lecture, pause, reprise et vitesse.
 * Fourni par l'écran de résumé (un lecteur par écran) : la voix se tait quand l'écran se ferme.
 */

import { Injectable, OnDestroy, computed, inject, signal } from '@angular/core';

import { Resume } from '../../modele';
import { SYNTHESE_VOCALE } from './synthese-vocale';

export type EtatLecture = 'arret' | 'lecture' | 'pause' | 'fin';

export interface PhraseLue {
  texte: string;
  /** Paragraphe du résumé (surligné pendant la lecture) ; null : le titre. */
  paragraphe: number | null;
}

export const VITESSES_LECTURE = [0.75, 1, 1.25, 1.5] as const;

/** Coupe un paragraphe en phrases (après « . », « ! », « ? », « … »). */
export function decouperPhrases(texte: string): string[] {
  return texte
    .split(/(?<=[.!?…])\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

/** Ce que la voix lit : « Chapitre 8, Le contexte et sa modélisation. », puis chaque phrase des paragraphes. */
export function phrasesDuResume(r: Resume): PhraseLue[] {
  const titre = r.titre.replace(/ · /g, ', ');
  return [
    { texte: `Chapitre ${r.chapitre}, ${titre}.`, paragraphe: null },
    ...r.paragraphes.flatMap((p, i) => decouperPhrases(p).map((texte) => ({ texte, paragraphe: i }))),
  ];
}

/** 1.25 → « 1,25× » */
export function texteVitesse(v: number): string {
  return `${String(v).replace('.', ',')}×`;
}

@Injectable()
export class LecteurVocal implements OnDestroy {
  private readonly synthese = inject(SYNTHESE_VOCALE);
  private readonly _phrases = signal<PhraseLue[]>([]);
  private readonly _index = signal(0);
  private readonly _etat = signal<EtatLecture>('arret');
  private readonly _vitesse = signal(1);
  private readonly _message = signal<string | null>(null);
  /** Change à chaque coupure : une fin de phrase en retard (phrase coupée) est ignorée. */
  private jeton = 0;

  readonly disponible = this.synthese.disponible();
  readonly vitesses = VITESSES_LECTURE;
  readonly etat = this._etat.asReadonly();
  readonly vitesse = this._vitesse.asReadonly();
  /** Dernier incident : lecture arrêtée par le bruit, voix en échec. */
  readonly message = this._message.asReadonly();
  readonly index = this._index.asReadonly();
  readonly total = computed(() => this._phrases().length);
  readonly enLecture = computed(() => this._etat() === 'lecture');
  /** Paragraphe en cours de lecture (ou en pause), pour le surligner. */
  readonly paragraphe = computed(() => {
    const e = this._etat();
    return e === 'lecture' || e === 'pause' ? (this._phrases()[this._index()]?.paragraphe ?? null) : null;
  });

  /** Nouveau texte (autre chapitre) : la voix se tait, la lecture repartira du début. */
  charger(phrases: PhraseLue[]): void {
    this.couper();
    this._phrases.set(phrases);
    this._index.set(0);
    this._etat.set('arret');
    this._message.set(null);
  }

  /** Lecture, ou reprise à la phrase interrompue ; après la fin, recommence au début. */
  lire(): void {
    if (!this.disponible || this.total() === 0 || this._etat() === 'lecture') return;
    if (this._etat() === 'fin') this._index.set(0);
    this._message.set(null);
    this._etat.set('lecture');
    this.direCourante();
  }

  pause(): void {
    if (this._etat() !== 'lecture') return;
    this.couper();
    this._etat.set('pause');
  }

  /** Le son devient interdit (bruit fort ou inconnu…) : pause, avec la raison. */
  interrompre(raison: string): void {
    if (this._etat() !== 'lecture') return;
    this.pause();
    this._message.set(`Lecture arrêtée : ${raison}.`);
  }

  /** La nouvelle vitesse s'applique tout de suite : la phrase en cours est redite. */
  changerVitesse(vitesse: number): void {
    this._vitesse.set(vitesse);
    if (this._etat() !== 'lecture') return;
    this.couper();
    this.direCourante();
  }

  ngOnDestroy(): void {
    this.couper();
  }

  private direCourante(): void {
    const phrase = this._phrases()[this._index()];
    if (!phrase) {
      this._etat.set('fin');
      return;
    }
    const jeton = ++this.jeton;
    this.synthese.dire(
      phrase.texte,
      this._vitesse(),
      () => {
        if (jeton !== this.jeton || this._etat() !== 'lecture') return;
        this._index.update((i) => i + 1);
        this.direCourante();
      },
      (raison) => {
        if (jeton !== this.jeton) return;
        this._etat.set('pause');
        this._message.set(`La voix du navigateur n'a pas pu lire (${raison}).`);
      },
    );
  }

  private couper(): void {
    this.jeton++;
    this.synthese.couper();
  }
}
