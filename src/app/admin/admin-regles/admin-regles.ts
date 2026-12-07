/**
 * Administration des règles (route /admin), d'après docs/maquettes/AdminRegles.dc.html.
 * Tableau des règles avec un interrupteur chacune, formulaire « Nouvelle règle », test sur S1 ou S2 avec la vérification
 * des scénarios (« 8 / 8 états conformes »), import et export de rules.json, retour aux règles d'origine.
 * Tout est enregistré dans le navigateur (ReglesLocales) et s'applique aussitôt dans /demo et /app.
 */

import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import {
  ACTIONS,
  Action,
  CatalogueActivites,
  EVENEMENTS,
  Evenement,
  INITIATIVES,
  Initiative,
  LIBELLES_ACTIONS,
  LIBELLES_EVENEMENTS,
  LIBELLES_LIEUX,
  LIBELLES_RESEAUX,
  LIBELLES_TYPES_ADAPTATION,
  LIBELLES_VARIABLES,
  LIEUX,
  Operateur,
  RESEAUX,
  ReferenceScenario,
  RegleEca,
  SYMBOLES_OPERATEURS,
  Scenario,
  TYPES_ACTIVITE,
  TYPES_ADAPTATION,
  TypeActivite,
  TypeAdaptation,
  Variable,
  texteCondition,
  texteDuree,
} from '../../modele';
import { ChargeurDonnees } from '../../context/sources/chargeur-donnees';
import { ReglesLocales } from '../../context/sources/regles-locales';
import { AnalyseRegle, analyserRegle, plageIds, prochainId, texteConditions, texteRegle, texteTypesAdaptation } from '../../engine/regles-edition';
import { BilanScenario, Ecart, verifierScenario } from '../../engine/verification';
import { deuxDecimales, effetVisible } from '../../demo/textes-console';
import { Icone } from '../../ui/icone/icone';
import { Logo } from '../../ui/logo/logo';
import {
  BrouillonRegle,
  ConditionSaisie,
  VARIABLES_FORMULAIRE,
  brouillonBibliotheque,
  brouillonVide,
  genreValeur,
  nouvelleCle,
  PLAGE_PAR_DEFAUT,
  operateursPour,
  regleDuBrouillon,
  valeurParDefaut,
} from './formulaire-regle';

/** Scénarios proposés au test : S1 (mobile, trajet) et S2 (PC, bibliothèque). */
export const SCENARIOS_TEST = ['S1', 'S2'] as const;
export type ScenarioTest = (typeof SCENARIOS_TEST)[number];

const LIBELLES_ACTIVITES: Record<TypeActivite, string> = {
  annales: 'annales',
  qcm: 'QCM',
  flashcards: 'flashcards',
  audio: 'audio',
  resume: 'résumé',
};

const LIBELLES_INITIATIVE_COURTS: Record<Initiative, string> = { systeme: 'Système', mixte: 'Mixte', utilisateur: 'Utilisateur' };

const LIBELLES_CHAMPS: Record<string, string> = {
  declenchees: 'règles déclenchées',
  terminees: 'règles terminées',
  affichageSur: 'affichage sûr',
  proposition: 'proposition',
  affichageProposition: 'affichage de la proposition',
  mode: 'mode',
  son: 'son',
  horsLigne: 'hors ligne',
  economie: 'économie',
  seanceCourte: 'séance courte',
  miseEnPage: 'mise en page',
  badgeExamen: 'badge examen',
  recommandee: 'activité recommandée',
  alternative: 'alternative',
  exclues: 'activités exclues',
};

const majuscule = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * « règles déclenchées : attendu R1, obtenu aucune » ; `titre` remplace un identifiant d'activité par son titre
 * (« flashcards-ch11 » → « Flashcards · adaptation dynamique »).
 */
