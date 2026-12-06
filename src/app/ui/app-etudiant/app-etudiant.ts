/**
 * Route /app : l'interface de l'étudiant seule, en plein écran, sans la console.
 * Même chaîne que /demo (AdaptationService) et mêmes écrans (ui/), branchés par défaut sur le vrai navigateur :
 * chaque capteur est réel (navigateur, « Mon profil ») ou simulé dans le panneau « Contexte », avec ses pannes ;
 * l'horloge suit l'heure réelle ou une heure réglée, accélérée ×10 ou ×60. Le panneau permet aussi de rejouer un scénario.
 *
 * Ouverture : la base locale est lue (profil, lieux, cartes, résultats). Sans profil (premier lancement ou données
 * effacées) : présentation, création du profil et permissions ; sinon un court écran d'accueil. La source et le
 * moteur ne démarrent qu'ensuite : l'accueil (R5) s'ouvre vraiment quand l'étudiant arrive dessus.
 */

import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';

import { CatalogueActivites, FichierRegles, ReferenceScenario } from '../../modele';
import { ChargeurDonnees } from '../../context/sources/chargeur-donnees';
import { LecteurScenario } from '../../context/sources/lecteur-scenario';
import { Localisation } from '../../context/sources/localisation';
import { MatiereCourante } from '../../context/sources/matiere-courante';
import { ProfilEtudiant } from '../../context/sources/profil-etudiant';
import { ReglesLocales } from '../../context/sources/regles-locales';
import { SourceNavigateur } from '../../context/sources/source-navigateur';
import { AdaptationService } from '../../engine/adaptation/adaptation.service';
import { EcranEtudiant } from '../ecran-etudiant/ecran-etudiant';
import { DUREE_BIENVENUE_MS, EcranBienvenue } from '../ouverture/ecran-bienvenue';
import { EcranOuverture } from '../ouverture/ecran-ouverture';
import { PanneauContexte } from '../panneau-contexte/panneau-contexte';
import { EtatReessai, affichageBureau } from '../presentation';
import { SuiviRevision } from '../suivi/suivi-revision';

export const SOURCE_NAVIGATEUR = 'navigateur';

/** Chargement de la base, premier lancement, court écran d'accueil, puis l'application. */
export type PhaseOuverture = 'chargement' | 'presentation' | 'bienvenue' | 'application';

@Component({
  selector: 'app-etudiant-seul',
  imports: [EcranEtudiant, PanneauContexte, EcranOuverture, EcranBienvenue],
  templateUrl: './app-etudiant.html',
  styleUrl: './app-etudiant.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'transition-mode', '[attr.data-mode]': 'mode()' },
})
export class AppEtudiant implements OnInit, OnDestroy {
  private readonly chargeur = inject(ChargeurDonnees);
  private readonly assistant = inject(AdaptationService);
  private readonly navigateur = inject(SourceNavigateur);
  private readonly lecteur = inject(LecteurScenario);
  /** Règles en vigueur : rules.json, ou la version modifiée dans /admin. */
  private readonly reglesLocales = inject(ReglesLocales);
  protected readonly profil = inject(ProfilEtudiant);
  private readonly localisation = inject(Localisation);
  private readonly suivi = inject(SuiviRevision);
  private readonly matieres = inject(MatiereCourante);
  private readonly dureeBienvenue = inject(DUREE_BIENVENUE_MS);
  private regles: FichierRegles | null = null;

  protected readonly phase = signal<PhaseOuverture>('chargement');
  private catalogue: CatalogueActivites | null = null;

  protected readonly references = signal<ReferenceScenario[]>([]);
  /** « navigateur » ou l'identifiant du scénario rejoué. */
  protected readonly source = signal(SOURCE_NAVIGATEUR);
  protected readonly erreur = signal<string | null>(null);
  /** Le fond autour de l'écran suit le mode (standard, transport, soir). */
  protected readonly mode = computed(() => this.assistant.configuration()?.mode ?? 'standard');
  /** Ordinateur hors transport (deux colonnes) : toute la largeur ; chaque écran y a sa mise en page d'ordinateur. */
  protected readonly large = computed(() => this.assistant.configuration()?.miseEnPage === 'deux-colonnes');
  /** Terminal du contexte (réel ou simulé) : une tablette a une colonne plus large qu'un téléphone. */
  protected readonly terminal = computed(() => this.assistant.configuration()?.terminal ?? null);

