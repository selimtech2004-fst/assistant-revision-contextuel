/**
 * Téléchargements : les contenus d'une matière gardés dans le navigateur pour réviser sans réseau (écran
 * « Téléchargements », /app). Informatique pervasive est livrée avec l'application (le service worker la garde avec
 * les règles et les scénarios) : elle est toujours disponible. Les autres matières se téléchargent ou se suppriment ;
 * hors ligne, seules les matières disponibles sont proposées (Activités) et lues (`ChargeurDonnees` les relit ici).
 * Un téléchargement est complet ou n'est pas : un fichier manquant ou abîmé, et rien n'est gardé.
 */

import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { HorlogeApplication } from '../context/horloge-application';
import { MATIERE_PAR_DEFAUT, Matiere } from '../modele';
import { horodatage } from './depot-stockage';
import { FichierGarde, MAGASIN_FICHIERS } from './magasin-fichiers';

/** Fichiers d'une matière, relatifs au <base href> : « data/contenus/reseaux/qcm.json »… */
export function fichiersDeMatiere(m: Matiere): string[] {
  return Object.values(m.fichiers)
    .filter((f): f is string => typeof f === 'string')
    .map((f) => `data/contenus/${f}`);
}

/** Livrée avec l'application : toujours disponible, rien à télécharger. */
export const estIncluse = (m: Pick<Matiere, 'id'>) => m.id === MATIERE_PAR_DEFAUT;

export interface EtatMatiere {
  incluse: boolean;
  /** Tous ses fichiers sont gardés (ou elle est incluse). */
  disponible: boolean;
  /** Fichiers gardés / fichiers de la matière. */
  presents: number;
  total: number;
  octets: number;
  /** Date du dernier téléchargement, null si rien n'est gardé. */
  le: string | null;
}

export function etatMatiere(m: Matiere, gardes: readonly FichierGarde[]): EtatMatiere {
  const urls = fichiersDeMatiere(m);
  const presents = gardes.filter((f) => urls.includes(f.url));
  const incluse = estIncluse(m);
  return {
    incluse,
    disponible: incluse || (urls.length > 0 && presents.length === urls.length),
    presents: presents.length,
    total: urls.length,
    octets: presents.reduce((s, f) => s + f.octets, 0),
    le: presents.reduce<string | null>((d, f) => (d === null || f.le > d ? f.le : d), null),
  };
}

/** « 48 ko », « 1,2 Mo », « 12 Go » (1 ko = 1000 octets, comme les gestionnaires de fichiers). */
export function taille(octets: number): string {
  if (octets < 1000) return `${octets} o`;
  if (octets < 1_000_000) return `${Math.round(octets / 1000)} ko`;
  const [valeur, unite] = octets < 1_000_000_000 ? [octets / 1_000_000, 'Mo'] : [octets / 1_000_000_000, 'Go'];
  return `${(valeur < 10 ? Math.round(valeur * 10) / 10 : Math.round(valeur)).toString().replace('.', ',')} ${unite}`;
}

export interface Progression {
  matiere: string;
  faits: number;
  total: number;
}

export interface EspaceNavigateur {
  /** Tout ce que la page garde (base locale, fichiers, application hors ligne). */
  utilise: number;
  quota: number;
  /** Le navigateur s'engage à ne rien effacer s'il manque de place (null : inconnu). */
  persistant: boolean | null;
}

@Injectable({ providedIn: 'root' })
export class Telechargements {
  private readonly http = inject(HttpClient);
  private readonly magasin = inject(MAGASIN_FICHIERS);
  private readonly horloge = inject(HorlogeApplication);

  private readonly _fichiers = signal<FichierGarde[]>([]);
  private readonly _enCours = signal<Progression | null>(null);
  private readonly _erreur = signal<{ matiere: string; message: string } | null>(null);
  private readonly _espace = signal<EspaceNavigateur | null>(null);

  /** false : sans Cache Storage, les fichiers ne durent que le temps de la visite. */
  readonly persistant = this.magasin.persistant;
  readonly fichiers = this._fichiers.asReadonly();
  readonly enCours = this._enCours.asReadonly();
  readonly erreur = this._erreur.asReadonly();
  readonly espace = this._espace.asReadonly();
  /** Octets gardés pour réviser sans réseau. */
  readonly octets = computed(() => this._fichiers().reduce((s, f) => s + f.octets, 0));

  /** Relit ce qui est gardé (au lancement de /app, après un téléchargement ou une suppression). */
  async charger(): Promise<void> {
    try {
      this._fichiers.set(await this.magasin.lister());
    } catch {
      this._fichiers.set([]);
    }
    await this.mesurer();
  }

  etat(m: Matiere): EtatMatiere {
    return etatMatiere(m, this._fichiers());
  }

  /** Matières lisibles sans réseau parmi `liste`. */
  disponibles(liste: readonly Matiere[]): ReadonlySet<string> {
    return new Set([MATIERE_PAR_DEFAUT, ...liste.filter((m) => this.etat(m).disponible).map((m) => m.id)]);
  }

  async telecharger(m: Matiere): Promise<boolean> {
    if (this._enCours() || estIncluse(m)) return false;
    const urls = fichiersDeMatiere(m);
    this._erreur.set(null);
    this._enCours.set({ matiere: m.id, faits: 0, total: urls.length });
    try {
      const lus: [string, Blob][] = [];
      for (const url of urls) {
        // ngsw-bypass : la copie vient du réseau, pas du service worker.
        const contenu = await firstValueFrom(this.http.get(url, { responseType: 'blob', headers: { 'ngsw-bypass': 'true' } }));
        if (url.endsWith('.json')) JSON.parse(await contenu.text());
        lus.push([url, contenu]);
        this._enCours.update((p) => p && { ...p, faits: p.faits + 1 });
      }
      const le = horodatage(this.horloge.maintenant());
      for (const [url, contenu] of lus) await this.magasin.ecrire(url, contenu, le);
      await this.demanderPersistance();
      return true;
    } catch (e) {
      this._erreur.set({ matiere: m.id, message: messageErreur(e) });
      return false;
    } finally {
      this._enCours.set(null);
      await this.charger();
    }
  }

  async supprimer(m: Matiere): Promise<void> {
    if (estIncluse(m)) return;
    this._erreur.set(null);
    for (const url of fichiersDeMatiere(m)) await this.magasin.supprimer(url).catch(() => undefined);
    await this.charger();
  }

  /** Espace occupé par la page et quota du navigateur (navigator.storage), s'il le dit. */
  private async mesurer(): Promise<void> {
    const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined;
    if (!storage?.estimate) return;
    try {
      const e = await storage.estimate();
      const persistant = storage.persisted ? await storage.persisted() : null;
      this._espace.set({ utilise: e.usage ?? 0, quota: e.quota ?? 0, persistant });
    } catch {
      this._espace.set(null);
    }
  }

  /** Après un premier téléchargement : demander au navigateur de ne pas effacer ces fichiers s'il manque de place. */
  private async demanderPersistance(): Promise<void> {
    const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined;
    if (!storage?.persist || !storage.persisted || (await storage.persisted().catch(() => true))) return;
    await storage.persist().catch(() => false);
  }
}

function messageErreur(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    return e.status === 0 ? 'pas de réseau : réessayez une fois connecté.' : `fichier introuvable (${e.status}) : ${e.url ?? ''}`.trim();
  }
  if (e instanceof SyntaxError) return 'fichier abîmé : rien n’a été gardé.';
  return e instanceof Error ? e.message : String(e);
}
