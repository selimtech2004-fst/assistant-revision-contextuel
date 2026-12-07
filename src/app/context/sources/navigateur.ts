/**
 * Ce que le vrai navigateur sait du contexte (/app) : heure, taille d'écran et pointeur, réseau, batterie.
 * Derrière un jeton d'injection pour que les tests remplacent le navigateur par un faux.
 *
 * - Réseau : navigator.onLine, et le type de connexion quand l'API Network Information existe (Chrome Android).
 * - Batterie : navigator.getBattery() quand il existe (Chrome, Edge) ; sinon null, la batterie reste inconnue.
 * - Position : navigator.geolocation (avec la permission de l'étudiant), pour « Mes lieux » et la vitesse. Rien n'est envoyé.
 * - Micro : getUserMedia, seulement quand le bruit est réglé sur « réel » ; seul le niveau sonore est calculé,
 *   rien n'est enregistré ni envoyé.
 * - « Réessayer » : une requête au serveur de l'application, sans cache, pour vérifier la vraie connexion.
 */

import { InjectionToken } from '@angular/core';

import { PositionGps } from './mes-lieux';
import { dbDepuisAmplitude } from './releve-navigateur';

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

/** « visibilite » : la page revient au premier plan (les minuteries d'un onglet caché sont ralenties). */
export type Changement = 'reseau' | 'batterie' | 'ecran' | 'visibilite';

/** Micro : permission refusée, aucun micro, ou navigateur sans getUserMedia. */
export type ErreurMicro = 'refusee' | 'indisponible' | 'non-prise-en-charge';

/** Niveau sonore estimé (dB), ou l'erreur du micro. */
export type ResultatMicro = { ok: true; db: number } | { ok: false; erreur: ErreurMicro };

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
  /** Écoute le micro (demande la permission) : un niveau toutes les 500 ms ; renvoie la fonction qui le coupe. */
  ecouterMicro(rappel: (resultat: ResultatMicro) => void): () => void;
}

/** Codes de GeolocationPositionError : 1 permission refusée, 2 position indisponible, 3 délai dépassé. */
function erreurPosition(code: number): ErreurPosition {
  return code === 1 ? 'refusee' : code === 3 ? 'delai' : 'indisponible';
}

function positionDe(p: GeolocationPosition): ResultatPosition {
  const c = p.coords;
  return { ok: true, position: { latitude: c.latitude, longitude: c.longitude, precisionM: c.accuracy, vitesseMs: c.speed ?? null } };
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
      // ngsw-bypass : la question est posée au serveur, pas à la copie hors ligne du service worker.
      const reponse = await fetch(new URL(`data/rules.json?verification=${Date.now()}&ngsw-bypass=1`, document.baseURI), {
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
    const visibilite = () => document.visibilityState === 'visible' && rappel('visibilite');
    const connexion = this.nav.connection;
    let abonne = true;
    let gestionnaire: GestionnaireBatterie | null = null;

    window.addEventListener('online', reseau);
    window.addEventListener('offline', reseau);
    window.addEventListener('resize', ecran);
    document.addEventListener('visibilitychange', visibilite);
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
      document.removeEventListener('visibilitychange', visibilite);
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

  ecouterMicro(rappel: (resultat: ResultatMicro) => void): () => void {
    const media = navigator.mediaDevices;
    if (!media?.getUserMedia || typeof AudioContext === 'undefined') {
      queueMicrotask(() => rappel({ ok: false, erreur: 'non-prise-en-charge' }));
      return () => undefined;
    }
    let arrete = false;
    let flux: MediaStream | null = null;
    let contexte: AudioContext | null = null;
    let minuterie: ReturnType<typeof setInterval> | null = null;
    // Sans annulation d'écho ni gain automatique : le niveau mesuré suit le bruit de la pièce.
    media
      .getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
      .then((f) => {
        if (arrete) {
          f.getTracks().forEach((t) => t.stop());
          return;
        }
        flux = f;
        contexte = new AudioContext();
        const analyse = contexte.createAnalyser();
        analyse.fftSize = 2048;
        contexte.createMediaStreamSource(f).connect(analyse);
        const tampon = new Float32Array(analyse.fftSize);
        minuterie = setInterval(() => {
          analyse.getFloatTimeDomainData(tampon);
          let somme = 0;
          for (const x of tampon) somme += x * x;
          rappel({ ok: true, db: dbDepuisAmplitude(Math.sqrt(somme / tampon.length)) });
        }, 500);
      })
      .catch((e: unknown) => {
        if (arrete) return;
        const nom = typeof e === 'object' && e !== null && 'name' in e ? String(e.name) : '';
        rappel({ ok: false, erreur: nom === 'NotAllowedError' || nom === 'SecurityError' ? 'refusee' : 'indisponible' });
      });
    return () => {
      arrete = true;
      if (minuterie !== null) clearInterval(minuterie);
      flux?.getTracks().forEach((t) => t.stop());
      void contexte?.close();
    };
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
