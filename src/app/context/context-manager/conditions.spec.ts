import { Condition, ValeurVariable, Variable } from '../../modele';
import { evaluerCondition, evaluerConditions } from './conditions';

const valeurs = {
  vitesseKmh: 25,
  bruitDb: 82,
  lieu: 'maison',
  heure: '22:30:00',
  batterie: 19,
  enCharge: false,
  reseau: 'aucun',
  tempsDisponibleMin: 18,
  examenJours: 3,
  minutesAvantCours: null,
  prochainCours: null,
} as Record<Variable, ValeurVariable>;

const c = (variable: Variable, operateur: Condition['operateur'], valeur: Condition['valeur']): Condition => ({
  variable,
  operateur,
  valeur,
});

describe('conditions des règles', () => {
  it.each([
    [c('vitesseKmh', '>', 15), true],
    [c('vitesseKmh', '>', 25), false],
    [c('vitesseKmh', '>=', 25), true],
    [c('bruitDb', '<', 70), false],
    [c('bruitDb', '<=', 82), true],
    [c('batterie', '!=', 20), true],
    [c('enCharge', '=', false), true],
    [c('reseau', '=', 'aucun'), true],
    [c('lieu', '!=', 'bus'), true],
  ])('%o → %s', (condition, attendu) => {
    expect(evaluerCondition(condition, valeurs)).toBe(attendu);
  });

  it('compare les heures sur l’horloge (22:30:00 ≥ 22:00, < 23:00)', () => {
    expect(evaluerCondition(c('heure', '>=', '22:00'), valeurs)).toBe(true);
    expect(evaluerCondition(c('heure', '<', '23:00'), valeurs)).toBe(true);
    expect(evaluerCondition(c('heure', '>=', '23:00'), valeurs)).toBe(false);
  });

  it('rend fausse toute condition sur une valeur inconnue', () => {
    expect(evaluerCondition(c('minutesAvantCours', '<=', 3), valeurs)).toBe(false);
    expect(evaluerCondition(c('minutesAvantCours', '!=', 3), valeurs)).toBe(false);
  });

  it('rend fausse une comparaison d’ordre entre textes', () => {
    expect(evaluerCondition(c('lieu', '>', 'bus'), valeurs)).toBe(false);
  });

  it('exige que toutes les conditions soient vraies, et refuse une liste vide', () => {
    expect(evaluerConditions([c('vitesseKmh', '>', 15), c('bruitDb', '>=', 70)], valeurs)).toBe(true);
    expect(evaluerConditions([c('vitesseKmh', '>', 15), c('bruitDb', '>=', 90)], valeurs)).toBe(false);
    expect(evaluerConditions([], valeurs)).toBe(false);
  });
});
