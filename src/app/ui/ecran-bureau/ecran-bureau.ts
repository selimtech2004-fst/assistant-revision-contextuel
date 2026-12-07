/**
 * Écran PC (maquette BureauBibliotheque) : terminal ordinateur, deux colonnes et raccourcis clavier.
 * Colonne principale : annales (EpreuveAnnales : choix du sujet, épreuve chronométrée, correction et note sur 20)
 * quand les annales sont recommandées ; sinon l'activité recommandée et les autres.
 * Colonne de droite : plan du temps disponible, progression par chapitre, raccourcis.
 * Clavier : Alt+→ / Alt+← (questions), Ctrl+S (brouillon), F (mode concentration, hors zone de saisie).
 */

import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';

import { CatalogueActivites, EtapeAssistant, LIBELLES_LIEUX, LIBELLES_RESEAUX, Lieu, Reseau } from '../../modele';
import { CartePrevu } from '../prevu-matin/carte-prevu';
import { DUREE_PARTIE_MIN, PLAN_MAX_MIN, dureeCourte, dureeLongue, planDuTemps } from '../annales/annales';
import { EpreuveAnnales } from '../annales/epreuve-annales/epreuve-annales';
import { Icone } from '../icone/icone';
import { Logo } from '../logo/logo';
import { Annulation, EtatReessai, MatieresEcran, activitesEcran, libelleCommencer, majuscule } from '../presentation';
import { SuiviRevision } from '../suivi/suivi-revision';
import { saisieEnCours } from '../clavier';

export { DELAI_BROUILLON_MS } from '../annales/epreuve-annales/epreuve-annales';

@Component({
  selector: 'app-ecran-bureau',
  imports: [Icone, Logo, EpreuveAnnales, CartePrevu],
  templateUrl: './ecran-bureau.html',
  styleUrl: './ecran-bureau.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown)': 'clavier($event)',
    '[class.concentration]': 'concentration()',
  },
})
export class EcranBureau {
  private readonly suivi = inject(SuiviRevision);

  readonly etape = input.required<EtapeAssistant>();
  /** « Me le rappeler après le cours » (sans cours connu : « plus tard »). */
  protected readonly libelleRappel = computed(() =>
    typeof this.etape().contexte.valeurs.prochainCours === 'string' ? 'Me le rappeler après le cours' : 'Me le rappeler plus tard',
  );
  readonly catalogue = input<CatalogueActivites | null>(null);
  readonly annulations = input<Annulation[]>([]);
  /** /app : bouton « Profil ». */
  readonly avecProfil = input(false);
  /** /app : « Réessayer » sous la note hors ligne (null : réseau simulé). */
  readonly reessai = input<EtatReessai | null>(null);
  /** Matière en cours (/app) : nommée dans la pastille d'examen. */
  readonly matieres = input<MatieresEcran | null>(null);

  readonly pourquoi = output<void>();
  readonly annuler = output<string>();
  readonly commencer = output<string>();
  /** « Prévu hier soir » : ouvre la version courte de l'activité. */
  readonly commencerCourte = output<string>();
  /** Ouvre « Combien de temps avez-vous ? ». */
  readonly demanderTemps = output<void>({ alias: 'temps' });
  readonly contexte = output<void>();
  readonly profil = output<void>();
  readonly ouvrirActivites = output<void>({ alias: 'activites' });
  readonly ouvrirProgres = output<void>({ alias: 'progres' });
  readonly reessayer = output<void>();
  /** « Rien ne tient dans le temps restant » : « Me le rappeler après le cours ». */
  readonly rappeler = output<void>();
  /** « Rien ne tient » : micro-activité d'une minute (une flashcard). */
  readonly micro = output<void>();

  protected readonly libelleCommencer = libelleCommencer;
  /** F : la colonne de droite et le bandeau disparaissent. */
  protected readonly concentration = signal(false);
  /** Activité ouverte dans la colonne principale ; null : la recommandée. */
  private readonly ouverte = signal<string | null>(null);
  protected readonly dureePartie = DUREE_PARTIE_MIN;

  private readonly contexteCourant = computed(() => this.etape().contexte);
  private readonly valeurs = computed(() => this.contexteCourant().valeurs);
  protected readonly activites = computed(() => activitesEcran(this.etape(), this.catalogue()));
  protected readonly temps = computed(() => {
    const t = this.valeurs().tempsDisponibleMin;
    return typeof t === 'number' ? t : null;
  });
  private readonly calme = computed(() => this.contexteCourant().etiquettes.includes('Calme'));

