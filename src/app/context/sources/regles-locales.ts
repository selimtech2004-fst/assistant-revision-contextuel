/**
 * Règles en vigueur pour /demo, /app et /admin : rules.json (l'origine), ou la version modifiée dans /admin.
 * Les règles sont dans la base locale (dépôt : collection « regles », en-tête dans « parametres »), copiées de
 * rules.json au premier lancement ; « modifiées » veut dire : différentes de rules.json. Rien n'est envoyé.
 * Un autre onglet ouvert sur /demo ou /app reçoit le changement tout de suite (CanalDonnees).
 * Si rules.json est republié alors que les règles n'avaient pas été modifiées, la nouvelle version s'applique.
 */

import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';

import { FichierRegles, RegleEca } from '../../modele';
import { ajouterRegle, basculerRegle, supprimerRegle, validerFichierRegles } from '../../engine/regles-edition';
import { CanalDonnees } from '../../donnees/canal';
import { Depot } from '../../donnees/depot';
import { PARAMETRES, assemblerRegles, normaliserRegles, separerRegles } from '../../donnees/initialisation';
import { ChargeurDonnees } from './chargeur-donnees';

@Injectable({ providedIn: 'root' })
export class ReglesLocales {
  private readonly chargeur = inject(ChargeurDonnees);
  private readonly depot = inject(Depot);
  private readonly canal = inject(CanalDonnees);

  private readonly _origine = signal<FichierRegles | null>(null);
  private readonly _locales = signal<FichierRegles | null>(null);
  private chargement: Promise<void> | null = null;
  /** Écritures dans la base, l'une après l'autre. */
  private ecriture: Promise<void> = Promise.resolve();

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
    // Règles modifiées dans un autre onglet (/admin) : relues dans la base.
    const arreter = this.canal.ecouter('regles', () => void this.relire());
    inject(DestroyRef).onDestroy(arreter);
  }

  /** Charge rules.json et les règles de la base (une fois) ; renvoie les règles en vigueur. */
  async charger(): Promise<FichierRegles> {
    if (!this._origine()) {
      this.chargement ??= this.lireTout().finally(() => (this.chargement = null));
      await this.chargement;
    }
    return this.regles()!;
  }

  /** Relit les règles de la base (après un import ou un effacement) et prévient les autres onglets. */
  async recharger(): Promise<void> {
    await this.ecriture;
    if (!this._origine()) return;
    await this.relire();
    this.canal.publier('regles');
  }

  /** Attend que les modifications soient écrites dans la base (tests, export juste après). */
  enregistrement(): Promise<void> {
    return this.ecriture;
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

  /** Oublie les modifications : rules.json s'applique de nouveau (et remplace les règles de la base). */
  revenirAOrigine(): void {
    const origine = this._origine();
    if (origine) this.enregistrer(origine);
    else this._locales.set(null);
  }

  /** Appliquées aussitôt ; écrites dans la base ensuite, puis les autres onglets sont prévenus. */
  private enregistrer(fichier: FichierRegles, prevenir = true): void {
    const origine = this._origine();
    this._locales.set(origine && JSON.stringify(origine) === JSON.stringify(fichier) ? null : fichier);
    this.ecriture = this.ecriture
      .then(() => this.ecrire(fichier, origine))
      .then(
        () => {
          if (prevenir) this.canal.publier('regles');
        },
        // Base refusée : les règles restent appliquées pendant cette visite.
        () => undefined,
      );
  }

  private async ecrire(fichier: FichierRegles, origine: FichierRegles | null): Promise<void> {
    const { regles, entete } = separerRegles(fichier);
    await this.depot.regles.remplacer(regles);
    await this.depot.parametres.enregistrer(entete);
    if (origine) await this.depot.parametres.enregistrer({ id: PARAMETRES.reglesOrigine, valeur: JSON.stringify(origine) });
  }

  private async lireTout(): Promise<void> {
    const origine = normaliserRegles(await this.chargeur.regles());
    this._origine.set(origine);
    await this.relire();
  }

  /**
   * Règles de la base, comparées à rules.json. Base illisible ou règles invalides : rules.json s'applique.
   * Premier chargement (pas encore de copie de rules.json) : l'en-tête et la copie sont écrits, sans rien changer.
   * rules.json republié depuis la copie, sans modification de l'étudiant : la nouvelle version remplace la copie.
   */
  private async relire(): Promise<void> {
    const origine = this._origine();
    if (!origine) return;
    try {
      const [regles, entete, copie] = await Promise.all([
        this.depot.regles.lister(),
        this.depot.parametres.lire(PARAMETRES.reglesFichier),
        this.depot.parametres.lire(PARAMETRES.reglesOrigine),
      ]);
      // Rien en base : rules.json. Sans en-tête (premier lancement) : celui de rules.json, d'où viennent les règles.
      const enBase = regles.length || entete ? assemblerRegles(regles, entete ?? separerRegles(origine).entete) : origine;
      const texte = enBase ? JSON.stringify(enBase) : null;
      const origineCopiee = typeof copie?.valeur === 'string' ? copie.valeur : null;
      if (texte === null) this._locales.set(null);
      else if (texte === JSON.stringify(origine)) {
        this._locales.set(null);
        if (origineCopiee === null) this.enregistrer(origine, false);
      } else if (texte === origineCopiee) this.enregistrer(origine);
      else this._locales.set(enBase);
    } catch {
      this._locales.set(null);
    }
  }

  private exiger(): FichierRegles {
    const r = this.regles();
    if (!r) throw new Error('Règles non chargées : appeler charger() avant de les modifier.');
    return r;
  }
}
