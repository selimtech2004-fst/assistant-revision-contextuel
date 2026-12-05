import { Routes } from '@angular/router';

/**
 * /demo : console de démonstration (frise, valeurs P/U/E, décision, journal ECA) avec le téléphone à droite.
 * /app : l'écran de l'étudiant seul, en plein écran, branché sur la même chaîne (AdaptationService)
 * et, par défaut, sur le vrai navigateur (panneau « Contexte » pour le reste, ou un scénario).
 * L'écran de l'étudiant vit dans ui/ et ne dépend pas de demo/, pour pouvoir être servi seul.
 */
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'demo' },
  {
    path: 'demo',
    title: 'Console de démonstration · Révision·Contexte',
    loadComponent: () => import('./demo/console-demo/console-demo').then((m) => m.ConsoleDemo),
  },
  {
    path: 'app',
    title: 'Révision·Contexte',
    loadComponent: () => import('./ui/app-etudiant/app-etudiant').then((m) => m.AppEtudiant),
  },
  { path: '**', redirectTo: 'demo' },
];
