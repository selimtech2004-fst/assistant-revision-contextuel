/**
 * Synthèse vocale du navigateur (speechSynthesis), derrière un jeton pour que les tests la remplacent.
 * Une phrase à la fois : une « pause » coupe la phrase en cours et la reprise la redit, ce qui marche aussi
 * là où speechSynthesis.pause() est mal pris en charge (Chrome Android), et permet de changer la vitesse.
 */

import { InjectionToken } from '@angular/core';

export interface SyntheseVocale {
  disponible(): boolean;
  /** Dit le texte ; `fin` quand il est dit en entier (jamais après `couper`), `erreur` si la voix échoue. */
  dire(texte: string, vitesse: number, fin: () => void, erreur: (raison: string) => void): void;
  /** Coupe la phrase en cours, sans appeler `fin`. */
  couper(): void;
}

export class SyntheseNavigateur implements SyntheseVocale {
  private courante: SpeechSynthesisUtterance | null = null;

  disponible(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
  }

  dire(texte: string, vitesse: number, fin: () => void, erreur: (raison: string) => void): void {
    if (!this.disponible()) {
      erreur('non disponible');
      return;
    }
    const phrase = new SpeechSynthesisUtterance(texte);
    phrase.lang = 'fr-FR';
    phrase.rate = vitesse;
    // Une voix française installée sur l'appareil si possible : elle marche sans réseau.
    const voix = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('fr'));
    const choisie = voix.find((v) => v.localService) ?? voix[0];
    if (choisie) phrase.voice = choisie;
    phrase.onend = () => {
      if (this.courante !== phrase) return;
      this.courante = null;
      fin();
    };
    phrase.onerror = (e) => {
      if (this.courante !== phrase) return;
      this.courante = null;
      if (e.error !== 'interrupted' && e.error !== 'canceled') erreur(e.error);
    };
    // Garder une référence : sans elle, certains navigateurs oublient la phrase et n'appellent jamais `onend`.
    this.courante = phrase;
    speechSynthesis.speak(phrase);
  }

  couper(): void {
    this.courante = null;
    if (this.disponible()) speechSynthesis.cancel();
  }
}

export const SYNTHESE_VOCALE = new InjectionToken<SyntheseVocale>('synthèse vocale', {
  providedIn: 'root',
  factory: () => new SyntheseNavigateur(),
});
