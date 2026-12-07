/**
 * Rappels programmés (« Me le rappeler plus tard ») : gardés dans la base locale (collection « parametres »,
 * « rappels »), vérifiés chaque seconde sur l'horloge de l'application (elle suit ×1, ×10, ×60), signalés à l'heure
 * dite par une notification et un son court ; silencieux en salle de cours ou en bibliothèque ; bandeau dans
 * l'application quand la notification est refusée ou indisponible. Un clic (notification ou bandeau) ouvre l'écran
 * « Reprendre ». Sans serveur, l'application doit rester ouverte (un onglet en arrière-plan suffit).
 * /demo a sa propre instance (FOURNISSEURS_DEMONSTRATION), sur son dépôt en mémoire.
 */

import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';

import { HorlogeApplication } from '../../context/horloge-application';
import { Depot } from '../../donnees/depot';
import { AdaptationService } from '../../engine/adaptation/adaptation.service';
import { ALERTES, EtatPermission } from './alertes';
import {
  ChoixRappel,
  PARAMETRE_RAPPELS,
  Rappel,
  Reprise,
  aSonner,
  heureDuRappel,
  lieuSilencieux,
  nouveauRappel,
  validerRappels,
} from './rappels';

/** Dernier signal envoyé (journal de l'écran, tests). */
export interface SignalRappel {
  id: string;
  notification: boolean;
  son: boolean;
  silencieuse: boolean;
}

@Injectable({ providedIn: 'root' })
export class Rappels {
  private readonly depot = inject(Depot);
  private readonly horloge = inject(HorlogeApplication);
  private readonly alertes = inject(ALERTES);
  private readonly assistant = inject(AdaptationService);
  private readonly _liste = signal<Rappel[]>([]);
  private chargement: Promise<void> | null = null;
  private charge = false;
  private verification: Promise<void> | null = null;

  readonly liste = this._liste.asReadonly();
  /** Rappels à venir, le plus proche d'abord (Mon profil). */
  readonly prevus = computed(() =>
    this._liste()
      .filter((r) => r.etat === 'prevu')
      .sort((a, b) => a.le.localeCompare(b.le)),
  );
  /** Rappel qui a sonné sans notification (refusée, indisponible) : bandeau dans l'application. */
  readonly bandeau = signal<Rappel | null>(null);
  /** Rappel à reprendre (clic sur la notification ou sur le bandeau) : écran « Reprendre ». */
  readonly aReprendre = signal<Rappel | null>(null);
  readonly permission = signal<EtatPermission>('indisponible');
  readonly dernierSignal = signal<SignalRappel | null>(null);

  constructor() {
    this.permission.set(this.alertes.permission());
    this.alertes.ecouterClics((id) => void this.ouvrir(id));
    // Chaque seconde de temps réel : l'horloge de l'application peut être accélérée (×60 : une minute par seconde).
    const minuterie = setInterval(() => void this.verifier(), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(minuterie));
  }

  charger(): Promise<void> {
    this.chargement ??= this.depot.parametres
      .lire(PARAMETRE_RAPPELS)
      .then((p) => {
        const liste = validerRappels(p?.valeur);
        this._liste.set(liste);
        this.charge = true;
        // Rappel qui a sonné sans être repris (application fermée entre-temps) : le bandeau le redit.
        const enAttente = liste.filter((r) => r.etat === 'sonne').sort((a, b) => b.le.localeCompare(a.le))[0];
        if (enAttente && !this.aReprendre()) this.bandeau.set(enAttente);
      })
      .catch(() => {
        this.chargement = null;
      });
    return this.chargement;
  }

  /** Après un import ou « Tout effacer ». */
  recharger(): Promise<void> {
    this.chargement = null;
    this.charge = false;
    this.bandeau.set(null);
    this.aReprendre.set(null);
    return this.charger();
  }

  /** L'heure que donnerait ce choix maintenant (fenêtre « Me le rappeler »). */
  heure(choix: ChoixRappel, heureChoisie: string | null = null) {
    return heureDuRappel(choix, this.horloge.maintenant(), this.cours(), heureChoisie);
  }

