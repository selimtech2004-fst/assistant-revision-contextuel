/**
 * « Mon profil » (/app) : prochain cours, date d'examen, préférence visuel ou texte.
 * Enregistré dans le navigateur ; la source « navigateur » en tire le temps disponible, l'échéance d'examen
 * et le prochain cours (U), et la préférence donne un bonus au classement (bonusPreference de rules.json).
 */

import { Injectable, inject, signal } from '@angular/core';

import { Profil, STYLES_APPRENTISSAGE, StyleApprentissage } from '../../modele';
import { estHeure } from '../horloge';
import { STOCKAGE, ecrireJson, lireJson } from './stockage';

export const CLE_PROFIL = 'revision-contexte.profil';

export const PROFIL_PAR_DEFAUT: Profil = { prochainCours: null, dateExamen: null, style: 'visuel' };

const FORMAT_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** « 2026-12-08 » valide (le 31 février est refusé). */
export function estDate(valeur: unknown): valeur is string {
  if (typeof valeur !== 'string') return false;
  const m = FORMAT_DATE.exec(valeur);
  if (!m) return false;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]);
}

/** Garde ce qui est valide, remplace le reste par les valeurs par défaut (stockage abîmé, ancienne version). */
export function validerProfil(brut: unknown): Profil {
  const p = (typeof brut === 'object' && brut !== null ? brut : {}) as Record<string, unknown>;
  const cours = typeof p['prochainCours'] === 'string' ? p['prochainCours'].slice(0, 5) : null;
  return {
    prochainCours: cours && estHeure(cours) ? cours : null,
    dateExamen: estDate(p['dateExamen']) ? p['dateExamen'] : null,
    style: STYLES_APPRENTISSAGE.includes(p['style'] as StyleApprentissage)
      ? (p['style'] as StyleApprentissage)
      : PROFIL_PAR_DEFAUT.style,
  };
}

@Injectable({ providedIn: 'root' })
export class ProfilEtudiant {
  private readonly stockage = inject(STOCKAGE);
  private readonly _profil = signal<Profil>(validerProfil(lireJson(this.stockage, CLE_PROFIL)));

  readonly profil = this._profil.asReadonly();

  enregistrer(profil: Profil): void {
    const propre = validerProfil(profil);
    this._profil.set(propre);
    ecrireJson(this.stockage, CLE_PROFIL, propre);
  }
}
