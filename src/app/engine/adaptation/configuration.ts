/**
 * Décision du moteur → configuration d'écran, et contenu de l'écran « Pourquoi ? ».
 * Fonctions pures : mêmes entrées, même écran.
 */

import {
  Action,
  ConfigurationInterface,
  ContexteInterprete,
  Decision,
  Explication,
  FichierRegles,
  LIBELLES_ACTIONS,
  LIBELLES_VARIABLES,
  Preferences,
  Proposition,
  RegleEca,
  ValeurExpliquee,
  Variable,
  VARIABLES_BRUTES,
  texteCondition,
  texteDuree,
  texteValeur,
} from '../../modele';

/** Adaptations fortes que l'étudiant peut annuler. Hors ligne (le réseau ne revient pas) et les propositions se règlent autrement. */
export const ACTIONS_ANNULABLES: readonly Action[] = [
  'mode-transport',
  'couper-son',
  'mode-soir',
  'seance-courte',
  'annales-en-tete',
  'affichage-complet',
];

/** Ordre d'importance des adaptations, pour choisir celle qu'explique « Pourquoi ? ». */
export const PRIORITE: readonly Action[] = [
  'mode-transport',
  'couper-son',
  'mode-soir',
  'sauvegarder-proposer-reprise',
  'contenus-hors-ligne',
  'proposer-economie',
  'seance-courte',
  'annales-en-tete',
  'affichage-complet',
];

export interface EntreeConfiguration {
  regles: FichierRegles;
  contexte: ContexteInterprete;
  decision: Decision;
  preferences: Preferences;
  /** L'étudiant a accepté le mode économie. */
  economie: boolean;
  proposition: Proposition | null;
}

export function regleParId(regles: FichierRegles, id: string): RegleEca {
  const r = regles.regles.find((x) => x.id === id);
  if (!r) throw new Error(`Règle inconnue : « ${id} »`);
  return r;
}

export function configurer(e: EntreeConfiguration): ConfigurationInterface {
  const { regles, contexte: ctx, decision: d } = e;
  const effectives = d.actives.map((id) => regleParId(regles, id));
  // Contexte incertain : aucune adaptation, sauf la contrainte hors ligne (un fait, pas un choix).
  const appliquees = d.bloquee ? [] : effectives;
  const applique = (action: Action) => appliquees.some((r) => r.action === action);

  const mode = applique('mode-transport') ? 'transport' : applique('mode-soir') ? 'soir' : 'standard';
  const economie = e.economie && effectives.some((r) => r.action === 'proposer-economie');
  const examen = ctx.valeurs.examenJours;
  // R2 refusée (« Plus tard ») ne change rien à l'écran : ce n'est pas elle que « Pourquoi ? » doit expliquer.
  const sansEffet = effectives
    .filter((r) => r.action === 'proposer-economie' && !economie && e.proposition?.regle !== r.id)
    .map((r) => r.id);

  return {
    mode,
    economie,
    horsLigne: effectives.some((r) => r.action === 'contenus-hors-ligne'),
    affichageSur: d.bloquee,
    // Le son ne dépend plus du trajet : R1b (bruit) le coupe, R1 (déplacement) non (train calme, casque).
    son: e.preferences.audio && !ctx.securite.audioInterdit && !applique('couper-son') && !economie,
    // Ordinateur : deux colonnes, aussi en déplacement (dans le train, l'écran transport met l'action à gauche et le
    // contexte à droite). Téléphone et tablette : une colonne ; l'affichage complet (R8) ne vaut pas en transport.
    miseEnPage:
      ctx.terminal === 'pc' || (mode !== 'transport' && applique('affichage-complet')) ? 'deux-colonnes' : 'une-colonne',
    terminal: ctx.terminal,
    activiteRecommandee: d.recommandee,
    alternative: d.alternative,
    badgeExamen: applique('annales-en-tete') && typeof examen === 'number' ? `J-${examen}` : null,
    seanceCourte: applique('seance-courte'),
    proposition: e.proposition,
    annulables: appliquees.filter((r) => ACTIONS_ANNULABLES.includes(r.action)).map((r) => r.id),
    pourquoi: pourquoi(regles, ctx, d, sansEffet),
  };
}

