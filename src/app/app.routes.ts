import { Routes } from '@angular/router';

import { FOURNISSEURS_DEMONSTRATION } from './demo/fournisseurs-demo';

/**
 * /demo : console de démonstration (frise, valeurs P/U/E, décision, journal ECA) avec le téléphone à droite ; ses
 * données (cartes, résultats, progression) sont en mémoire, à part de celles de /app (FOURNISSEURS_DEMONSTRATION).
 * /app : l'écran de l'étudiant seul, en plein écran, branché sur la même chaîne (AdaptationService)
 * et, par défaut, sur le vrai navigateur (panneau « Contexte » pour le reste, ou un scénario). Ses données sont dans
 * la base locale du navigateur (IndexedDB, donnees/).
 * /admin : l'éditeur de règles (activer, ajouter, tester sur S1/S2, importer, exporter) ; les règles modifiées
 * sont gardées dans le navigateur et s'appliquent aussitôt dans /demo et /app.
 * L'écran de l'étudiant vit dans ui/ et ne dépend pas de demo/, pour pouvoir être servi seul.
 */
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'demo' },
  {
    path: 'demo',
    title: 'Console de démonstration · Révision·Contexte',
    providers: FOURNISSEURS_DEMONSTRATION,
    loadComponent: () => import('./demo/console-demo/console-demo').then((m) => m.ConsoleDemo),
  },
  {
    path: 'app',
    title: 'Révision·Contexte',
    loadComponent: () => import('./ui/app-etudiant/app-etudiant').then((m) => m.AppEtudiant),
  },
  {
    path: 'admin',
    title: 'Administration des règles · Révision·Contexte',
    loadComponent: () => import('./admin/admin-regles/admin-regles').then((m) => m.AdminRegles),
  },
  { path: '**', redirectTo: 'demo' },
];
