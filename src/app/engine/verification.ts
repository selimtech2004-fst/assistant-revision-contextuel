/**
 * Rejoue un scénario dans toute la chaîne (acquisition → contexte → moteur → adaptation), sans minuterie,
 * et compare chaque état à ses attentes (`attendu`). Sert aux tests et au bouton « Tester sur S1 »
 * de l'éditeur de règles (« 8 / 8 états conformes »).
 */

import {
  Attendu,
  AttenduContexte,
  CatalogueActivites,
  ContexteInterprete,
  Echantillon,
  EtapeAssistant,
  FichierRegles,
  Scenario,
} from '../modele';
import { acquerir } from '../context/acquisition/acquisition';
import { GestionnaireContexte } from '../context/context-manager/gestionnaire-contexte';
import { Adaptateur } from './adaptation/adaptateur';

export interface OptionsRejeu {
  /**
   * Réponse simulée de l'étudiant aux propositions (ex. `{ economie: true }` = « Activer »), donnée juste après
   * l'état où elles apparaissent. Sans réponse, la proposition vaut « Plus tard » à l'état suivant.
   */
  reponses?: Partial<Record<'economie' | 'reprise', boolean>>;
}

export interface OptionsVerification extends OptionsRejeu {
  /**
   * Règles absentes du rules.json d'origine (ex. R8 créée dans /admin) : les attentes des scénarios ont été écrites sans
   * elles. Leurs déclenchements et leurs fins sont signalés à part (`nouvelles`) au lieu de compter comme écarts ;
   * leurs effets visibles (mode, mise en page, activité recommandée…) restent vérifiés.
   */
  reglesNonPrevues?: readonly string[];
}

export interface PasAssistant {
  echantillon: Echantillon;
  etape: EtapeAssistant;
}

export interface Ecart {
  champ: string;
  attendu: unknown;
  obtenu: unknown;
}

export interface ResultatEtat {
  heure: string;
  libelle: string;
  visible: boolean;
  conforme: boolean;
  ecarts: Ecart[];
  /** Règles non prévues par le scénario déclenchées à cet instant. */
  nouvelles: string[];
}

export interface BilanScenario {
  scenario: string;
  resultats: ResultatEtat[];
  /** Comptés sur les états visibles de la frise. */
  conformes: number;
  total: number;
  /** Mesures cachées non conformes (elles ne comptent pas dans le total, mais doivent rester à 0). */
  cacheesNonConformes: number;
  /** « 8 / 8 états conformes » */
  resume: string;
}

export function rejouerScenario(
  scenario: Scenario,
  regles: FichierRegles,
  catalogue: CatalogueActivites,
  options: OptionsRejeu = {},
): PasAssistant[] {
  const gestionnaire = new GestionnaireContexte(regles, scenario.appareil);
  const adaptateur = new Adaptateur(regles, catalogue, scenario.preferences);
  return scenario.echantillons.map((echantillon) => {
    if (echantillon.correction) gestionnaire.corriger(echantillon.correction, echantillon.heure);
    const etape = adaptateur.traiter(gestionnaire.traiter(acquerir(echantillon)), echantillon);
    const p = etape.configuration.proposition;
    if (p && (p.type === 'economie' || p.type === 'reprise')) {
      const reponse = options.reponses?.[p.type];
      if (reponse !== undefined) adaptateur.repondre(p.type, reponse);
    }
    return { echantillon, etape };
  });
}

export function verifierScenario(
  scenario: Scenario,
  regles: FichierRegles,
  catalogue: CatalogueActivites,
  options: OptionsVerification = {},
): BilanScenario {
  const nonPrevues = options.reglesNonPrevues ?? [];
  const resultats = rejouerScenario(scenario, regles, catalogue, options).map(({ echantillon, etape }) => {
    const ecarts = echantillon.attendu ? verifierEtape(echantillon.attendu, etape, nonPrevues) : [];
    return {
      heure: echantillon.heure,
      libelle: echantillon.libelle,
      visible: !echantillon.cachee,
      conforme: ecarts.length === 0,
      ecarts,
      nouvelles: etape.decision.declenchees.filter((id) => nonPrevues.includes(id)),
    };
  });
  const visibles = resultats.filter((r) => r.visible);
  const conformes = visibles.filter((r) => r.conforme).length;
  return {
    scenario: scenario.id,
    resultats,
    conformes,
    total: visibles.length,
    cacheesNonConformes: resultats.filter((r) => !r.visible && !r.conforme).length,
    resume: `${conformes} / ${visibles.length} états conformes`,
  };
}

