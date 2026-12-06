/**
 * Couche « dépôt » : lire, ajouter, modifier et supprimer les données de l'étudiant, sans serveur.
 *
 * Le reste de l'application ne connaît que `Depot` (cette classe abstraite, jeton d'injection) et ses collections.
 * Aujourd'hui : `DepotStockage` sur IndexedDB (/app, /admin) ou en mémoire (/demo, tests, navigateur sans IndexedDB).
 * Demain : une classe `DepotApi` qui implémente la même interface avec fetch, fournie à la place de celle-ci
 * (fournisseurs.ts), sans toucher aux écrans ni aux services.
 *
 * Toutes les méthodes sont asynchrones (IndexedDB l'est, une API aussi). Une collection est initialisée au premier
 * accès : flashcards et règles depuis les JSON de public/data, profil, lieux et brouillon depuis l'ancienne version
 * (localStorage), une seule fois.
 */

import { Injectable } from '@angular/core';

import type {
  CarteEnregistree,
  EtatCarte,
  LieuEnregistreDepot,
  Parametre,
  ProfilEnregistre,
  RegleEnregistree,
  ResultatAnnales,
  ResultatQcm,
  SessionRevision,
} from '../modele';
import type { Collection, EspaceDonnees, Sauvegarde } from './contrat';
import { depotDuNavigateur } from './fournisseurs';

export * from './contrat';

@Injectable({ providedIn: 'root', useFactory: () => depotDuNavigateur() })
export abstract class Depot {
  /** Vrai : les données restent d'une visite à l'autre (IndexedDB). Faux : en mémoire, perdues à la fermeture. */
  abstract readonly persistant: boolean;
  abstract readonly espace: EspaceDonnees;

  abstract readonly profils: Collection<ProfilEnregistre>;
  abstract readonly flashcards: Collection<CarteEnregistree>;
  abstract readonly etatsCartes: Collection<EtatCarte>;
  abstract readonly resultatsQcm: Collection<ResultatQcm>;
  abstract readonly resultatsAnnales: Collection<ResultatAnnales>;
  abstract readonly sessions: Collection<SessionRevision>;
  abstract readonly lieux: Collection<LieuEnregistreDepot>;
  abstract readonly regles: Collection<RegleEnregistree>;
  abstract readonly parametres: Collection<Parametre>;

  /** Ouvre la base (une seule fois) ; rejette avec ErreurDepot « indisponible » si le navigateur la refuse. */
  abstract ouvrir(): Promise<void>;
  /** Toutes les collections (initialisées au besoin), prêtes à écrire dans un fichier. */
  abstract exporter(): Promise<Sauvegarde>;
  /** Remplace toutes les données par celles d'une sauvegarde déjà validée (validerSauvegarde), d'un seul coup. */
  abstract importer(sauvegarde: Sauvegarde): Promise<void>;
  /** Efface tout : au prochain accès, les collections repartent des JSON de public/data. */
  abstract effacerTout(): Promise<void>;
}
