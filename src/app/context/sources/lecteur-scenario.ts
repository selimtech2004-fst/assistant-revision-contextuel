/**
 * Lecteur de scénario : rejoue la frise d'un scénario JSON, et donne l'heure à toute l'application (/demo).
 * - Un état visible toutes les `intervalleS` secondes. Pendant la lecture, l'horloge défile en accéléré de l'état
 *   courant au suivant (×96 de 08:30 à 08:38 en 5 s) ; chaque mesure cachée part quand l'horloge atteint son heure,
 *   et chaque minute passée envoie un relevé « heure seule » (R6, R7 à la minute près : soir à 22:00 pile).
 * - En pause, l'horloge s'arrête où elle est ; la lecture reprend de là.
 * - Avancer d'un état (bouton, frise) ou sauter à un état n'envoie que les relevés du scénario, sans relevé
 *   « heure seule » : c'est le rejeu vérifié par les tests (S1 8 / 8). Sauter à un état rejoue tout depuis le début.
 */

import { Injectable, computed, signal } from '@angular/core';

import { Scenario } from '../../modele';
import { enSecondes, versHeure } from '../horloge';
import { Auditeur, Diffuseur, SourceContexte } from './source';

/** Pas de l'horloge pendant la lecture (ms réelles). */
export const PAS_HORLOGE_MS = 100;

/** Horloge du lecteur : `base` (secondes depuis minuit) à l'instant réel `depuis`, puis × acceleration, sans dépasser `limite`. */
interface HorlogeLecteur {
  base: number;
  depuis: number;
  /** 0 : arrêtée. */
  acceleration: number;
  limite: number;
}

/** Segment de lecture : de l'heure `de` à l'état suivant (`a`), en `dureeMs` réelles. */
interface Segment {
  de: number;
  a: number;
  debutMs: number;
  dureeMs: number;
  /** Prochaine minute pleine à annoncer (secondes depuis minuit). */
  minute: number;
}

@Injectable({ providedIn: 'root' })
export class LecteurScenario implements SourceContexte {
  private readonly diffuseur = new Diffuseur();
  private readonly _scenario = signal<Scenario | null>(null);
  private readonly _etat = signal(-1);
  private readonly _enLecture = signal(false);
  private readonly _attente = signal<string | null>(null);
  private readonly _horloge = signal<HorlogeLecteur>({ base: 0, depuis: 0, acceleration: 0, limite: 0 });
  /** Secondes simulées affichées, rafraîchies à chaque pas de la lecture. */
  private readonly _secondes = signal<number | null>(null);
  private minuterie: ReturnType<typeof setInterval> | null = null;
  private segment: Segment | null = null;
  /** Index (dans tous les échantillons) du dernier échantillon envoyé. */
  private dernierEmis = -1;
  private reprendreApresAttente = false;

  readonly scenario = this._scenario.asReadonly();
  /** États visibles de la frise. */
  readonly etats = computed(() => this._scenario()?.echantillons.filter((e) => !e.cachee) ?? []);
  /** Index de l'état visible courant, -1 avant le premier. */
  readonly etat = this._etat.asReadonly();
  readonly enLecture = this._enLecture.asReadonly();
  /** Message affiché quand la lecture attend une réponse de l'étudiant (ex. proposition R2). */
  readonly attente = this._attente.asReadonly();
  readonly termine = computed(() => this.etats().length > 0 && this._etat() >= this.etats().length - 1);
  /** Heure de l'horloge, « HH:MM:SS » (celle de l'état affiché, ou l'heure qui défile pendant la lecture). */
  readonly heure = computed(() => {
    const s = this._secondes();
    return s === null ? null : versHeure(s);
  });
  /** Accélération de l'horloge pendant la lecture (×96 de 08:30 à 08:38 en 5 s) ; null à l'arrêt. */
  readonly acceleration = computed(() => {
    const h = this._horloge();
    return this._enLecture() && h.acceleration > 0 ? Math.round(h.acceleration) : null;
  });

  abonner(auditeur: Auditeur): () => void {
    return this.diffuseur.abonner(auditeur);
  }

  /**
   * Heure de l'horloge simulée, le jour `aujourdhui` (le scénario n'a pas de date) : l'horloge de l'application
   * quand le lecteur est branché. HorlogeApplication passe la date du système.
   */
  maintenant(aujourdhui: Date = new Date()): Date {
    const jour = new Date(aujourdhui);
    jour.setHours(0, 0, 0, 0);
    return new Date(jour.getTime() + Math.floor(this.secondes() * 1000));
  }

  charger(scenario: Scenario): void {
    this.arreterMinuterie();
    this._scenario.set(scenario);
    this._enLecture.set(false);
    this._attente.set(null);
    this.reprendreApresAttente = false;
    this.repartir();
  }

  /** Passe à l'état visible suivant (mesures cachées d'avant comprises). Renvoie false s'il n'y en a plus. */
  suivant(): boolean {
    const scenario = this.exiger();
    const prochain = this._etat() + 1;
    const etats = this.etats();
    if (prochain >= etats.length) return false;
    const cible = scenario.echantillons.indexOf(etats[prochain]);
    for (let i = this.dernierEmis + 1; i <= cible; i++) this.emettre(i);
    this._etat.set(prochain);
    return true;
  }

  /** Saute à l'état visible `index` (borné) en rejouant depuis le début. Met la lecture en pause. */
  allerA(index: number): void {
    this.exiger();
    this.pause();
    this._attente.set(null);
    this.reprendreApresAttente = false;
    const cible = Math.max(0, Math.min(Math.trunc(index), this.etats().length - 1));
    this.repartir();
    while (this._etat() < cible && this.suivant());
  }