export function texteEcart(e: Ecart, titre: (id: string) => string = (id) => id): string {
  const activites = ['recommandee', 'alternative', 'exclues'].includes(e.champ);
  const un = (v: unknown) => (activites && typeof v === 'string' ? titre(v) : String(v));
  const valeur = (v: unknown): string => {
    if (Array.isArray(v)) return v.length ? v.map(un).join(', ') : 'aucune';
    if (v === null || v === undefined || v === '') return 'aucune';
    if (typeof v === 'boolean') return v ? 'oui' : 'non';
    return un(v);
  };
  const score = /^(score|raison) (.+)$/.exec(e.champ);
  const champ = score ? `${score[1]} de ${titre(score[2])}` : (LIBELLES_CHAMPS[e.champ] ?? e.champ);
  return `${champ} : attendu ${valeur(e.attendu)}, obtenu ${valeur(e.obtenu)}`;
}

interface ResultatTest {
  scenario: ScenarioTest;
  nom: string;
  bilan: BilanScenario;
  /** Règle du brouillon incluse dans le test (null : brouillon incomplet, règles en vigueur seules). */
  brouillon: { id: string; analyse: AnalyseRegle; autres: string } | null;
  /** Brouillon au moment du test, pour signaler qu'il a changé depuis. */
  signature: string;
}

interface Message {
  texte: string;
  erreur: boolean;
}

@Component({
  selector: 'app-admin-regles',
  imports: [Icone, Logo],
  templateUrl: './admin-regles.html',
  styleUrl: './admin-regles.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-mode': 'standard' },
})
export class AdminRegles implements OnInit {
  private readonly chargeur = inject(ChargeurDonnees);
  protected readonly locales = inject(ReglesLocales);
  private readonly document = inject(DOCUMENT);

  protected readonly scenariosTest = SCENARIOS_TEST;
  protected readonly evenements = EVENEMENTS;
  protected readonly actions = ACTIONS;
  protected readonly initiatives = INITIATIVES;
  protected readonly typesAdaptation = TYPES_ADAPTATION;
  protected readonly typesActivite = TYPES_ACTIVITE;
  protected readonly variables = VARIABLES_FORMULAIRE;
  protected readonly lieux = LIEUX;
  protected readonly reseaux = RESEAUX;
  protected readonly genreValeur = genreValeur;
  protected readonly operateursPour = operateursPour;
  protected readonly libelles = {
    evenement: (e: Evenement) => majuscule(LIBELLES_EVENEMENTS[e]),
    action: (a: Action) => majuscule(LIBELLES_ACTIONS[a]),
    initiative: (i: Initiative) => LIBELLES_INITIATIVE_COURTS[i],
    type: (t: TypeAdaptation) => majuscule(LIBELLES_TYPES_ADAPTATION[t]),
    activite: (t: TypeActivite) => LIBELLES_ACTIVITES[t],
    variable: (v: Variable) => LIBELLES_VARIABLES[v].nom,
    unite: (v: Variable) => LIBELLES_VARIABLES[v].unite ?? '',
    operateur: (o: Operateur) => SYMBOLES_OPERATEURS[o],
    lieu: (l: (typeof LIEUX)[number]) => LIBELLES_LIEUX[l],
    reseau: (r: (typeof RESEAUX)[number]) => LIBELLES_RESEAUX[r],
  };

  private readonly champNom = viewChild<ElementRef<HTMLInputElement>>('champNom');

  protected readonly erreurChargement = signal<string | null>(null);
  protected readonly message = signal<Message | null>(null);
  /** « Revenir aux règles d'origine » attend sa confirmation. */
  protected readonly confirmationRetour = signal(false);
  protected readonly brouillon = signal<BrouillonRegle>(brouillonVide());
  /** Les erreurs du formulaire s'affichent après un premier essai (Enregistrer ou Tester). */
  protected readonly essaye = signal(false);
  protected readonly test = signal<ResultatTest | null>(null);
  protected readonly testEnCours = signal(false);

  private catalogue: CatalogueActivites | null = null;
  private readonly titreActivite = (id: string) => this.catalogue?.activites.find((a) => a.id === id)?.titre ?? id;
  private references: ReferenceScenario[] = [];
  private readonly scenarios = new Map<string, Scenario>();

