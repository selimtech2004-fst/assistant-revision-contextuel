/**
 * Événements déduits de deux contextes successifs (le « E » des règles ECA).
 * Les gestes de l'étudiant (appui sur « J'ai peu de temps ») sont fournis à part par l'adaptation.
 */

import { ContexteInterprete, Evenement, Variable } from '../../modele';

/** Capteur → événement « mis à jour », émis quand le capteur a fourni une valeur à cet instant. */
const MISES_A_JOUR: [Variable, Evenement][] = [
  ['vitesseKmh', 'vitesse-mise-a-jour'],
  ['bruitDb', 'bruit-mis-a-jour'],
  ['lieu', 'lieu-mis-a-jour'],
  ['batterie', 'batterie-mise-a-jour'],
];

/**
 * - « X mis à jour » : le capteur a renvoyé une valeur (mesurée ou corrigée), pas une estimation.
 * - « heure mise à jour » : à chaque relevé.
 * - « réseau modifié » : le réseau a changé depuis le relevé précédent (ou premier relevé).
 * L'« ouverture de l'accueil » est ajoutée par le moteur au premier contexte fiable (voir MoteurRegles).
 */
export function deduireEvenements(precedent: ContexteInterprete | null, courant: ContexteInterprete): Evenement[] {
  // Relevé « heure seule » : aucun capteur n'a répondu, seule l'heure a avancé (R6, R7 à la minute près).
  if (courant.horlogeSeule) return ['heure-mise-a-jour'];
  const evenements: Evenement[] = [];
  for (const [variable, evenement] of MISES_A_JOUR) {
    const statut = courant.details[variable].statut;
    if (statut === 'mesuree' || statut === 'corrigee') evenements.push(evenement);
  }
  evenements.push('heure-mise-a-jour');
  if (!precedent || precedent.valeurs.reseau !== courant.valeurs.reseau) evenements.push('reseau-modifie');
  return evenements;
}