/** Écarts entre une étape et ses attentes ; vide si l'étape est conforme. `nonPrevues` : voir OptionsVerification. */
export function verifierEtape(attendu: Attendu, etape: EtapeAssistant, nonPrevues: readonly string[] = []): Ecart[] {
  const { decision: d, configuration: c } = etape;
  const ecarts: Ecart[] = [];
  const comparer = (champ: string, a: unknown, o: unknown) => {
    if (JSON.stringify(a) !== JSON.stringify(o)) ecarts.push({ champ, attendu: a, obtenu: o });
  };
  const score = (id: string) => d.classement.find((s) => s.activiteId === id);

  const prevues = (ids: readonly string[]) => ids.filter((id) => !nonPrevues.includes(id));
  comparer('declenchees', trie(attendu.declenchees), trie(prevues(d.declenchees)));
  comparer('terminees', trie(attendu.terminees ?? []), trie(prevues(d.terminees)));
  comparer('affichageSur', attendu.affichageSur ?? false, c.affichageSur);
  comparer('proposition', attendu.proposition ?? null, c.proposition?.type ?? null);
  if (attendu.affichageProposition !== undefined) {
    comparer('affichageProposition', attendu.affichageProposition, c.proposition?.affichage ?? null);
  }
  if (attendu.mode !== undefined) comparer('mode', attendu.mode, c.mode);
  if (attendu.son !== undefined) comparer('son', attendu.son, c.son);
  if (attendu.horsLigne !== undefined) comparer('horsLigne', attendu.horsLigne, c.horsLigne);
  if (attendu.economie !== undefined) comparer('economie', attendu.economie, c.economie);
  if (attendu.seanceCourte !== undefined) comparer('seanceCourte', attendu.seanceCourte, c.seanceCourte);
  if (attendu.miseEnPage !== undefined) comparer('miseEnPage', attendu.miseEnPage, c.miseEnPage);
  if (attendu.badgeExamen !== undefined) comparer('badgeExamen', attendu.badgeExamen, c.badgeExamen);
  if (attendu.recommandee !== undefined) comparer('recommandee', attendu.recommandee, c.activiteRecommandee);
  if (attendu.alternative !== undefined) comparer('alternative', attendu.alternative, c.alternative);
  if (attendu.exclues) {
    comparer('exclues', trie(attendu.exclues), trie(d.classement.filter((s) => s.exclue).map((s) => s.activiteId)));
  }
  for (const [id, texte] of Object.entries(attendu.raisons ?? {})) {
    const obtenu = score(id)?.raisonsExclusion.join(' · ') ?? '';
    if (!obtenu.includes(texte)) ecarts.push({ champ: `raison ${id}`, attendu: texte, obtenu });
  }
  for (const [id, points] of Object.entries(attendu.scores ?? {})) comparer(`score ${id}`, points, score(id)?.score);
  if (attendu.contexte) ecarts.push(...ecartsContexte(attendu.contexte, etape.contexte));
  return ecarts;
}

export function ecartsContexte(attendu: AttenduContexte, ctx: ContexteInterprete): Ecart[] {
  const ecarts: Ecart[] = [];
  const comparer = (champ: string, a: unknown, o: unknown) => {
    if (JSON.stringify(a) !== JSON.stringify(o)) ecarts.push({ champ: `contexte.${champ}`, attendu: a, obtenu: o });
  };
  const parStatut = (statut: string) =>
    Object.entries(ctx.details)
      .filter(([v, d]) => d.statut === statut && v !== 'minutesAvantCours')
      .map(([v]) => v);

  if (attendu.fiable !== undefined) comparer('fiable', attendu.fiable, ctx.fiable);
  if (attendu.anomalies) {
    comparer('anomalies', trie(attendu.anomalies), trie(ctx.anomalies.map((x) => `${x.variable}:${x.code}`)));
  }
  if (attendu.estimees) comparer('estimees', attendu.estimees, parStatut('estimee'));
  if (attendu.inconnues) comparer('inconnues', attendu.inconnues, parStatut('inconnue'));
  if (attendu.questions) comparer('questions', attendu.questions, ctx.securite.questions);
  if (attendu.audioInterdit !== undefined) comparer('audioInterdit', attendu.audioInterdit, ctx.securite.audioInterdit);
  for (const [v, val] of Object.entries(attendu.valeurs ?? {})) {
    comparer(`valeurs.${v}`, val, ctx.valeurs[v as keyof typeof ctx.valeurs]);
  }
  for (const [v, conf] of Object.entries(attendu.confiances ?? {})) {
    comparer(`confiances.${v}`, conf, ctx.details[v as keyof typeof ctx.details].confiance);
  }
  return ecarts;
}

function trie(liste: readonly string[]): string[] {
  return [...liste].sort();
}
