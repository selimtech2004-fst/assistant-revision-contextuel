/** Fausse synthèse vocale : garde les phrases dites et termine la phrase en cours à la demande. */

import { SyntheseVocale } from '../app/ui/audio/synthese-vocale';

export class FausseSynthese implements SyntheseVocale {
  dispo = true;
  /** Phrases dites, avec leur vitesse. */
  readonly dites: { texte: string; vitesse: number }[] = [];
  coupures = 0;
  private fin: (() => void) | null = null;
  private erreur: ((raison: string) => void) | null = null;

  /** Rappel de fin de la phrase en cours (pour simuler une fin en retard). */
  get finCourante(): (() => void) | null {
    return this.fin;
  }

  get derniere(): string | undefined {
    return this.dites.at(-1)?.texte;
  }

  disponible(): boolean {
    return this.dispo;
  }

  dire(texte: string, vitesse: number, fin: () => void, erreur: (raison: string) => void): void {
    this.dites.push({ texte, vitesse });
    this.fin = fin;
    this.erreur = erreur;
  }

  couper(): void {
    this.coupures++;
    this.fin = null;
    this.erreur = null;
  }

  /** La phrase en cours est dite en entier. */
  terminer(): void {
    const fin = this.fin;
    this.fin = null;
    fin?.();
  }

  echouer(raison: string): void {
    const erreur = this.erreur;
    this.erreur = null;
    erreur?.(raison);
  }
}
