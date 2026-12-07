/**
 * Mes flashcards : l'étudiant ajoute, modifie et supprime ses propres cartes (celles du cours ne se touchent pas).
 * Elles sont gardées dans le dépôt et entrent dans les séances (jamais vues : avant les cartes du cours).
 * La suppression demande une confirmation dans la page.
 */

import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, input, output, signal, viewChild } from '@angular/core';

import { CarteEnregistree, CatalogueActivites } from '../../modele';
import { ContenusRevision } from '../contenus-revision';
import { SeanceFlashcards } from '../flashcards/seance-flashcards';
import { Icone } from '../icone/icone';
import { BrouillonCarte, LONGUEUR_MAX_CARTE, SuiviRevision, erreursCarte } from '../suivi/suivi-revision';

const VIDE = { question: '', reponse: '', exemple: '' };

@Component({
  selector: 'app-ecran-mes-cartes',
  imports: [Icone],
  templateUrl: './ecran-mes-cartes.html',
  styleUrls: ['../feuille-commune.css', './ecran-mes-cartes.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranMesCartes {
  protected readonly suivi = inject(SuiviRevision);
  private readonly contenus = inject(ContenusRevision);
  /** Cartes de la matière en cours : son nom est dans l'en-tête. */
  protected readonly matiere = computed(() => this.contenus.matiere().nom.toLocaleUpperCase('fr'));
  private readonly seance = inject(SeanceFlashcards);
  private readonly injector = inject(Injector);

  readonly catalogue = input<CatalogueActivites | null>(null);
  readonly papier = input(true);
  readonly fermer = output<void>();
  /** « Réviser maintenant » : séance de flashcards (les nouvelles cartes de l'étudiant passent en premier). */
  readonly reviser = output<void>();

  private readonly champQuestion = viewChild<ElementRef<HTMLTextAreaElement>>('champQuestion');

  protected readonly max = LONGUEUR_MAX_CARTE;
  protected readonly chapitres = computed(() => this.catalogue()?.chapitres ?? []);
  /** Carte en cours de modification ; null : le formulaire ajoute une carte. */
  protected readonly enModification = signal<string | null>(null);
  protected readonly chapitre = signal(11);
  protected readonly question = signal(VIDE.question);
  protected readonly reponse = signal(VIDE.reponse);
  protected readonly exemple = signal(VIDE.exemple);
  protected readonly erreurs = signal<string[]>([]);
  protected readonly message = signal('');
  protected readonly enCours = signal(false);
  /** Carte dont la suppression attend confirmation. */
  protected readonly aSupprimer = signal<string | null>(null);

  protected readonly cartes = computed(() =>
    this.suivi.mesCartes().map((c) => ({ ...c, etat: this.suivi.etats()[c.id] ?? null })),
  );

  constructor() {
    void this.suivi.charger().catch(() => undefined);
  }

  protected titreChapitre(numero: number): string {
    return this.chapitres().find((c) => c.numero === numero)?.titre ?? '';
  }

  protected async valider(): Promise<void> {
    const brouillon: BrouillonCarte = { chapitre: this.chapitre(), question: this.question(), reponse: this.reponse(), exemple: this.exemple() };
    const erreurs = erreursCarte(brouillon, this.chapitres().map((c) => c.numero));
    this.erreurs.set(erreurs);
    if (erreurs.length) return;
    this.enCours.set(true);
    try {
      const id = this.enModification();
      if (id) {
        await this.suivi.modifierCarte(id, brouillon);
        this.message.set('Carte modifiée.');
      } else {
        await this.suivi.ajouterCarte(brouillon);
        this.message.set('Carte ajoutée : elle passera dans la prochaine séance de flashcards.');
      }
      this.seance.actualiser();
      this.vider();
    } catch (e) {
      this.erreurs.set([`Enregistrement impossible : ${e instanceof Error ? e.message : String(e)}`]);
    } finally {
      this.enCours.set(false);
    }
  }

  protected modifier(carte: CarteEnregistree): void {
    this.enModification.set(carte.id);
    this.chapitre.set(carte.chapitre);
    this.question.set(carte.question);
    this.reponse.set(carte.reponse);
    this.exemple.set(carte.exemple);
    this.erreurs.set([]);
    this.message.set('');
    afterNextRender(() => this.champQuestion()?.nativeElement.focus(), { injector: this.injector });
  }

  protected annulerModification(): void {
    this.vider();
    this.message.set('');
  }

  protected async supprimer(id: string): Promise<void> {
    this.enCours.set(true);
    try {
      await this.suivi.supprimerCarte(id);
      this.seance.actualiser();
      if (this.enModification() === id) this.vider();
      this.message.set('Carte supprimée.');
    } catch (e) {
      this.message.set(`Suppression impossible : ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      this.aSupprimer.set(null);
      this.enCours.set(false);
    }
  }

  private vider(): void {
    this.enModification.set(null);
    this.question.set(VIDE.question);
    this.reponse.set(VIDE.reponse);
    this.exemple.set(VIDE.exemple);
    this.erreurs.set([]);
  }
}