  protected readonly regles = computed(() => this.locales.regles()?.regles ?? []);
  protected readonly total = computed(() => this.regles().length);
  protected readonly actives = computed(() => this.regles().filter((r) => r.active).length);
  protected readonly seuil = computed(() => deuxDecimales(this.locales.regles()?.seuilConfiance ?? 0.6));

  /** Lignes du tableau, dans l'ordre de rules.json. */
  protected readonly lignes = computed(() => {
    const ajoutees = this.locales.ajoutees();
    return this.regles().map((r) => ({
      regle: r,
      id: r.id,
      nom: r.nom,
      active: r.active,
      ajoutee: ajoutees.includes(r.id),
      evenement: majuscule(LIBELLES_EVENEMENTS[r.evenement]),
      condition: texteConditions(r),
      action: effetVisible(r, null),
      type: texteTypesAdaptation(r),
      initiative: r.initiative,
      initiativeTexte: LIBELLES_INITIATIVE_COURTS[r.initiative],
      ...this.poids(r),
    }));
  });

  /** « R1 utilise une hystérésis : sortie si vitesse < 5 km/h pendant 2 min. » */
  protected readonly hysteresis = computed(() =>
    this.regles()
      .filter((r) => r.sortie)
      .map((r) => `${r.id} utilise une hystérésis : sortie si ${r.sortie!.conditions.map(texteCondition).join(' et ')} pendant ${texteDuree(r.sortie!.pendantS)}.`),
  );

  protected readonly idBrouillon = computed(() => {
    const fichier = this.locales.regles();
    return fichier ? prochainId(fichier) : 'R?';
  });
  protected readonly resultatBrouillon = computed(() => regleDuBrouillon(this.brouillon(), this.idBrouillon()));
  protected readonly erreursVisibles = computed(() => (this.essaye() ? this.resultatBrouillon().erreurs : []));
  protected readonly apercu = computed(() => {
    const b = this.brouillon();
    const regle = this.resultatBrouillon().regle;
    return regle ? texteRegle(regle) : texteRegle({ conditions: [], action: b.action });
  });

  protected readonly dernierTest = computed(() => {
    const t = this.test();
    return t ? { scenario: t.scenario, resume: `${t.bilan.conformes} / ${t.bilan.total}`, conforme: t.bilan.conformes === t.bilan.total } : null;
  });
  protected readonly brouillonChangeDepuisTest = computed(() => {
    const t = this.test();
    return !!t && t.signature !== this.signature();
  });
  /** États visibles non conformes du dernier test, avec leurs écarts. */
  protected readonly ecartsTest = computed(() =>
    (this.test()?.bilan.resultats ?? [])
      .filter((r) => r.visible && !r.conforme)
      .map((r) => ({ heure: r.heure.slice(0, 5), libelle: r.libelle, ecarts: r.ecarts.map((e) => texteEcart(e, this.titreActivite)) })),
  );

  constructor() {
    // Règles changées (interrupteur, import, nouvelle règle, autre onglet) : le dernier test est refait.
    effect(() => {
      this.locales.regles();
      untracked(() => {
        const t = this.test();
        if (t) void this.tester(t.scenario);
      });
    });
  }

  async ngOnInit(): Promise<void> {
    try {
      const [fichier, catalogue, references] = await Promise.all([
        this.locales.charger(),
        this.chargeur.catalogue(),
        this.chargeur.listeScenarios(),
      ]);
      this.catalogue = catalogue;
      this.references = references;
      if (!fichier.regles.some((r) => r.nom === 'Mode bibliothèque')) this.brouillon.set(brouillonBibliotheque());
    } catch (e) {
      this.erreurChargement.set(`Impossible de charger les règles : ${texteErreur(e)}`);
    }
  }

  // --- Tableau ---

  protected basculer(id: string): void {
    this.locales.basculer(id);
    const r = this.regles().find((x) => x.id === id);
    if (r) this.message.set({ texte: `${r.id} « ${r.nom} » ${r.active ? 'activée' : 'désactivée'} : appliqué dans /demo et /app.`, erreur: false });
  }

