/**
 * Fournisseurs de la route /demo : un dépôt en mémoire (l'étudiant fictif des scénarios, recréé depuis les JSON à
 * chaque ouverture) et ses propres services de suivi, de séance de cartes, de brouillon d'annales, de positions
 * des vidéos, de proposition du matin et de rappels. Les données de
 * /app (IndexedDB) n'entrent pas dans la démonstration, et la démonstration n'écrit rien dedans. Ses contenus
 * (ContenusRevision) restent ceux d'Informatique pervasive, quelle que soit la matière choisie dans /app.
 * Les règles restent partagées avec /admin et /app (ReglesLocales, dépôt du navigateur), comme avant.
 */

import { Provider } from '@angular/core';

import { Depot } from '../donnees/depot';
import { depotDeDemonstration } from '../donnees/fournisseurs';
import { SessionAnnales } from '../ui/annales/session-annales';
import { ContenusRevision } from '../ui/contenus-revision';
import { SeanceFlashcards } from '../ui/flashcards/seance-flashcards';
import { SuiviRevision } from '../ui/suivi/suivi-revision';
import { PositionsVideo } from '../ui/video/positions-video';
import { PrevuMatin } from '../ui/prevu-matin/prevu-matin';
import { Rappels } from '../ui/rappels/rappels.service';

export const FOURNISSEURS_DEMONSTRATION: Provider[] = [
  { provide: Depot, useFactory: depotDeDemonstration },
  ContenusRevision,
  SuiviRevision,
  SeanceFlashcards,
  SessionAnnales,
  PositionsVideo,
  PrevuMatin,
  Rappels,
];
