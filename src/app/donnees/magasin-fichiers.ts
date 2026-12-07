/**
 * Fichiers téléchargés pour réviser sans réseau (contenus d'une matière, vidéos) : gardés dans le navigateur, jamais
 * envoyés. Dans le navigateur : Cache Storage (`MagasinCache`, un cache « revision-contexte-telechargements ») ; sans
 * Cache Storage (page non sécurisée, tests) : en mémoire (`MagasinMemoire`), le temps de la visite.
 * Les adresses sont relatives au <base href> (« data/contenus/reseaux/qcm.json ») : marche aussi sous GitHub Pages.
 */

import { InjectionToken } from '@angular/core';

export interface FichierGarde {
  /** « data/contenus/reseaux/qcm.json » */
  url: string;
  octets: number;
  /** Date du téléchargement (ISO local). */
  le: string;
}

export interface MagasinFichiers {
  /** false : les fichiers disparaissent avec la page (pas de Cache Storage). */
  readonly persistant: boolean;
  lister(): Promise<FichierGarde[]>;
  lire(url: string): Promise<Blob | null>;
  ecrire(url: string, contenu: Blob, le: string): Promise<void>;
  supprimer(url: string): Promise<void>;
}

export const NOM_CACHE = 'revision-contexte-telechargements';
const ENTETE_LE = 'x-telecharge-le';

export class MagasinMemoire implements MagasinFichiers {
  readonly persistant = false;
  private readonly fichiers = new Map<string, { contenu: Blob; le: string }>();

  async lister(): Promise<FichierGarde[]> {
    return [...this.fichiers].map(([url, f]) => ({ url, octets: f.contenu.size, le: f.le }));
  }

  async lire(url: string): Promise<Blob | null> {
    return this.fichiers.get(url)?.contenu ?? null;
  }

  async ecrire(url: string, contenu: Blob, le: string): Promise<void> {
    this.fichiers.set(url, { contenu, le });
  }

  async supprimer(url: string): Promise<void> {
    this.fichiers.delete(url);
  }
}

export class MagasinCache implements MagasinFichiers {
  readonly persistant = true;

  constructor(
    private readonly stockage: CacheStorage,
    private readonly base: string,
  ) {}

  async lister(): Promise<FichierGarde[]> {
    const cache = await this.stockage.open(NOM_CACHE);
    const fichiers: FichierGarde[] = [];
    for (const requete of await cache.keys()) {
      const reponse = await cache.match(requete);
      const url = this.relative(requete.url);
      if (!reponse || url === null) continue;
      const octets = Number(reponse.headers.get('content-length') ?? NaN);
      fichiers.push({
        url,
        octets: Number.isFinite(octets) ? octets : (await reponse.blob()).size,
        le: reponse.headers.get(ENTETE_LE) ?? '',
      });
    }
    return fichiers;
  }

  async lire(url: string): Promise<Blob | null> {
    const reponse = await (await this.stockage.open(NOM_CACHE)).match(this.absolue(url));
    return reponse ? reponse.blob() : null;
  }

  async ecrire(url: string, contenu: Blob, le: string): Promise<void> {
    const cache = await this.stockage.open(NOM_CACHE);
    await cache.put(
      this.absolue(url),
      new Response(contenu, {
        headers: { 'content-type': contenu.type || 'application/octet-stream', 'content-length': String(contenu.size), [ENTETE_LE]: le },
      }),
    );
  }

  async supprimer(url: string): Promise<void> {
    await (await this.stockage.open(NOM_CACHE)).delete(this.absolue(url));
  }

  private absolue(url: string): string {
    return new URL(url, this.base).href;
  }

  /** Adresse absolue → relative au <base href> ; null si elle n'est pas sous la base. */
  private relative(absolue: string): string | null {
    const base = new URL('.', this.base).href;
    return absolue.startsWith(base) ? absolue.slice(base.length) : null;
  }
}

/** Le magasin de la page : Cache Storage s'il existe (page sécurisée), sinon la mémoire. */
export const MAGASIN_FICHIERS = new InjectionToken<MagasinFichiers>('MAGASIN_FICHIERS', {
  providedIn: 'root',
  factory: () =>
    typeof caches !== 'undefined' && typeof document !== 'undefined' ? new MagasinCache(caches, document.baseURI) : new MagasinMemoire(),
});
