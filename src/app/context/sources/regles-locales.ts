/**
 * Règles en vigueur pour /demo, /app et /admin : rules.json (l'origine), ou la version modifiée dans /admin,
 * enregistrée dans le navigateur (localStorage) et relue à chaque ouverture. Rien n'est envoyé.
 * Un autre onglet ouvert sur /demo ou /app reçoit le changement tout de suite (événement « storage »).
 */

import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';

import { FichierRegles, RegleEca } from '../../modele';
import { ajouterRegle, basculerRegle, supprimerRegle, validerFichierRegles } from '../../engine/regles-edition';
import { ChargeurDonnees } from './chargeur-donnees';
import { STOCKAGE, ecrireJson, effacer, lireJson } from './stockage';

export const CLE_REGLES = 'revision-contexte.regles';

/**
 * Même forme (ordre des champs) que les règles validées, pour comparer l'origine et la version modifiée.
 * Un rules.json que l'éditeur ne sait pas relire reste appliqué tel quel.
 */
function normaliser(fichier: FichierRegles): FichierRegles {
  try {
    return validerFichierRegles(fichier);
  } catch {
    return fichier;
  }
}

@Injectable({ providedIn: 'root' })
export class ReglesLocales {
  private readonly chargeur = inject(ChargeurDonnees);
  private readonly stockage = inject(STOCKAGE);

  private readonly _origine = signal<FichierRegles | null>(null);
  private readonly _locales = signal<FichierRegles | null>(this.lire());
  private chargement: Promise<FichierRegles> | null = null;

  /** rules.json tel qu'il est publié. */
  readonly origine = this._origine.asReadonly();
  /** Règles appliquées : la version du navigateur si elle existe, sinon l'origine. */
  readonly regles = computed(() => this._locales() ?? this._origine());
  /** Vrai si /admin a modifié les règles (version enregistrée dans le navigateur). */
  readonly modifiees = computed(() => this._locales() !== null);
  /** Identifiants absents de rules.json (ex. R8 créée dans /admin). */
  readonly ajoutees = computed(() => {
    const origine = new Set(this._origine()?.regles.map((r) => r.id) ?? []);
    return (this.regles()?.regles ?? []).filter((r) => !origine.has(r.id)).map((r) => r.id);
  });
  /** « R1 désactivée · R8 ajoutée » : résumé des différences avec rules.json. */
  readonly differences = computed(() => {
    const origine = this._origine();
    const locales = this._locales();
    if (!origine || !locales) return [];
    const avant = new Map(origine.regles.map((r) => [r.id, r]));
    const apres = new Map(locales.regles.map((r) => [r.id, r]));
    const textes: string[] = [];
    for (const r of locales.regles) {
      const o = avant.get(r.id);
      if (!o) textes.push(`${r.id} ajoutée${r.active ? '' : ' (désactivée)'}`);
      else if (o.active !== r.active) textes.push(`${r.id} ${r.active ? 'activée' : 'désactivée'}`);
      else if (JSON.stringify(o) !== JSON.stringify(r)) textes.push(`${r.id} modifiée`);
    }
    for (const o of origine.regles) if (!apres.has(o.id)) textes.push(`${o.id} supprimée`);
    return textes.length ? textes : ['réglages modifiés'];
  });

  constructor() {
    const fenetre = inject(DOCUMENT).defaultView;
    const ecouter = (e: StorageEvent) => {
      if (e.key === CLE_REGLES || e.key === null) this._locales.set(this.lire());
    };
    fenetre?.addEventListener('storage', ecouter);
    inject(DestroyRef).onDestroy(() => fenetre?.removeEventListener('storage', ecouter));
  }

  /** Charge rules.json (une fois) et renvoie les règles en vigueur. */
  async charger(): Promise<FichierRegles> {
    if (!this._origine()) {
      this.chargement ??= this.chargeur.regles().finally(() => (this.chargement = null));
      this._origine.set(normaliser(await this.chargement));
    }
    return this.regles()!;
  }

  basculer(id: string): void {
    this.enregistrer(basculerRegle(this.exiger(), id));
  }

  ajouter(regle: RegleEca): void {
    this.enregistrer(ajouterRegle(this.exiger(), regle));
  }

  supprimer(id: string): void {
    this.enregistrer(supprimerRegle(this.exiger(), id));
  }

  /** Remplace les règles par un rules.json importé. Lève RefusRegles (message lisible) si le fichier est invalide. */
  importer(texte: string): FichierRegles {
    let brut: unknown;
    try {
      brut = JSON.parse(texte);
    } catch {
      throw new SyntaxError('Le fichier n’est pas du JSON valide.');
    }
    const fichier = validerFichierRegles(brut);
    this.enregistrer(fichier);
    return fichier;
  }

  /** rules.json des règles en vigueur, prêt à télécharger. */
  exporter(): string {
    return `${JSON.stringify(this.exiger(), null, 2)}\n`;
  }

  /** Oublie la version du navigateur : rules.json s'applique de nouveau. */
  revenirAOrigine(): void {
    effacer(this.stockage, CLE_REGLES);
    this._locales.set(null);
  }

  private enregistrer(fichier: FichierRegles): void {
    const origine = this._origine();
    if (origine && JSON.stringify(origine) === JSON.stringify(fichier)) {
      this.revenirAOrigine();
      return;
    }
    ecrireJson(this.stockage, CLE_REGLES, fichier);
    this._locales.set(fichier);
  }

  private exiger(): FichierRegles {
    const r = this.regles();
    if (!r) throw new Error('Règles non chargées : appeler charger() avant de les modifier.');
    return r;
  }

  /** Version enregistrée ; ignorée si elle est illisible ou invalide (rules.json s'applique alors). */
  private lire(): FichierRegles | null {
    const brut = lireJson(this.stockage, CLE_REGLES);
    if (brut === null) return null;
    try {
      return validerFichierRegles(brut);
    } catch {
      return null;
    }
  }
}
