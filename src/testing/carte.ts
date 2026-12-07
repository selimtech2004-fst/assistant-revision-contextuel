/** Carte de Mes lieux sans Leaflet ni tuiles, pour les tests qui ouvrent Mon profil (jsdom ne dessine rien). */

import { Provider } from '@angular/core';

import { FABRIQUE_CARTE, VueCarte } from '../app/ui/carte-lieux/moteur-carte';

export function fournirFausseCarte(): Provider {
  return {
    provide: FABRIQUE_CARTE,
    useValue: (): Promise<VueCarte> => {
      let centre = { latitude: 0, longitude: 0 };
      return Promise.resolve({
        afficher: () => undefined,
        centrer: (p) => void (centre = { latitude: p.latitude, longitude: p.longitude }),
        cadrer: () => undefined,
        centre: () => centre,
        ajuster: () => undefined,
        detruire: () => undefined,
      });
    },
  };
}