  protected supprimer(r: RegleEca): void {
    this.locales.supprimer(r.id);
    this.message.set({ texte: `${r.id} « ${r.nom} » supprimée.`, erreur: false });
    if (!this.regles().some((x) => x.nom === 'Mode bibliothèque') && !this.brouillon().nom) this.brouillon.set(brouillonBibliotheque());
  }

  // --- Import, export, retour à l'origine ---

  protected async importer(evenement: Event): Promise<void> {
    const champ = evenement.target as HTMLInputElement;
    const fichier = champ.files?.[0];
    champ.value = '';
    if (!fichier) return;
    try {
      const regles = this.locales.importer(await lireTexte(fichier));
      const actives = regles.regles.filter((r) => r.active).length;
      this.message.set({ texte: `${fichier.name} importé : ${regles.regles.length} règles, ${actives} actives.`, erreur: false });
    } catch (e) {
      this.message.set({ texte: `Fichier refusé, règles inchangées : ${texteErreur(e)}`, erreur: true });
    }
  }

  protected exporter(): void {
    const texte = this.locales.exporter();
    const vue = this.document.defaultView;
    if (vue?.URL?.createObjectURL) {
      const url = vue.URL.createObjectURL(new Blob([texte], { type: 'application/json' }));
      const lien = this.document.createElement('a');
      lien.href = url;
      lien.download = 'rules.json';
      lien.click();
      vue.setTimeout(() => vue.URL.revokeObjectURL(url), 0);
    }
    this.message.set({
      texte: `rules.json exporté (${this.total()} règles). Pour le rendre définitif, remplacez public/data/rules.json.`,
      erreur: false,
    });
  }

  protected revenirAOrigine(): void {
    this.locales.revenirAOrigine();
    this.confirmationRetour.set(false);
    this.message.set({ texte: "Règles d'origine rétablies (rules.json).", erreur: false });
    if (!this.regles().some((r) => r.nom === 'Mode bibliothèque') && !this.brouillon().nom.trim()) this.brouillon.set(brouillonBibliotheque());
  }

  // --- Formulaire ---

  protected nouvelle(): void {
    const champ = this.champNom()?.nativeElement;
    champ?.scrollIntoView({ block: 'center' });
    champ?.focus();
  }

  protected modifier(changement: Partial<BrouillonRegle>): void {
    this.brouillon.update((b) => ({ ...b, ...changement }));
  }

  protected modifierCondition(cle: number, changement: Partial<ConditionSaisie>): void {
    this.brouillon.update((b) => ({
      ...b,
      conditions: b.conditions.map((c) => {
        if (c.cle !== cle) return c;
        const suite = { ...c, ...changement };
        if (changement.variable && changement.variable !== c.variable) {
          suite.valeur = valeurParDefaut(changement.variable);
          if (!operateursPour(changement.variable).includes(suite.operateur)) suite.operateur = '=';
        }
        // Plage horaire : deux heures « 22:00-06:00 » ; en la quittant, on garde l'heure de début.
        if (changement.operateur === 'entre' && c.operateur !== 'entre') suite.valeur = PLAGE_PAR_DEFAUT;
        else if (changement.operateur && changement.operateur !== 'entre' && c.operateur === 'entre') suite.valeur = c.valeur.split('-')[0];
        return suite;
      }),
    }));
  }

  protected ajouterCondition(): void {
    this.brouillon.update((b) => ({
      ...b,
      conditions: [...b.conditions, { cle: nouvelleCle(), variable: 'bruitDb', operateur: '<=', valeur: '' }],
    }));
  }

  protected retirerCondition(cle: number): void {
    this.brouillon.update((b) => ({ ...b, conditions: b.conditions.filter((c) => c.cle !== cle) }));
  }

  protected basculerType(type: TypeAdaptation): void {
    this.brouillon.update((b) => ({
      ...b,
      types: b.types.includes(type) ? b.types.filter((t) => t !== type) : TYPES_ADAPTATION.filter((t) => t === type || b.types.includes(t)),
    }));
  }