  /** « Bibliothèque », « 38 dB · calme », « Wi-Fi », « Secteur », « 2 h devant vous » */
  protected readonly puces = computed(() => {
    const v = this.valeurs();
    const puces: string[] = [];
    puces.push(typeof v.lieu === 'string' ? majuscule(LIBELLES_LIEUX[v.lieu as Lieu]) : 'Lieu inconnu');
    if (typeof v.bruitDb === 'number') puces.push(`${v.bruitDb} dB${this.calme() ? ' · calme' : ''}`);
    const reseau = v.reseau as Reseau | null;
    puces.push(reseau ? (reseau === 'aucun' ? 'Hors ligne' : LIBELLES_RESEAUX[reseau]) : 'Réseau ?');
    if (v.enCharge === true) puces.push('Secteur');
    else if (typeof v.batterie === 'number') puces.push(`${v.batterie} %`);
    if (this.temps() !== null) puces.push(`${dureeCourte(this.temps()!)} devant vous`);
    return puces;
  });
  protected readonly examen = computed(() => {
    const j = this.valeurs().examenJours;
    const m = this.matieres();
    if (typeof j !== 'number') return m ? m.nom : null;
    return m ? `${m.nom} · examen J-${j}` : `Examen J-${j}`;
  });

  /** Activité de la colonne principale, et sa version (complète ou courte). */
  protected readonly travail = computed(() => {
    const a = this.activites();
    const id = this.ouverte() ?? a.recommandee?.id ?? null;
    const affichee = a.classement.find((x) => x.id === id && !x.exclue) ?? a.recommandee;
    const score = this.etape().decision.classement.find((s) => s.activiteId === affichee?.id);
    return affichee ? { activite: affichee, courte: score?.version === 'courte' } : null;
  });
  protected readonly enAnnales = computed(() => this.travail()?.activite.type === 'annales');

  /** « Ordinateur, lieu calme et 2 heures devant vous : annales chronométrées, deux colonnes et raccourcis clavier. » */
  protected readonly phraseAffichage = computed(() => {
    const morceaux = ['Ordinateur'];
    if (this.calme()) morceaux.push('lieu calme');
    if (this.temps() !== null) morceaux.push(`${dureeLongue(this.temps()!)} devant vous`);
    const liste = morceaux.length > 1 ? `${morceaux.slice(0, -1).join(', ')} et ${morceaux.at(-1)}` : morceaux[0];
    const suite = this.enAnnales() ? 'annales chronométrées, deux colonnes et raccourcis clavier' : 'deux colonnes et raccourcis clavier';
    return `${liste} : ${suite}.`;
  });
  protected readonly notes = computed(() => {
    const c = this.etape().configuration;
    const notes: { icone: 'hors-ligne' | 'batterie'; texte: string }[] = [];
    if (c.horsLigne) notes.push({ icone: 'hors-ligne', texte: 'Hors ligne : seuls les contenus téléchargés restent disponibles.' });
    if (c.economie) notes.push({ icone: 'batterie', texte: 'Mode économie : animations coupées, audio et vidéo masqués.' });
    return notes;
  });

  // --- Colonne de droite ---
  protected readonly titrePlan = computed(() => {
    const t = this.temps();
    if (t === null) return 'Plan de la séance';
    if (t > PLAN_MAX_MIN) return `Plan des ${dureeLongue(PLAN_MAX_MIN)} à venir`;
    return t % 60 === 0 && t >= 60 ? `Plan des ${dureeLongue(t)}` : `Plan de ${dureeCourte(t)}`;
  });
  protected readonly plan = computed(() => {
    const t = this.temps();
    const travail = this.travail();
    if (t === null || !travail) return [];
    const annales = travail.activite.type === 'annales';
    return planDuTemps(
      this.contexteCourant().heure,
      t,
      { libelle: annales ? 'Annales chronométrées' : travail.activite.titre, dureeMin: travail.courte ? DUREE_PARTIE_MIN : travail.activite.dureeMin },
      annales ? 'Correction et points faibles' : 'Révision des points faibles',
    );
  });
  /** Progression réelle (/app) ou celle de l'étudiant des scénarios (/demo). */
  protected readonly chapitres = computed(() => this.suivi.progres().chapitres);
  protected readonly autres = computed(() => this.activites().classement.filter((x) => x.id !== this.travail()?.activite.id));

  protected ouvrir(id: string, type: string): void {
    if (type === 'annales') this.ouverte.set(id);
    else this.commencer.emit(id);
  }

  protected basculerConcentration(): void {
    this.concentration.update((c) => !c);
  }

  /** F : mode concentration, hors zone de saisie (Alt+→ / Alt+← et Ctrl+S sont ceux de l'épreuve d'annales). */
  protected clavier(e: KeyboardEvent): void {
    if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'f' && !saisieEnCours(e.target)) {
      e.preventDefault();
      this.basculerConcentration();
    }
  }
}
