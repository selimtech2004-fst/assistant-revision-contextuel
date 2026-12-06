/** Évaluation des conditions des règles ECA sur des valeurs de contexte. Réutilisée par le moteur de règles. */

import { Condition, ValeurVariable, Variable } from '../../modele';
import { enSecondes } from '../horloge';

/** Une valeur inconnue (null) rend la condition fausse : on n'adapte pas sur une supposition. */
export function evaluerCondition(condition: Condition, valeurs: Record<Variable, ValeurVariable>): boolean {
  let gauche: ValeurVariable = valeurs[condition.variable];
  let droite: ValeurVariable = condition.valeur;
  if (gauche === null || gauche === undefined) return false;

  if (condition.operateur === 'entre') return dansPlage(gauche, droite);

  if (condition.variable === 'heure') {
    gauche = enSecondes(String(gauche));
    droite = enSecondes(String(droite));
    if (Number.isNaN(gauche) || Number.isNaN(droite)) return false;
  }

  switch (condition.operateur) {
    case '=':
      return gauche === droite;
    case '!=':
      return gauche !== droite;
  }

  if (typeof gauche !== 'number' || typeof droite !== 'number') return false;
  switch (condition.operateur) {
    case '<':
      return gauche < droite;
    case '<=':
      return gauche <= droite;
    case '>':
      return gauche > droite;
    case '>=':
      return gauche >= droite;
    default:
      return false;
  }
}

/**
 * Plage horaire « 22:00-06:00 » : début compris, fin exclue. Si la fin précède le début, la plage passe minuit
 * (22:00 ≤ heure ou heure < 06:00).
 */
export function dansPlage(heure: ValeurVariable, plage: ValeurVariable): boolean {
  const [a, b] = String(plage).split('-').map(enSecondes);
  const h = enSecondes(String(heure));
  if ([a, b, h].some((x) => x === undefined || Number.isNaN(x))) return false;
  return a <= b ? a <= h && h < b : h >= a || h < b;
}

/** Toutes les conditions doivent être vraies (ET). Une liste vide est fausse. */
export function evaluerConditions(conditions: Condition[], valeurs: Record<Variable, ValeurVariable>): boolean {
  return conditions.length > 0 && conditions.every((c) => evaluerCondition(c, valeurs));
}
