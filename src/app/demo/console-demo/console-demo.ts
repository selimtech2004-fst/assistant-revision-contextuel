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
import { enSecondes, versHeure } from '../../context/horloge';
import { ChargeurDonnees } from '../../context/sources/chargeur-donnees';
import { LecteurScenario } from '../../context/sources/lecteur-scenario';
import { ReglesLocales } from '../../context/sources/regles-locales';
import { AdaptationService } from '../../engine/adaptation/adaptation.service';
import { rejouerScenario } from '../../engine/verification';
import { EcranEtudiant } from '../../ui/ecran-etudiant/ecran-etudiant';
import { regleMaintenueEnSortie, resumerDecision } from '../decision-resumee';
import { construireJournal } from '../journal-eca';
import { deuxDecimales } from '../textes-console';
import { dimensionsContexte, pastilleEcran } from '../valeurs-pue';

/** Horloge qui défile pendant la lecture, entre l'état affiché et le suivant. */
export interface Defilement {
  /** « 08:34 » */
  heure: string;
  /** Secondes de scénario par seconde réelle (08:30 → 08:38 en 5 s : ×96). */
  facteur: number;
}

/** Rafraîchissement de l'horloge qui défile. */
export const PAS_DEFILEMENT_MS = 100;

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
  imports: [EcranEtudiant],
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
   * Un état = un changement : la frise saute d'un état au suivant. Pendant la lecture, l'horloge défile en accéléré
   * de l'heure de l'état affiché à celle du suivant, pour qu'elle ne paraisse pas figée ; à l'arrêt, elle montre l'état.
   */
  protected readonly defilement = signal<Defilement | null>(null);
  protected readonly heureAffichee = computed(() => this.defilement()?.heure ?? this.courant()?.heure?.slice(0, 5) ?? '--:--');
  private minuterieDefilement: ReturnType<typeof setInterval> | null = null;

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

  protected readonly decision = computed(() => {
    const e = this.etape();
    const regles = this.regles();
    return e && regles ? resumerDecision(e, regles) : null;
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
    return pastilleEcran(e.configuration, regleMaintenueEnSortie(e, regles) !== null);
  });

  constructor() {
    // Règles modifiées dans /admin (autre onglet) : le scénario est rejoué jusqu'à l'état affiché avec les nouvelles règles.
    effect(() => {
      const regles = this.reglesLocales.regles();
      untracked(() => this.appliquerRegles(regles));
    });
    effect(() => {
      const enLecture = this.lecteur.enLecture();
      const i = this.indice();
      const etats = this.etats();
      const intervalleS = this.lecteur.scenario()?.intervalleS ?? 0;
      untracked(() => this.defiler(enLecture ? etats[i] : undefined, etats[i + 1], intervalleS));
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
    this.arreterDefilement();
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

  /** Fait défiler l'horloge de l'état `depart` à l'état `arrivee` en `intervalleS` secondes réelles. */
  private defiler(depart: { heure: string } | undefined, arrivee: { heure: string } | undefined, intervalleS: number): void {
    this.arreterDefilement();
    if (!depart || !arrivee || intervalleS <= 0) return;
    const de = enSecondes(depart.heure);
    const a = enSecondes(arrivee.heure);
    if (Number.isNaN(de) || Number.isNaN(a) || a <= de) return;
    const debut = Date.now();
    const dureeMs = intervalleS * 1000;
    const facteur = Math.round((a - de) / intervalleS);
    const tic = () => {
      const part = Math.min(1, (Date.now() - debut) / dureeMs);
      this.defilement.set({ heure: versHeure(de + (a - de) * part).slice(0, 5), facteur });
    };
    tic();
    this.minuterieDefilement = setInterval(tic, PAS_DEFILEMENT_MS);
  }

  private arreterDefilement(): void {
    if (this.minuterieDefilement !== null) clearInterval(this.minuterieDefilement);
    this.minuterieDefilement = null;
    this.defilement.set(null);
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
