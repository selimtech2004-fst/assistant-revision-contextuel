/**
 * Console de démonstration (route /demo), d'après docs/maquettes/Main.dc.html :
 * à gauche la frise du scénario, les valeurs P/U/E, le contexte interprété, la décision du moteur et le journal ECA ;
 * à droite le téléphone 390 × 844 qui affiche l'écran de l'étudiant.
 *
 * Avancer garde les réponses de l'étudiant ; revenir en arrière rejoue le scénario depuis le début.
 */

import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';

import {
  CatalogueActivites,
  ContexteInterprete,
  FichierRegles,
  ReferenceScenario,
} from '../../modele';
import { ChargeurDonnees } from '../../context/sources/chargeur-donnees';
import { LecteurScenario } from '../../context/sources/lecteur-scenario';
import { ReglesLocales } from '../../context/sources/regles-locales';
import { AdaptationService } from '../../engine/adaptation/adaptation.service';
import { rejouerScenario } from '../../engine/verification';
import { EcranEtudiant } from '../../ui/ecran-etudiant/ecran-etudiant';
import { Logo } from '../../ui/logo/logo';
import { regleMaintenueEnSortie, resumerDecision } from '../decision-resumee';
import { construireJournal } from '../journal-eca';
import { deuxDecimales } from '../textes-console';
import { dimensionsContexte, pastilleEcran } from '../valeurs-pue';

export interface NoeudFrise {
  heure: string;
  libelle: string;
  /** Code de la règle de cet état (aperçu sans geste de l'étudiant), « stable » si rien ne change. */
  code: string;
  stable: boolean;
  position: 'passe' | 'courant' | 'futur';
}

@Component({
  selector: 'app-console-demo',
  imports: [EcranEtudiant, Logo],
  templateUrl: './console-demo.html',
  styleUrl: './console-demo.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-mode': 'console' },
})
export class ConsoleDemo implements OnInit, OnDestroy {
  private readonly chargeur = inject(ChargeurDonnees);
  protected readonly lecteur = inject(LecteurScenario);
  private readonly assistant = inject(AdaptationService);
  /** Règles en vigueur : rules.json, ou la version modifiée dans /admin. */
  protected readonly reglesLocales = inject(ReglesLocales);

  protected readonly regles = signal<FichierRegles | null>(null);
  private readonly catalogue = signal<CatalogueActivites | null>(null);
  protected readonly references = signal<ReferenceScenario[]>([]);
  protected readonly reference = signal<ReferenceScenario | null>(null);
  protected readonly erreur = signal<string | null>(null);

  protected readonly etats = this.lecteur.etats;
  protected readonly indice = this.lecteur.etat;
  protected readonly courant = computed(() => this.etats()[this.indice()] ?? null);
  protected readonly etape = this.assistant.etape;

  /**
   * Une seule horloge, celle du lecteur : pendant la lecture, elle défile en accéléré de l'état affiché au suivant
   * (le moteur la lit à chaque minute : soir à 22:00 pile) ; en pause, elle s'arrête où elle est.
   */
  protected readonly heureAffichee = computed(() => this.lecteur.heure()?.slice(0, 5) ?? this.courant()?.heure?.slice(0, 5) ?? '--:--');
  /** « ×96 jusqu'à 08:38 » pendant la lecture. */
  protected readonly defilement = computed(() => {
    const facteur = this.lecteur.acceleration();
    const suivant = this.etats()[this.indice() + 1];
    return facteur !== null && suivant ? { facteur, jusqua: suivant.heure.slice(0, 5) } : null;
  });

  /** Rejeu sans geste de l'étudiant : donne le code de chaque état de la frise. */
  private readonly apercu = computed(() => {
    const scenario = this.lecteur.scenario();
    const regles = this.regles();
    const catalogue = this.catalogue();
    return scenario && regles && catalogue ? rejouerScenario(scenario, regles, catalogue) : [];
  });

  protected readonly frise = computed<NoeudFrise[]>(() => {
    const regles = this.regles();
    const i = this.indice();
    return this.etats().map((e, k) => {
      const pas = this.apercu().find((p) => p.echantillon === e);
      const code = pas && regles ? resumerDecision(pas.etape, regles).code : '—';
      return {
        heure: e.heure.slice(0, 5),
        libelle: e.libelle,
        code: code === '—' ? 'stable' : code,
        stable: code === '—',
        position: k < i ? 'passe' : k === i ? 'courant' : 'futur',
      };
    });
  });

  /** Contexte de l'état précédent de la frise, pour surligner ce qui a changé. */
  private readonly contextePrecedent = computed<ContexteInterprete | null>(() => {
    const i = this.indice();
    if (i <= 0) return null;
    const cible = this.etats()[i - 1];
    const d = this.assistant.deroulement();
    for (let k = d.length - 1; k >= 0; k--) if (d[k].echantillon === cible) return d[k].etape.contexte;
    return null;
  });

  protected readonly dimensions = computed(() => {
    const e = this.etape();
    const scenario = this.lecteur.scenario();
    const regles = this.regles();
    return e && scenario && regles
      ? dimensionsContexte(e.contexte, scenario.appareil, this.contextePrecedent(), regles.seuilConfiance)
      : [];
  });