  /** Programme le rappel ; null si ce choix ne donne pas d'heure (pas de cours connu, heure manquante). */
  async programmer(choix: ChoixRappel, reprise: Reprise, heureChoisie: string | null = null): Promise<Rappel | null> {
    await this.charger();
    const maintenant = this.horloge.maintenant();
    const heure = heureDuRappel(choix, maintenant, this.cours(), heureChoisie);
    if (!heure) return null;
    const rappel = nouveauRappel(choix, heure, reprise, maintenant);
    await this.ecrire([...this._liste(), rappel]);
    return rappel;
  }

  async annuler(id: string): Promise<void> {
    await this.charger();
    if (this.bandeau()?.id === id) this.bandeau.set(null);
    if (this.aReprendre()?.id === id) this.aReprendre.set(null);
    await this.ecrire(this._liste().filter((r) => r.id !== id));
  }

  /** Clic sur la notification ou sur « Reprendre » du bandeau : écran de reprise. */
  async ouvrir(id: string): Promise<void> {
    await this.charger();
    const rappel = this._liste().find((r) => r.id === id);
    this.bandeau.set(null);
    if (rappel) this.aReprendre.set(rappel);
  }

  /** Reprise faite, ou laissée (« Plus tard », Ignorer) : le rappel est retiré. */
  terminer(id: string): Promise<void> {
    return this.annuler(id);
  }

  /** Ouverture de /app par la notification (« app?rappel=… ») : écran de reprise. */
  async depuisAdresse(recherche: string): Promise<void> {
    const id = new URLSearchParams(recherche).get('rappel');
    if (id) await this.ouvrir(id);
  }

  /** Premier rappel : la permission est demandée au navigateur, après l'explication de la fenêtre. */
  async demanderPermission(): Promise<EtatPermission> {
    const p = await this.alertes.demander();
    this.permission.set(p);
    return p;
  }

  /** Au clic qui programme : l'audio est prêt pour le signal (les navigateurs l'exigent). */
  preparerSon(): void {
    this.alertes.preparerSon();
  }

  /** Les rappels dont l'heure est passée sonnent (une seule vérification à la fois). */
  /** La permission telle qu'elle est maintenant : elle peut changer dans les réglages du navigateur. */
  permissionActuelle(): EtatPermission {
    const permission = this.alertes.permission();
    if (permission !== this.permission()) this.permission.set(permission);
    return permission;
  }

  verifier(): Promise<void> {
    // Relue à chaque vérification : Mon profil montre l'état à jour.
    this.permissionActuelle();
    if (!this.charge) return Promise.resolve();
    this.verification ??= this.sonnerEchus().finally(() => (this.verification = null));
    return this.verification;
  }

  private async sonnerEchus(): Promise<void> {
    const maintenant = this.horloge.maintenant();
    for (const rappel of this._liste().filter((r) => aSonner(r, maintenant))) await this.declencher(rappel);
  }

  private async declencher(rappel: Rappel): Promise<void> {
    const sonne: Rappel = { ...rappel, etat: 'sonne' };
    await this.ecrire(this._liste().map((r) => (r.id === rappel.id ? sonne : r)));
    const silencieuse = lieuSilencieux(this.assistant.etape()?.contexte.valeurs.lieu);
    this.permissionActuelle();
    const notification = await this.alertes.notifier({
      id: rappel.id,
      titre: `On reprend ? ${rappel.reprise.titre}`,
      corps: `${rappel.reprise.position}. Touchez pour reprendre là où vous étiez.`,
      silencieuse,
    });
    if (!notification) this.bandeau.set(sonne);
    if (!silencieuse) this.alertes.sonner();
    this.dernierSignal.set({ id: rappel.id, notification, son: !silencieuse, silencieuse });
  }

  private cours(): string | null {
    const c = this.assistant.etape()?.contexte.valeurs.prochainCours;
    return typeof c === 'string' ? c.slice(0, 5) : null;
  }

  private async ecrire(liste: Rappel[]): Promise<void> {
    this._liste.set(liste);
    await this.depot.parametres.enregistrer({ id: PARAMETRE_RAPPELS, valeur: liste });
  }
}