  /** Lance la lecture : affiche tout de suite le premier état si besoin, puis l'horloge défile jusqu'au suivant. */
  lecture(): void {
    this.exiger();
    if (this._enLecture() || this._attente() !== null) return;
    if (this.termine()) this.allerA(0);
    else if (this._etat() < 0) this.suivant();
    if (this.termine()) return;
    this._enLecture.set(true);
    this.demarrerSegment();
  }

  /** Arrête la lecture ; l'horloge s'arrête à l'heure atteinte. */
  pause(): void {
    this.arreterMinuterie();
    this.arreterHorloge(this.secondes());
    this._enLecture.set(false);
  }

  /** Suspend la lecture jusqu'à la réponse de l'étudiant, avec un message visible dans la console. */
  mettreEnAttente(message: string): void {
    this.reprendreApresAttente = this._enLecture() || this.reprendreApresAttente;
    this.pause();
    this._attente.set(message);
  }

  /** L'étudiant a répondu : on efface le message et on reprend la lecture si elle était en cours. */
  reprendre(): void {
    if (this._attente() === null) return;
    this._attente.set(null);
    if (this.reprendreApresAttente) {
      this.reprendreApresAttente = false;
      this.lecture();
    }
  }

  /** Secondes simulées depuis minuit. */
  private secondes(): number {
    const h = this._horloge();
    return Math.min(h.limite, h.base + ((Date.now() - h.depuis) / 1000) * h.acceleration);
  }

  /**
   * L'horloge part de l'heure atteinte vers l'état suivant : `intervalleS` secondes réelles pour tout l'écart,
   * au prorata s'il reste moins (lecture reprise après une pause).
   */
  private demarrerSegment(): void {
    const scenario = this.exiger();
    const etats = this.etats();
    const depart = enSecondes(etats[this._etat()].heure);
    const a = enSecondes(etats[this._etat() + 1].heure);
    const de = Math.max(depart, Math.min(a, this.secondes()));
    const total = scenario.intervalleS * 1000;
    const dureeMs = a > depart ? (total * (a - de)) / (a - depart) : total;
    this.segment = { de, a, debutMs: Date.now(), dureeMs, minute: Math.floor(de / 60) * 60 + 60 };
    // Un scénario qui passerait minuit (a < départ) garde son horloge arrêtée jusqu'à l'état suivant.
    const acceleration = dureeMs > 0 && a > de ? (a - de) / (dureeMs / 1000) : 0;
    this._horloge.set({ base: de, depuis: Date.now(), acceleration, limite: Math.max(a, de) });
    this.minuterie = setInterval(() => this.avancer(), PAS_HORLOGE_MS);
  }

  /** Un pas de la lecture : mesures cachées et minutes passées, puis l'état suivant au bout du segment. */
  private avancer(): void {
    const seg = this.segment;
    if (!seg) return;
    const fini = Date.now() - seg.debutMs >= seg.dureeMs;
    const maintenant = fini ? seg.a : this.secondes();
    this._secondes.set(maintenant);
    this.emettreJusqua(seg, maintenant);
    if (!fini) return;
    this.arreterMinuterie();
    if (!this.suivant() || this.termine()) {
      this.pause();
      return;
    }
    // Une proposition R2 a pu mettre la lecture en attente pendant l'envoi de l'état.
    if (this._enLecture()) this.demarrerSegment();
  }

  /** Envoie, dans l'ordre de l'horloge, les mesures cachées et les minutes pleines atteintes avant l'état suivant. */
  private emettreJusqua(seg: Segment, maintenant: number): void {
    const echantillons = this.exiger().echantillons;
    for (;;) {
      const prochain = echantillons[this.dernierEmis + 1];
      const cachee = prochain?.cachee ? enSecondes(prochain.heure) : null;
      const minute = seg.minute < seg.a && seg.minute <= maintenant ? seg.minute : null;
      if (cachee !== null && cachee <= maintenant && (minute === null || cachee <= minute)) {
        if (minute === cachee) seg.minute += 60;
        this.emettre(this.dernierEmis + 1);
      } else if (minute !== null) {
        seg.minute += 60;
        this.diffuseur.emettre({ type: 'heure', heure: versHeure(minute) });
      } else return;
    }
  }

  private emettre(i: number): void {
    const e = this.exiger().echantillons[i];
    this.dernierEmis = i;
    if (!this._enLecture() || !e.cachee) this.arreterHorloge(enSecondes(e.heure));
    this.diffuseur.emettre({ type: 'echantillon', echantillon: e });
  }

  private arreterHorloge(secondes: number): void {
    this._horloge.set({ base: secondes, depuis: Date.now(), acceleration: 0, limite: secondes });
    this._secondes.set(secondes);
  }

  private repartir(): void {
    const scenario = this.exiger();
    this.dernierEmis = -1;
    this._etat.set(-1);
    this.arreterHorloge(enSecondes(scenario.echantillons[0]?.heure ?? '00:00'));
    this.diffuseur.emettre({ type: 'reinitialisation', appareil: scenario.appareil, preferences: scenario.preferences });
  }

  private arreterMinuterie(): void {
    if (this.minuterie !== null) clearInterval(this.minuterie);
    this.minuterie = null;
    this.segment = null;
  }

  private exiger(): Scenario {
    const scenario = this._scenario();
    if (!scenario) throw new Error('Aucun scénario chargé.');
    return scenario;
  }
}
