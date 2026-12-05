/**
 * Rejoue un scénario complet dans la chaîne acquisition → gestionnaire de contexte, sans minuterie.
 * Sert aux tests et, plus tard, au bouton « Tester sur S1 » de l'éditeur de règles.
 */

import { ContexteInterprete, Echantillon, FichierRegles, Scenario } from '../modele';
import { acquerir } from './acquisition/acquisition';
import { GestionnaireContexte } from './context-manager/gestionnaire-contexte';

export interface PasRejeu {
  echantillon: Echantillon;
  contexte: ContexteInterprete;
}

export function rejouerContexte(scenario: Scenario, regles: FichierRegles): PasRejeu[] {
  const gestionnaire = new GestionnaireContexte(regles, scenario.appareil);
  return scenario.echantillons.map((echantillon) => {
    if (echantillon.correction) gestionnaire.corriger(echantillon.correction, echantillon.heure);
    return { echantillon, contexte: gestionnaire.traiter(acquerir(echantillon)) };
  });
}