  protected readonly confiance = computed(() => {
    const e = this.etape();
    const regles = this.regles();
    if (!e || !regles) return null;
    const c = e.contexte.confianceGlobale;
    return {
      texte: deuxDecimales(c),
      pourcent: Math.round(c * 100),
      faible: c < regles.seuilConfiance,
      seuil: deuxDecimales(regles.seuilConfiance),
    };
  });

  /**
   * Décision affichée : celle du dernier relevé qui compte. Un relevé « heure seule » (une minute de plus pendant
   * la lecture) ne compte que s'il déclenche ou termine une règle : sinon la décision d'avant reste affichée
   * (R3 à 08:48 ne devient pas « ACQ » à 08:49:00). Un état visible sans changement juste après une règle déclenchée
   * par l'heure garde cette règle (R6 à 08:57:00, état 08:58).
   */
  protected readonly decision = computed(() => {
    const e = this.etape();
    const regles = this.regles();
    if (!e || !regles) return null;
    const d = this.assistant.deroulement();
    const change = (k: number) => d[k].etape.decision.declenchees.length > 0 || d[k].etape.decision.terminees.length > 0;
    const compte = (k: number) => !d[k].echantillon.horloge || d[k].geste !== null || change(k);
    if (!d.length) return resumerDecision(e, regles);
    let k = d.length - 1;
    while (k > 0 && !compte(k)) k--;
    const resume = resumerDecision(d[k].etape, regles);
    if (resume.code !== '—') return resume;
    for (let j = k - 1; j >= 0 && d[j].echantillon.horloge; j--) {
      if (change(j)) return resumerDecision(d[j].etape, regles);
    }
    return resume;
  });

  protected readonly journal = computed(() => {
    const regles = this.regles();
    return regles ? construireJournal(this.assistant.deroulement(), regles) : [];
  });

  /** Scénario sur ordinateur (S2) : l'écran de l'étudiant s'affiche dans un cadre d'écran PC, sous la console. */
  protected readonly ordinateur = computed(() => this.etape()?.configuration.terminal === 'pc');
  protected readonly pastille = computed(() => {
    const e = this.etape();
    const regles = this.regles();
    if (!e || !regles) return null;
    return pastilleEcran(e.configuration, regleMaintenueEnSortie(e, regles) !== null, this.assistant.correctionOuverte(), this.assistant.ecranEtroit());
  });

  constructor() {
    // Règles modifiées dans /admin (autre onglet) : le scénario est rejoué jusqu'à l'état affiché avec les nouvelles règles.
    effect(() => {
      const regles = this.reglesLocales.regles();
      untracked(() => this.appliquerRegles(regles));
    });
  }

  async ngOnInit(): Promise<void> {
    try {
      const [regles, catalogue, references] = await Promise.all([
        this.reglesLocales.charger(),
        this.chargeur.catalogue(),
        this.chargeur.listeScenarios(),
      ]);
      this.assistant.configurer(regles, catalogue);
      this.assistant.ecouter(this.lecteur);
      this.regles.set(regles);
      this.catalogue.set(catalogue);
      this.references.set(references);
      if (references.length) await this.ouvrir(references[0]);
    } catch (e) {
      this.signaler(e);
    }
  }

  ngOnDestroy(): void {
    this.lecteur.pause();
  }

  protected async choisirScenario(id: string): Promise<void> {
    const ref = this.references().find((r) => r.id === id);
    if (ref) await this.ouvrir(ref);
  }

  protected basculerLecture(): void {
    if (this.lecteur.enLecture()) this.lecteur.pause();
    else this.lecteur.lecture();
  }

  protected precedent(): void {
    this.aller(this.indice() - 1);
  }

  protected suivant(): void {
    this.aller(this.indice() + 1);
  }

  protected recommencer(): void {
    this.lecteur.allerA(0);
  }

  /** En avant : on continue (les réponses données restent) ; en arrière : on rejoue depuis le début. */
  protected aller(index: number): void {
    const cible = Math.max(0, Math.min(index, this.etats().length - 1));
    this.lecteur.pause();
    if (cible > this.indice()) {
      while (this.indice() < cible && this.lecteur.suivant());
    } else if (cible !== this.indice()) {
      this.lecteur.allerA(cible);
    }
  }

  private appliquerRegles(regles: FichierRegles | null): void {
    const catalogue = this.catalogue();
    if (!regles || !catalogue || regles === this.regles()) return;
    this.regles.set(regles);
    this.assistant.configurer(regles, catalogue);
    if (this.lecteur.scenario()) this.lecteur.allerA(Math.max(0, this.indice()));
  }

  private async ouvrir(ref: ReferenceScenario): Promise<void> {
    try {
      const scenario = await this.chargeur.scenario(ref.fichier);
      this.reference.set(ref);
      this.lecteur.charger(scenario);
      this.lecteur.allerA(0);
      this.erreur.set(null);
    } catch (e) {
      this.signaler(e);
    }
  }

  private signaler(e: unknown): void {
    const message = typeof e === 'object' && e !== null && 'message' in e ? String(e.message) : String(e);
    this.erreur.set(`Impossible de charger les données de démonstration : ${message}`);
  }
}
