/** Textes courts de la console : conditions chiffrées, conflits, initiatives, effets visibles. */

import {
  Action,
  Anomalie,
  Condition,
  ConfigurationInterface,
  ContexteInterprete,
  Initiative,
  LIBELLES_ACTIONS,
  LIBELLES_SOURCES,
  LIBELLES_VARIABLES,
  Operateur,
  RegleEca,
  SYMBOLES_OPERATEURS,
  TypeAdaptation,
  ValeurVariable,
  nombre,
  texteValeur,
} from '../modele';

const CONTRAIRE: Record<Operateur, Operateur> = { '<': '>=', '<=': '>', '>': '<=', '>=': '<', '=': '!=', '!=': '=' };

/**
 * Condition avec la valeur mesurée : « vitesse 25 > 15 km/h », « réseau = aucun ».
 * `vraie` false : la comparaison contraire, qui explique pourquoi la règle ne part pas (« vitesse 5 ≤ 15 km/h »).
 */
export function conditionChiffree(c: Condition, valeur: ValeurVariable, vraie = true): string {
  const operateur = vraie ? c.operateur : CONTRAIRE[c.operateur];
  const { nom } = LIBELLES_VARIABLES[c.variable];
  const seuil = texteValeur(c.variable, c.valeur);
  if (valeur === null || valeur === undefined) return `${nom} inconnu`;
  if (operateur === '=') return `${nom} = ${seuil}`;
  const mesure = typeof valeur === 'number' ? nombre(Math.round(valeur * 10) / 10) : texteValeur(c.variable, valeur);
  return `${nom} ${mesure} ${SYMBOLES_OPERATEURS[operateur]} ${seuil}`;
}

/** Conditions fausses d'une règle, avec leurs valeurs : « vitesse 5 ≤ 15 km/h · bruit 65 < 70 dB ». */
export function conditionsFausses(regle: RegleEca, ctx: ContexteInterprete, conditions = regle.conditions): string[] {
  return conditions
    .filter((c) => !comparer(ctx.valeurs[c.variable], c.operateur, c.valeur))
    .map((c) => conditionChiffree(c, ctx.valeurs[c.variable], false));
}

function comparer(valeur: ValeurVariable, operateur: Operateur, seuil: Condition['valeur']): boolean {
  if (valeur === null || valeur === undefined) return false;
  switch (operateur) {
    case '=':
      return valeur === seuil;
    case '!=':
      return valeur !== seuil;
    case '<':
      return valeur < seuil;
    case '<=':
      return valeur <= seuil;
    case '>':
      return valeur > seuil;
    case '>=':
      return valeur >= seuil;
  }
}

/** « GPS « campus » ≠ Wi-Fi « maison » », ou le motif du conflit quand les deux lectures portent sur des variables différentes. */
export function texteConflits(ctx: ContexteInterprete): string[] {
  return ctx.conflits.map((c) => {
    const [a, b] = c.lectures;
    if (a && b && a.variable === b.variable) {
      const v = (l: typeof a) => texteValeur(l.variable, l.valeur);
      return `${LIBELLES_SOURCES[a.source]} « ${v(a)} » ≠ ${LIBELLES_SOURCES[b.source]} « ${v(b)} »`;
    }
    return c.motif;
  });
}

/** « confiance 0,42 < 0,60 » */
export function texteConfiance(ctx: ContexteInterprete, seuil: number): string {
  const signe = ctx.confianceGlobale < seuil ? '<' : '≥';
  return `confiance ${deuxDecimales(ctx.confianceGlobale)} ${signe} ${deuxDecimales(seuil)}`;
}

/** 0.6 → « 0,60 » */
export function deuxDecimales(x: number): string {
  return x.toFixed(2).replace('.', ',');
}

export const INITIATIVES_COURTES: Record<Initiative, string> = {
  systeme: 'Système',
  mixte: 'Mixte',
  utilisateur: 'Utilisateur',
};

const TYPES: Record<TypeAdaptation, string> = {
  presentation: 'présentation',
  interaction: 'interaction',
  contenu: 'contenu',
  fonctionnalite: 'fonctionnalité',
};

/** « Présentation + interaction » */
export function texteTypes(types: readonly TypeAdaptation[]): string {
  const texte = types.map((t) => TYPES[t]).join(' + ');
  return texte ? texte[0].toUpperCase() + texte.slice(1) : '—';
}

/** Ce que l'étudiant voit changer quand la règle s'applique. */
const EFFETS: Record<Action, string> = {
  'mode-transport': 'Une colonne, très gros boutons, flashcards texte, son coupé',
  'proposer-economie': "Proposer le mode économie : l'étudiant accepte ou refuse",
  'contenus-hors-ligne': 'Seulement les contenus téléchargés ; le reste est hachuré',
  'seance-courte': 'Séance courte de 10 cartes',
  'annales-en-tete': 'Annales recommandées en tête, badge J-n',
  'sauvegarder-proposer-reprise': 'Sauvegarder la progression et proposer de reprendre plus tard',
  'mode-soir': "Fond sombre et ambré, relecture calme : résumés plutôt qu'annales",
  'affichage-complet': 'Deux colonnes : activité et détails côte à côte',
};

export function effetVisible(regle: RegleEca, configuration: ConfigurationInterface | null): string {
  const effet = EFFETS[regle.action];
  return configuration?.badgeExamen ? effet.replace('J-n', configuration.badgeExamen) : effet;
}

/** « Sortie du mode transport », « Fin de « Hors ligne » ». */
export function titreSortie(regle: RegleEca): string {
  return regle.action.startsWith('mode-') ? `Sortie du ${LIBELLES_ACTIONS[regle.action]}` : `Fin de « ${regle.nom} »`;
}

/** « vitesse > 15 km/h ∧ bruit ≥ 70 dB » */
export function conjonction(textes: readonly string[]): string {
  return textes.join(' ∧ ');
}

export const TITRES_ANOMALIE: Record<Anomalie['code'], string> = {
  'hors-plage': 'Valeur rejetée',
  'capteur-muet': 'Capteur muet',
  refus: 'Permission refusée',
  contradiction: 'Contradiction',
};

/** « 08:42 », ou « 08:41:30 » pour une mesure cachée entre deux minutes. */
export function heureCourte(heure: string): string {
  return heure.endsWith(':00') ? heure.slice(0, 5) : heure;
}
