/**
 * Comment un rappel se signale : notification du système (Notification API, par le service worker quand il est
 * actif) et un son court (Web Audio). Derrière un jeton d'injection : les tests passent une fausse version.
 * Rien ne part sur le réseau : la notification est affichée par ce navigateur, l'application doit rester ouverte.
 */

import { InjectionToken, inject } from '@angular/core';
import { SwPush } from '@angular/service-worker';

export type EtatPermission = 'accordee' | 'refusee' | 'a-demander' | 'indisponible';

export interface NotificationRappel {
  /** Identifiant du rappel : rendu au clic. */
  id: string;
  titre: string;
  corps: string;
  /** Salle de cours, bibliothèque : sans son ni vibration. */
  silencieuse: boolean;
}

export interface Alertes {
  permission(): EtatPermission;
  /** Demandée au navigateur, seulement après un clic de l'étudiant (et l'explication de la fenêtre). */
  demander(): Promise<EtatPermission>;
  /** true : la notification est affichée ; false : refusée, indisponible ou en échec (bandeau dans l'application). */
  notifier(n: NotificationRappel): Promise<boolean>;
  /** Deux notes courtes (Web Audio). */
  sonner(): void;
  /** Au clic qui programme le rappel : prépare l'audio (les navigateurs l'exigent après un geste). */
  preparerSon(): void;
  /** Clic sur une notification : l'identifiant du rappel. */
  ecouterClics(rappel: (id: string) => void): void;
}

export const ALERTES = new InjectionToken<Alertes>('ALERTES', {
  providedIn: 'root',
  factory: () => new AlertesNavigateur(inject(SwPush, { optional: true })),
});

/** L'icône de l'application, relative au <base href> (aussi sous /assistant-revision-contextuel/). */
const ICONE = 'icones/icone-192.png';

export class AlertesNavigateur implements Alertes {
  private audio: AudioContext | null = null;
  private clic: ((id: string) => void) | null = null;

  constructor(private readonly swPush: SwPush | null) {}

  permission(): EtatPermission {
    if (typeof Notification === 'undefined') return 'indisponible';
    return Notification.permission === 'granted' ? 'accordee' : Notification.permission === 'denied' ? 'refusee' : 'a-demander';
  }

  async demander(): Promise<EtatPermission> {
    if (typeof Notification === 'undefined') return 'indisponible';
    try {
      await Notification.requestPermission();
    } catch {
      // Ancien navigateur : la permission reste celle d'avant.
    }
    return this.permission();
  }

  async notifier(n: NotificationRappel): Promise<boolean> {
    if (this.permission() !== 'accordee') return false;
    const options: NotificationOptions = {
      body: n.corps,
      tag: n.id,
      icon: ICONE,
      silent: n.silencieuse,
      // Le service worker d'Angular met l'application au premier plan (ou l'ouvre sur l'écran de reprise).
      data: { rappel: n.id, onActionClick: { default: { operation: 'focusLastFocusedOrOpen', url: `app?rappel=${n.id}` } } },
    };
    try {
      const enregistrement = await navigator.serviceWorker?.getRegistration();
      if (enregistrement?.active) {
        await enregistrement.showNotification(n.titre, options);
        return true;
      }
      // Pas de service worker (serveur de développement) : notification de la page.
      const notification = new Notification(n.titre, options);
      notification.onclick = () => {
        window.focus();
        notification.close();
        this.clic?.(n.id);
      };
      return true;
    } catch {
      return false;
    }
  }

  ecouterClics(rappel: (id: string) => void): void {
    this.clic = rappel;
    if (this.swPush?.isEnabled) {
      this.swPush.notificationClicks.subscribe(({ notification }) => {
        const id = (notification.data as { rappel?: unknown } | undefined)?.rappel;
        if (typeof id === 'string') rappel(id);
      });
    }
  }

  preparerSon(): void {
    try {
      this.audio ??= new AudioContext();
      void this.audio.resume();
    } catch {
      this.audio = null;
    }
  }

  sonner(): void {
    this.preparerSon();
    const audio = this.audio;
    if (!audio) return;
    const debut = audio.currentTime + 0.02;
    [880, 1320].forEach((frequence, i) => {
      const note = audio.createOscillator();
      const volume = audio.createGain();
      note.type = 'sine';
      note.frequency.value = frequence;
      const t = debut + i * 0.16;
      volume.gain.setValueAtTime(0.0001, t);
      volume.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      note.connect(volume).connect(audio.destination);
      note.start(t);
      note.stop(t + 0.15);
    });
  }
}
