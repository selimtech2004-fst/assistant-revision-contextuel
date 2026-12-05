import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

interface TuileMode {
  nom: string;
  mode: 'standard' | 'transport' | 'soir' | 'console';
  economie?: boolean;
  horsLigne?: boolean;
  texte: string;
  mesure: string;
  action: string;
}

/**
 * Page racine provisoire : planche de vérification des polices et des modes.
 * Elle sera remplacée par la console de démo (étape 12).
 */
@Component({
  imports: [RouterOutlet],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  protected readonly modes: TuileMode[] = [
    {
      nom: 'Standard',
      mode: 'standard',
      texte: 'Cahier Seyès, encre bleu Bic.',
      mesure: '35 dB · Wi-Fi · 22 %',
      action: 'Commencer les annales',
    },
    {
      nom: 'Transport',
      mode: 'transport',
      texte: 'Une seule action, gros boutons.',
      mesure: '25 km/h · 82 dB',
      action: 'Commencer',
    },
    {
      nom: 'Économie',
      mode: 'transport',
      economie: true,
      texte: 'Animations coupées : la jauge reste immobile.',
      mesure: 'batterie 19 %',
      action: 'Activer',
    },
    {
      nom: 'Hors ligne',
      mode: 'transport',
      horsLigne: true,
      texte: 'Ce qui demande le réseau est hachuré.',
      mesure: 'réseau aucun',
      action: 'Réessayer',
    },
    {
      nom: 'Soir',
      mode: 'soir',
      texte: 'Écran chaud, relecture sans exercice.',
      mesure: '22:30 · J-1',
      action: 'Lire le résumé',
    },
    {
      nom: 'Console de démo',
      mode: 'console',
      texte: 'Outil du présentateur.',
      mesure: 'confiance 0,92 · seuil 0,60',
      action: 'Lecture',
    },
  ];
}
