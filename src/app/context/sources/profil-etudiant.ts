/**
 * « Mon profil » (/app) : nom, photo, matières suivies et date d'examen de chacune, prochain cours, préférence
 * visuel ou texte.
 * Gardé dans la base locale (dépôt, collection « profils ») ; la source « navigateur » en tire le temps disponible,
 * l'échéance d'examen et le prochain cours (U), et la préférence donne un bonus au classement (bonusPreference).
 * Pas de profil enregistré : premier lancement (présentation et création du profil).
 */

import { Injectable, inject, signal } from '@angular/core';

import { MATIERE_PAR_DEFAUT, Profil, STYLES_APPRENTISSAGE, StyleApprentissage } from '../../modele';
import { Depot } from '../../donnees/depot';
import { ID_PROFIL } from '../../donnees/initialisation';
import { estHeure } from '../horloge';

export const PROFIL_PAR_DEFAUT: Profil = {
  nom: '',
  photo: null,
  prochainCours: null,
  matieres: [MATIERE_PAR_DEFAUT],
  examens: {},
  style: 'visuel',
};

/** Identifiant de matière : minuscules, chiffres, tirets (matieres.json). */
const FORMAT_MATIERE = /^[a-z0-9-]{1,40}$/;
/** Au plus autant de matières suivies (matieres.json en compte 5). */
export const MATIERES_MAX = 12;

/** Un nom plus long est coupé. */
export const NOM_MAX = 40;
/** Une photo plus lourde est refusée (la réduction en produit une de 30 à 60 ko). */
export const PHOTO_MAX_CARACTERES = 300_000;

const FORMAT_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const FORMAT_PHOTO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

/** « 2026-12-08 » valide (le 31 février est refusé). */
export function estDate(valeur: unknown): valeur is string {
  if (typeof valeur !== 'string') return false;
  const m = FORMAT_DATE.exec(valeur);
  if (!m) return false;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]);
}

export function estPhoto(valeur: unknown): valeur is string {
  return typeof valeur === 'string' && valeur.length <= PHOTO_MAX_CARACTERES && FORMAT_PHOTO.test(valeur);
}

/** Garde ce qui est valide, remplace le reste par les valeurs par défaut (base abîmée, ancienne version). */
export function validerProfil(brut: unknown): Profil {
  const p = (typeof brut === 'object' && brut !== null ? brut : {}) as Record<string, unknown>;
  const cours = typeof p['prochainCours'] === 'string' ? p['prochainCours'].slice(0, 5) : null;
  const listees = Array.isArray(p['matieres']) ? p['matieres'].filter((m): m is string => typeof m === 'string' && FORMAT_MATIERE.test(m)) : [];
  const matieres = [...new Set(listees)].slice(0, MATIERES_MAX);
  if (!matieres.length) matieres.push(MATIERE_PAR_DEFAUT);
  const bruts = typeof p['examens'] === 'object' && p['examens'] !== null ? (p['examens'] as Record<string, unknown>) : {};
  const examens: Record<string, string> = {};
  for (const m of matieres) if (estDate(bruts[m])) examens[m] = bruts[m] as string;
  // Profil d'avant les matières : sa date d'examen devient celle d'Informatique pervasive.
  if (estDate(p['dateExamen']) && matieres.includes(MATIERE_PAR_DEFAUT) && !examens[MATIERE_PAR_DEFAUT]) {
    examens[MATIERE_PAR_DEFAUT] = p['dateExamen'];
  }
  return {
    nom: typeof p['nom'] === 'string' ? p['nom'].replace(/\s+/g, ' ').trim().slice(0, NOM_MAX) : '',
    photo: estPhoto(p['photo']) ? p['photo'] : null,
    prochainCours: cours && estHeure(cours) ? cours : null,
    matieres,
    examens,
    style: STYLES_APPRENTISSAGE.includes(p['style'] as StyleApprentissage)
      ? (p['style'] as StyleApprentissage)
      : PROFIL_PAR_DEFAUT.style,
  };
}

@Injectable({ providedIn: 'root' })
export class ProfilEtudiant {
  private readonly depot = inject(Depot);
  private readonly _profil = signal<Profil>(PROFIL_PAR_DEFAUT);
  private readonly _existe = signal(false);
  private chargement: Promise<Profil> | null = null;

  readonly profil = this._profil.asReadonly();
  /** Un profil est enregistré ; faux au premier lancement (avant la création du profil). */
  readonly existe = this._existe.asReadonly();

  /** Lit le profil dans la base (une fois ; `recharger` après un import ou un effacement). */
  charger(): Promise<Profil> {
    this.chargement ??= this.lire().catch((e: unknown) => {
      this.chargement = null;
      throw e;
    });
    return this.chargement;
  }

  recharger(): Promise<Profil> {
    this.chargement = null;
    return this.charger();
  }

  /** Le profil est à jour aussitôt (la source le relit) ; l'écriture dans la base suit. */
  enregistrer(profil: Profil): Promise<void> {
    const propre = validerProfil(profil);
    this._profil.set(propre);
    this._existe.set(true);
    return this.depot.profils.enregistrer({ id: ID_PROFIL, ...propre }).then(() => undefined);
  }

  private async lire(): Promise<Profil> {
    const enregistre = (await this.depot.profils.lire(ID_PROFIL)) ?? (await this.depot.profils.lister())[0] ?? null;
    const profil = enregistre ? validerProfil(enregistre) : PROFIL_PAR_DEFAUT;
    this._profil.set(profil);
    this._existe.set(enregistre !== null);
    return profil;
  }
}