  /** « Réessayer » n'a de sens que sur la vraie connexion (pas sur le réseau d'un scénario). */
  protected readonly reessai = computed<EtatReessai | null>(() => {
    if (this.source() !== SOURCE_NAVIGATEUR) return null;
    const v = this.navigateur.verification();
    const message =
      v.enCours || !v.resultat
        ? null
        : v.resultat === 'hors-ligne'
          ? `Toujours hors ligne · vérifié à ${v.heure}`
          : `Connexion rétablie · vérifié à ${v.heure}`;
    return { enCours: v.enCours, message };
  });

  constructor() {
    // Règles modifiées dans /admin (autre onglet) : la session repart avec les nouvelles règles.
    effect(() => {
      const regles = this.reglesLocales.regles();
      untracked(() => this.appliquerRegles(regles));
    });
    // Données effacées (Mon profil) : retour à la présentation du premier lancement.
    effect(() => {
      const existe = this.profil.existe();
      untracked(() => {
        if (!existe && this.phase() === 'application') {
          this.navigateur.arreter();
          this.lecteur.pause();
          this.source.set(SOURCE_NAVIGATEUR);
          this.phase.set('presentation');
        }
      });
    });
  }

  async ngOnInit(): Promise<void> {
    try {
      const [regles, catalogue, references] = await Promise.all([
        this.reglesLocales.charger(),
        this.chargeur.catalogue(),
        this.chargeur.listeScenarios(),
      ]);
      this.regles = regles;
      this.catalogue = catalogue;
      this.assistant.configurer(regles, catalogue);
      this.references.set(references);
    } catch (e) {
      this.signaler(e);
      return;
    }
    try {
      await Promise.all([this.profil.charger(), this.localisation.charger(), this.suivi.charger(), this.matieres.charger()]);
    } catch (e) {
      // Base locale illisible : l'application marche quand même, sans les données gardées.
      this.erreur.set(`Base locale illisible : ${e instanceof Error ? e.message : String(e)}`);
    }
    if (!this.profil.existe()) this.phase.set('presentation');
    else if (this.dureeBienvenue > 0) this.phase.set('bienvenue');
    else this.entrer();
  }

  /** Fin de la présentation ou de l'écran d'accueil : la source et le moteur démarrent. */
  protected entrer(): void {
    if (this.phase() === 'application') return;
    this.phase.set('application');
    this.brancherNavigateur();
  }

  ngOnDestroy(): void {
    this.navigateur.arreter();
    this.lecteur.pause();
  }

  protected async choisirSource(id: string): Promise<void> {
    if (id === SOURCE_NAVIGATEUR) {
      this.lecteur.pause();
      this.source.set(id);
      this.brancherNavigateur();
      return;
    }
    const ref = this.references().find((r) => r.id === id);
    if (!ref) return;
    try {
      const scenario = await this.chargeur.scenario(ref.fichier);
      this.navigateur.arreter();
      this.source.set(id);
      this.assistant.ecouter(this.lecteur);
      this.lecteur.charger(scenario);
      this.lecteur.allerA(0);
      this.erreur.set(null);
    } catch (e) {
      this.signaler(e);
    }
  }

  protected reessayer(): void {
    void this.navigateur.verifierConnexion();
  }

  /** Profil enregistré : l'accueil est rouvert avec la nouvelle échéance, le nouveau cours et la préférence. */
  protected profilEnregistre(): void {
    if (this.source() === SOURCE_NAVIGATEUR) this.navigateur.reinitialiser();
  }

  private appliquerRegles(regles: FichierRegles | null): void {
    if (!regles || !this.catalogue || regles === this.regles) return;
    this.regles = regles;
    this.assistant.configurer(regles, this.catalogue);
    if (this.source() === SOURCE_NAVIGATEUR) this.navigateur.reinitialiser();
    else if (this.lecteur.scenario()) this.lecteur.allerA(Math.max(0, this.lecteur.etat()));
  }

  private brancherNavigateur(): void {
    this.assistant.ecouter(this.navigateur);
    this.navigateur.demarrer();
  }

  private signaler(e: unknown): void {
    const message = typeof e === 'object' && e !== null && 'message' in e ? String(e.message) : String(e);
    this.erreur.set(`Impossible de charger les données : ${message}`);
  }
}
