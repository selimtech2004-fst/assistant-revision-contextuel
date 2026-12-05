/**
 * Ce que le vrai navigateur sait du contexte (/app) : heure, taille d'écran et pointeur, réseau, batterie.
 * Derrière un jeton d'injection pour que les tests remplacent le navigateur par un faux.
 *
 * - Réseau : navigator.onLine, et le type de connexion quand l'API Network Information existe (Chrome Android).
 * - Batterie : navigator.getBattery() quand il existe (Chrome, Edge) ; sinon null, la batterie reste inconnue.
 * - Position : navigator.geolocation (avec la permission de l'étudiant), pour « Mes lieux ». Rien n'est envoyé.
 * - « Réessayer » : une requête au serveur de l'application, sans cache, pour vérifier la vraie connexion.
 */

import { InjectionToken } from '@angular/core';

import { PositionGps } from './mes-lieux';

export interface EcranNavigateur {
  largeur: number;
  hauteur: number;
  /** Pointeur principal grossier (doigt) : téléphone ou tablette. */
  tactile: boolean;
}

export interface Batterie {
  /** 0 à 100 */
  niveau: number;
  enCharge: boolean;
}

export type Changement = 'reseau' | 'batterie' | 'ecran';

/** Permission refusée, position introuvable, GPS trop lent, ou navigateur sans géolocalisation. */
export type ErreurPosition = 'refusee' | 'indisponible' | 'delai' | 'non-prise-en-charge';

export type ResultatPosition = { ok: true; position: PositionGps } | { ok: false; erreur: ErreurPosition };

export interface Navigateur {
  maintenant(): Date;
  ecran(): EcranNavigateur;
  enLigne(): boolean;
  /** « wifi », « ethernet », « cellular », « none »… ; null si le navigateur ne le dit pas. */
  typeConnexion(): string | null;
  /** null : API absente (Firefox, Safari) ou refusée. */
  batterie(): Promise<Batterie | null>;
  /** Vrai si le serveur de l'application répond avant le délai. */
  joindreServeur(delaiMs: number): Promise<boolean>;
  /** Prévient à chaque changement de réseau, de batterie ou de taille d'écran ; renvoie la fonction de désabonnement. */
  surChangement(rappel: (quoi: Changement) => void): () => void;
  /** Position actuelle, une fois (« Utiliser ma position actuelle ») ; demande la permission si besoin. */
  position(): Promise<ResultatPosition>;
  /** Suit la position (déplacements, erreurs) ; renvoie la fonction qui arrête le suivi. */
  suivrePosition(rappel: (resultat: ResultatPosition) => void): () => void;
}

/** Codes de GeolocationPositionError : 1 permission refusée, 2 position indisponible, 3 délai dépassé. */
function erreurPosition(code: number): ErreurPosition {
  return code === 1 ? 'refusee' : code === 3 ? 'delai' : 'indisponible';
}

function positionDe(p: GeolocationPosition): ResultatPosition {
  return { ok: true, position: { latitude: p.coords.latitude, longitude: p.coords.longitude, precisionM: p.coords.accuracy } };
}

interface GestionnaireBatterie extends EventTarget {
  level: number;
  charging: boolean;
}

interface Connexion extends EventTarget {
  type?: string;
}

type NavigatorEtendu = Navigator & {
  connection?: Connexion;
  getBattery?: () => Promise<GestionnaireBatterie>;
};

export class NavigateurReel implements Navigateur {
  private gestionnaire: Promise<GestionnaireBatterie | null> | null = null;

  private get nav(): NavigatorEtendu {
    return navigator as NavigatorEtendu;
  }

  maintenant(): Date {
    return new Date();
  }

  ecran(): EcranNavigateur {
    return {
      largeur: window.innerWidth,
      hauteur: window.innerHeight,
      tactile: window.matchMedia?.('(pointer: coarse)').matches ?? false,
    };
  }

  enLigne(): boolean {
    return navigator.onLine;
  }

  typeConnexion(): string | null {
    return this.nav.connection?.type ?? null;
  }

  async batterie(): Promise<Batterie | null> {
    const g = await this.gestionnaireBatterie();
    return g ? { niveau: Math.round(g.level * 100), enCharge: g.charging } : null;
  }

  async joindreServeur(delaiMs: number): Promise<boolean> {
    const controle = new AbortController();
    const minuterie = setTimeout(() => controle.abort(), delaiMs);
    try {
      const reponse = await fetch(new URL(`data/rules.json?verification=${Date.now()}`, document.baseURI), {
        method: 'HEAD',
        cache: 'no-store',
        signal: controle.signal,
      });
      return reponse.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(minuterie);
    }
  }

  surChangement(rappel: (quoi: Changement) => void): () => void {
    const reseau = () => rappel('reseau');
    const ecran = () => rappel('ecran');
    const batterie = () => rappel('batterie');
    const connexion = this.nav.connection;
    let abonne = true;
    let gestionnaire: GestionnaireBatterie | null = null;

    window.addEventListener('online', reseau);
    window.addEventListener('offline', reseau);
    window.addEventListener('resize', ecran);
    connexion?.addEventListener?.('change', reseau);
    void this.gestionnaireBatterie().then((g) => {
      if (!abonne || !g) return;
      gestionnaire = g;
      g.addEventListener('levelchange', batterie);
      g.addEventListener('chargingchange', batterie);
    });

    return () => {
      abonne = false;
      window.removeEventListener('online', reseau);
      window.removeEventListener('offline', reseau);
      window.removeEventListener('resize', ecran);
      connexion?.removeEventListener?.('change', reseau);
      gestionnaire?.removeEventListener('levelchange', batterie);
      gestionnaire?.removeEventListener('chargingchange', batterie);
    };
  }

  position(): Promise<ResultatPosition> {
    const geo = navigator.geolocation;
    if (!geo) return Promise.resolve({ ok: false, erreur: 'non-prise-en-charge' });
    return new Promise((resoudre) =>
      geo.getCurrentPosition(
        (p) => resoudre(positionDe(p)),
        (e) => resoudre({ ok: false, erreur: erreurPosition(e.code) }),
        { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
      ),
    );
  }

  suivrePosition(rappel: (resultat: ResultatPosition) => void): () => void {
    const geo = navigator.geolocation;
    if (!geo) {
      queueMicrotask(() => rappel({ ok: false, erreur: 'non-prise-en-charge' }));
      return () => undefined;
    }
    const id = geo.watchPosition(
      (p) => rappel(positionDe(p)),
      (e) => rappel({ ok: false, erreur: erreurPosition(e.code) }),
      { enableHighAccuracy: true, timeout: 30_000, maximumAge: 30_000 },
    );
    return () => geo.clearWatch(id);
  }

  private gestionnaireBatterie(): Promise<GestionnaireBatterie | null> {
    this.gestionnaire ??= (this.nav.getBattery?.() ?? Promise.resolve(null)).catch(() => null);
    return this.gestionnaire;
  }
}

export const NAVIGATEUR = new InjectionToken<Navigateur>('navigateur', {
  providedIn: 'root',
  factory: () => new NavigateurReel(),
});
