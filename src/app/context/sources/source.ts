/** Ce que toute source de contexte (scénario ou curseurs manuels) envoie à la chaîne de traitement. */

import { Appareil, Echantillon, Lieu, Preferences } from '../../modele';

export type EvenementSource =
  /** Nouveau départ : oublier l'historique et les états maintenus. */
  | { type: 'reinitialisation'; appareil: Appareil; preferences: Preferences }
  /** Un relevé de tous les capteurs à une heure simulée. */
  | { type: 'echantillon'; echantillon: Echantillon }
  /** Lecture de /demo : l'horloge a passé une minute entre deux états, sans nouvelle mesure des capteurs. */
  | { type: 'heure'; heure: string };

export type Auditeur = (evenement: EvenementSource) => void;

export interface SourceContexte {
  /** Source en temps réel (/app, un relevé par seconde) : les relevés sans changement sont resserrés dans l'historique. */
  readonly tempsReel?: boolean;
  /** Heure de la source (simulée, accélérée) : l'horloge de toute l'application tant qu'elle est branchée. */
  maintenant?(aujourdhui?: Date): Date;
  /** Renvoie la fonction de désabonnement. */
  abonner(auditeur: Auditeur): () => void;
  /** Suspend la lecture jusqu'à la réponse de l'étudiant (le lecteur de scénario sait le faire, pas les curseurs). */
  mettreEnAttente?(message: string): void;
  /** L'étudiant a répondu : la lecture reprend si elle était en cours. */
  reprendre?(): void;
  /**
   * L'étudiant a corrigé le contexte (« Où êtes-vous ? », « Lieu bruyant ? ») : une source réglée à la main
   * (panneau de /app) garde ses réponses. Un scénario, lui, suit sa frise.
   */
  retenirCorrection?(valeurs: { lieu?: Lieu; bruitDb?: number }): void;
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
