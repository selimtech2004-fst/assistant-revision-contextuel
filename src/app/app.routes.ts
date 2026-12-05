import { Routes } from '@angular/router';

/**
 * /demo : console de démonstration (frise, valeurs P/U/E, décision, journal ECA) avec le téléphone à droite.
 * /app (à venir) : l'écran de l'étudiant seul, sans console, branché sur la même chaîne (AdaptationService).
 * L'écran de l'étudiant vit dans ui/ et ne dépend pas de demo/, pour pouvoir être servi seul.
 */
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'demo' },
  {
    path: 'demo',
    title: 'Console de démonstration · Révision·Contexte',
    loadComponent: () => import('./demo/console-demo/console-demo').then((m) => m.ConsoleDemo),
  },
  { path: '**', redirectTo: 'demo' },
];
