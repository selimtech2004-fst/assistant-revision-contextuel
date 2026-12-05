/**
 * Frise « Votre trajet en N adaptations » de l'écran de fin de session (maquette EcranFinSession),
 * construite à partir du déroulement réel (AdaptationService.deroulement) : ce que l'écran a vraiment fait,
 * réponses de l'étudiant comprises (« Plus tard » : pas d'économie ; Annuler : retour au standard).
 */

import { ConfigurationInterface, ModeVisuel } from '../modele';
import { Publication } from '../engine/adaptation/adaptation.service';

export type TonAdaptation = 'transport' | 'soir' | 'standard' | 'economie' | 'hors-ligne' | 'courte';

export interface AdaptationTrajet {
  /** « 08:42 » */
  heure: string;
  /** « TRANSPORT » */
  texte: string;
  ton: TonAdaptation;
}

const MODES: Record<ModeVisuel, [string, TonAdaptation]> = {
  transport: ['TRANSPORT', 'transport'],
  soir: ['SOIR', 'soir'],
  standard: ['STANDARD', 'standard'],
};

/**
 * Chaque changement visible de l'écran après le premier état : mode (transport, soir, retour au standard),
 * économie activée, passage hors ligne, séance courte. Un contexte incertain n'applique aucune adaptation :
 * il est sauté (dans S1, le retour au standard compte à 08:55, pas pendant la question de 08:53).
 */
export function adaptationsDuTrajet(deroulement: readonly Publication[]): AdaptationTrajet[] {
  const liste: AdaptationTrajet[] = [];
  let avant: ConfigurationInterface | null = null;
  for (const p of deroulement) {
    const c = p.etape.configuration;
    if (c.affichageSur) continue;
    if (avant) {
      const heure = p.echantillon.heure.slice(0, 5);
      const ajouter = ([texte, ton]: [string, TonAdaptation]) => liste.push({ heure, texte, ton });
      if (c.mode !== avant.mode) ajouter(MODES[c.mode]);
      if (c.economie && !avant.economie) ajouter(['ÉCONOMIE', 'economie']);
      if (c.horsLigne && !avant.horsLigne) ajouter(['HORS LIGNE', 'hors-ligne']);
      if (c.seanceCourte && !avant.seanceCourte) ajouter(['SÉANCE COURTE', 'courte']);
    }
    avant = c;
  }
  return liste;
}
