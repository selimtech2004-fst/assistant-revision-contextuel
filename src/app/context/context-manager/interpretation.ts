/** Passage des valeurs brutes aux libellés lisibles (« Bruyant », « En déplacement »…). */

import { Conflit, Seuils, ValeurInterpretee, Variable } from '../../modele';

export interface EntreeEtiquettes {
  details: Record<Variable, ValeurInterpretee>;
  conflits: Conflit[];
  fiable: boolean;
  /** Une règle de mode transport est active (pour distinguer « Arrêt court » de « À l'arrêt »). */
  enTransport: boolean;
}

export function etiqueter(e: EntreeEtiquettes, seuils: Seuils): string[] {
  const d = e.details;
  const v = (variable: Variable) => d[variable].valeur;
  const etiquettes: string[] = [];

  const vitesse = v('vitesseKmh');
  if (typeof vitesse === 'number') {
    if (vitesse > seuils.vitesseDeplacementKmh) etiquettes.push('En déplacement');
    else if (e.enTransport && vitesse < seuils.vitesseArretKmh) etiquettes.push('Arrêt court');
    else if (vitesse === 0) etiquettes.push("À l'arrêt");
    else etiquettes.push('À pied');
  }
  if (
    (d.vitesseKmh.statut === 'estimee' && d.vitesseKmh.source === 'gps') ||
    (d.lieu.statut === 'estimee' && d.lieu.source === 'gps')
  ) {
    etiquettes.push('Position perdue');
  }

  const bruit = v('bruitDb');
  if (d.bruitDb.statut === 'inconnue') etiquettes.push('Bruit inconnu');
  else if (typeof bruit === 'number') {
    if (bruit >= seuils.bruitBruyantDb) etiquettes.push('Bruyant');
    else if (bruit <= seuils.bruitCalmeDb) etiquettes.push('Calme');
    else etiquettes.push('Bruit modéré');
  }

  const batterie = v('batterie');
  if (typeof batterie === 'number' && batterie < seuils.batterieFaible && v('enCharge') === false) {
    etiquettes.push('Énergie faible');
  }
  if (v('reseau') === 'aucun') etiquettes.push('Hors ligne');

  const temps = v('tempsDisponibleMin');
  if (typeof temps === 'number' && temps <= seuils.tempsCourtMin) etiquettes.push('Temps court');

  const examen = v('examenJours');
  if (typeof examen === 'number' && examen <= seuils.examenProcheJours) etiquettes.push('Examen proche');

  const cours = v('minutesAvantCours');
  if (typeof cours === 'number' && cours <= seuils.coursImminentMin) etiquettes.push('Cours imminent');

  if (e.conflits.some((c) => c.variable === 'lieu')) etiquettes.push('Lieu contradictoire');
  if (Object.values(d).some((x) => x.statut === 'corrigee')) etiquettes.push("Confirmé par l'étudiant");
  if (!e.fiable) etiquettes.push('Confiance faible');

  return etiquettes;
}