  protected enregistrer(evenement?: Event): void {
    evenement?.preventDefault();
    this.essaye.set(true);
    const { regle } = this.resultatBrouillon();
    if (!regle) return;
    try {
      this.locales.ajouter(regle);
    } catch (e) {
      this.message.set({ texte: texteErreur(e), erreur: true });
      return;
    }
    this.message.set({ texte: `${regle.id} « ${regle.nom} » enregistrée et active : elle s'applique dans /demo et /app.`, erreur: false });
    this.brouillon.set(brouillonVide());
    this.essaye.set(false);
  }

  /** Rejoue le scénario avec les règles en vigueur et le brouillon (s'il est complet), puis compare aux états attendus. */
  async tester(id: ScenarioTest): Promise<void> {
    this.essaye.set(true);
    const fichier = this.locales.regles();
    const catalogue = this.catalogue;
    const ref = this.references.find((r) => r.id === id);
    if (!fichier || !catalogue || !ref) return;
    this.testEnCours.set(true);
    try {
      let scenario = this.scenarios.get(id);
      if (!scenario) {
        scenario = await this.chargeur.scenario(ref.fichier);
        this.scenarios.set(id, scenario);
      }
      const regle = this.resultatBrouillon().regle;
      const avecBrouillon = regle ? { ...fichier, regles: [...fichier.regles, regle] } : fichier;
      const nonPrevues = [...this.locales.ajoutees(), ...(regle ? [regle.id] : [])];
      const bilan = verifierScenario(scenario, avecBrouillon, catalogue, { reglesNonPrevues: nonPrevues });
      this.test.set({
        scenario: id,
        nom: ref.nom,
        bilan,
        brouillon: regle
          ? {
              id: regle.id,
              analyse: analyserRegle(scenario, avecBrouillon, catalogue, regle.id),
              autres: plageIds(fichier.regles.filter((r) => r.active).map((r) => r.id)),
            }
          : null,
        signature: this.signature(),
      });
    } catch (e) {
      this.message.set({ texte: `Test impossible : ${texteErreur(e)}`, erreur: true });
    } finally {
      this.testEnCours.set(false);
    }
  }

  /** « déclenchée 1 fois (14:00), aucun conflit avec R1–R7 » */
  protected phraseAnalyse(b: NonNullable<ResultatTest['brouillon']>, scenario: string): string {
    const { declenchements, conflits } = b.analyse;
    const fois = declenchements.length
      ? `déclenchée ${declenchements.length} fois (${declenchements.join(', ')})`
      : `jamais déclenchée sur ${scenario}`;
    const conflit = conflits.length ? `conflit avec ${conflits.join(', ')}` : `aucun conflit avec ${b.autres}`;
    return `${b.id} (brouillon) : ${fois}, ${conflit}.`;
  }

  private signature(): string {
    return JSON.stringify(this.resultatBrouillon().regle);
  }

  private poids(r: RegleEca): { poids: string; cible: string } {
    if (!r.poids.length) return { poids: '—', cible: '' };
    const points = [...new Set(r.poids.map((p) => p.points))];
    return {
      poids: points.map((p) => `${p >= 0 ? '+' : ''}${p}`).join(' / '),
      cible: r.poids.map((p) => LIBELLES_ACTIVITES[p.type]).join(', '),
    };
  }
}

function texteErreur(e: unknown): string {
  return typeof e === 'object' && e !== null && 'message' in e ? String(e.message) : String(e);
}

/** Contenu d'un fichier choisi (File.text, ou FileReader sur un navigateur ancien). */
function lireTexte(fichier: File): Promise<string> {
  if (typeof fichier.text === 'function') return fichier.text();
  return new Promise((resolve, reject) => {
    const lecteur = new FileReader();
    lecteur.onload = () => resolve(String(lecteur.result));
    lecteur.onerror = () => reject(lecteur.error);
    lecteur.readAsText(fichier);
  });
}