/**
 * L'explication principale : contexte incertain, sinon la règle la plus récente et la plus forte
 * parmi celles qui ont un effet visible (`sansEffet` : règles actives sans effet à l'écran).
 */
export function pourquoi(
  regles: FichierRegles,
  ctx: ContexteInterprete,
  d: Decision,
  sansEffet: readonly string[] = [],
): Explication {
  if (d.bloquee) return expliquerIncertitude(regles, ctx, d);
  const rang = (r: RegleEca) => PRIORITE.indexOf(r.action);
  const effectives = d.actives.filter((id) => !sansEffet.includes(id)).map((id) => regleParId(regles, id));
  const recentes = effectives.filter((r) => d.declenchees.includes(r.id));
  const choix = [...(recentes.length ? recentes : effectives)].sort((a, b) => rang(a) - rang(b))[0];
  return choix ? expliquer(regles, choix.id, ctx, d) : expliquerClassement(ctx, d);
}

/** « Pourquoi ? » pour une règle : conditions, valeurs mesurées (source, confiance) et classement. */
export function expliquer(regles: FichierRegles, id: string, ctx: ContexteInterprete, d: Decision): Explication {
  const r = regleParId(regles, id);
  const variables = [...new Set<Variable>([...r.conditions.map((c) => c.variable), 'tempsDisponibleMin'])];
  return {
    regle: r.id,
    titre: r.nom,
    depuis: d.traces.find((t) => t.regle === id)?.depuis ?? null,
    // Entrée sur confirmation de l'étudiant (« Bus ») : c'est lui qui l'a demandée.
    initiative: ctx.maintenus[r.id]?.parEtudiant ? 'utilisateur' : r.initiative,
    typesAdaptation: r.typesAdaptation,
    phrase: r.explication,
    si: r.conditions.map(texteCondition),
    pendant: r.pendantS ? texteDuree(r.pendantS) : null,
    alors: LIBELLES_ACTIONS[r.action],
    valeurs: variables.map((v) => valeurExpliquee(ctx, v)),
    classement: d.classement,
  };
}

function expliquerIncertitude(regles: FichierRegles, ctx: ContexteInterprete, d: Decision): Explication {
  const enCause = new Set(ctx.conflits.map((c) => c.variable));
  const variables = VARIABLES_BRUTES.filter(
    (v) => enCause.has(v) || ctx.details[v].statut === 'inconnue' || ctx.details[v].confiance < regles.seuilConfiance,
  );
  const phrases = [...ctx.conflits.map((c) => c.motif), ...ctx.securite.raisons];
  return {
    regle: null,
    titre: 'Contexte incertain',
    depuis: null,
    initiative: null,
    typesAdaptation: [],
    phrase: majuscule(phrases.join(' ; ')) + '. Plutôt que de deviner, on vous demande.',
    si: [],
    pendant: null,
    alors: 'affichage sûr, sans son, en attendant votre confirmation',
    valeurs: variables.map((v) => valeurExpliquee(ctx, v)),
    classement: d.classement,
  };
}

function expliquerClassement(ctx: ContexteInterprete, d: Decision): Explication {
  return {
    regle: null,
    titre: 'Classement par défaut',
    depuis: null,
    initiative: null,
    typesAdaptation: [],
    phrase: 'Aucune règle active : le classement suit le bonus du terminal et le temps libre.',
    si: [],
    pendant: null,
    alors: null,
    valeurs: [valeurExpliquee(ctx, 'tempsDisponibleMin')],
    classement: d.classement,
  };
}

function valeurExpliquee(ctx: ContexteInterprete, v: Variable): ValeurExpliquee {
  const d = ctx.details[v];
  return {
    variable: v,
    libelle: majuscule(LIBELLES_VARIABLES[v].nom),
    texte: texteValeur(v, d.valeur),
    valeur: d.valeur,
    source: d.source,
    confiance: d.confiance,
    statut: d.statut,
  };
}

function majuscule(texte: string): string {
  return texte.charAt(0).toUpperCase() + texte.slice(1);
}
