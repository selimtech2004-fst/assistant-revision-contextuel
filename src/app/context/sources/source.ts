/** Ce que toute source de contexte (scénario ou curseurs manuels) envoie à la chaîne de traitement. */

import { Appareil, Echantillon, Preferences } from '../../modele';

export type EvenementSource =
  /** Nouveau départ : oublier l'historique et les états maintenus. */
  | { type: 'reinitialisation'; appareil: Appareil; preferences: Preferences }
  /** Un relevé de tous les capteurs à une heure simulée. */
  | { type: 'echantillon'; echantillon: Echantillon };

export type Auditeur = (evenement: EvenementSource) => void;

export interface SourceContexte {
  /** Renvoie la fonction de désabonnement. */
  abonner(auditeur: Auditeur): () => void;
}

/** Liste d'auditeurs, partagée par les sources. */
export class Diffuseur {
  private readonly auditeurs = new Set<Auditeur>();

  abonner(auditeur: Auditeur): () => void {
    this.auditeurs.add(auditeur);
    return () => this.auditeurs.delete(auditeur);
  }

  emettre(evenement: EvenementSource): void {
    for (const auditeur of [...this.auditeurs]) auditeur(evenement);
  }
}
