/**
 * Fenêtre « Me le rappeler » : après le cours, avant le prochain cours ou à une heure choisie ; la nuit
 * (22:00–06:00), « Demain 08:00 » en premier, et une heure de nuit passe à 08:00 (plage de repos). Au premier
 * rappel, la fenêtre explique la notification avant que le navigateur demande la permission ; sans elle, le rappel
 * se fera par un bandeau et un son dans l'application.
 */

import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';

import { HorlogeApplication } from '../../context/horloge-application';
import { EtapeAssistant } from '../../modele';
import { Rappels } from './rappels.service';
import { ChoixRappel, Rappel, Reprise, enRepos, optionsDeRappel, texteQuand } from './rappels';

@Component({
  selector: 'app-fenetre-rappel',
  templateUrl: './fenetre-rappel.html',
  styleUrl: './fenetre-rappel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FenetreRappel {
  private readonly rappels = inject(Rappels);
  private readonly horloge = inject(HorlogeApplication);

  readonly etape = input.required<EtapeAssistant>();
  readonly reprise = input.required<Reprise>();
  readonly programme = output<Rappel>();
  readonly fermer = output<void>();

  /** Relu à chaque relevé : l'heure avance (et la plage de repos peut commencer). */
  private readonly maintenant = computed(() => {
    this.etape();
    return this.horloge.maintenant();
  });
  private readonly cours = computed(() => {
    const c = this.etape().contexte.valeurs.prochainCours;
    return typeof c === 'string' ? c.slice(0, 5) : null;
  });
  protected readonly options = computed(() => optionsDeRappel(this.maintenant(), this.cours()));
  protected readonly repos = computed(() => enRepos(this.maintenant()));
  private readonly choixFait = signal<ChoixRappel | null>(null);
  /** Le premier choix possible, tant que l'étudiant n'a rien touché (« Demain 08:00 » la nuit). */
  protected readonly choix = computed(() => this.choixFait() ?? this.options().find((o) => o.disponible)!.choix);
  protected readonly heureChoisie = signal(this.dansUneHeure());
  protected readonly etapeFenetre = signal<'choix' | 'permission'>('choix');
  protected readonly enCours = signal(false);

  /** « Rappel aujourd'hui à 10:30. » ; « 23:30 tombe dans la plage de repos (22:00–06:00) : rappel demain à 08:00. » */
  protected readonly resume = computed(() => {
    const choix = this.choix();
    const h = this.rappels.heure(choix, choix === 'heure' ? this.heureChoisie() : null);
    this.maintenant();
    if (!h) return 'Choisissez une heure.';
    const quand = texteQuand(h.date, this.horloge.maintenant());
    if (!h.reporte) return `Rappel ${quand}.`;
    const demande = choix === 'heure' ? this.heureChoisie() : 'Cette heure';
    return `${demande} tombe dans la plage de repos (22:00–06:00) : rappel ${quand}.`;
  });
  protected readonly pret = computed(() => this.choix() !== 'heure' || /^\d{2}:\d{2}$/.test(this.heureChoisie()));

  protected choisir(choix: ChoixRappel): void {
    this.choixFait.set(choix);
  }

  protected changerHeure(valeur: string): void {
    this.heureChoisie.set(valeur.slice(0, 5));
  }

  /** Premier rappel : d'abord l'explication, puis la demande du navigateur (sur le clic suivant). */
  protected valider(): void {
    this.rappels.preparerSon();
    if (this.rappels.permissionActuelle() === 'a-demander') {
      this.etapeFenetre.set('permission');
      return;
    }
    void this.programmer();
  }

  protected async autoriser(): Promise<void> {
    await this.rappels.demanderPermission();
    await this.programmer();
  }

  protected async programmer(): Promise<void> {
    if (this.enCours()) return;
    this.enCours.set(true);
    const choix = this.choix();
    const rappel = await this.rappels.programmer(choix, this.reprise(), choix === 'heure' ? this.heureChoisie() : null);
    this.enCours.set(false);
    if (rappel) this.programme.emit(rappel);
  }

  /** Heure proposée par défaut : dans une heure, arrondie aux 5 minutes. */
  private dansUneHeure(): string {
    const d = new Date(this.horloge.maintenant().getTime() + 60 * 60_000);
    const m = Math.ceil(d.getMinutes() / 5) * 5;
    d.setMinutes(m, 0, 0);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
}
