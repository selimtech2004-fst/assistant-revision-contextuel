/** Données de test partagées par les fichiers *.spec.ts. */

import { ContexteBrut, Echantillon, Scenario } from '../app/modele';

/** Relevé de référence : cafétéria à 12:10, tout fonctionne. Les modifications écrasent les mesures données. */
export function releve(heure = '12:10:00', modifs: (r: ContexteBrut) => void = () => undefined): ContexteBrut {
  const r: ContexteBrut = {
    heure,
    plateforme: {
      batterie: { valeur: 70, source: 'systeme', confiance: 1 },
      enCharge: { valeur: false, source: 'systeme', confiance: 1 },
      reseau: { valeur: 'wifi', source: 'systeme', confiance: 1 },
    },
    utilisateur: {
      tempsDisponibleMin: { valeur: 45, source: 'agenda', confiance: 1 },
      examenJours: { valeur: 5, source: 'agenda', confiance: 1 },
      prochainCours: { valeur: '14:00', source: 'agenda', confiance: 1 },
    },
    environnement: {
      lieu: { valeur: 'cafeteria', source: 'wifi', confiance: 0.95 },
      bruitDb: { valeur: 75, source: 'micro', confiance: 0.9 },
      vitesseKmh: { valeur: 0, source: 'gps', confiance: 0.9 },
    },
  };
  modifs(r);
  return r;
}

export function echantillon(heure: string, libelle: string, options: Partial<Echantillon> = {}): Echantillon {
  return { ...releve(heure), libelle, ...options };
}

/** Petit scénario de 3 états visibles et 1 mesure cachée, pour tester le lecteur. */
export function scenarioCourt(): Scenario {
  return {
    id: 'T1',
    nom: 'Test',
    description: 'Scénario de test',
    appareil: { terminal: 'mobile', largeur: 390, hauteur: 844 },
    preferences: { audio: true, animations: true },
    intervalleS: 5,
    echantillons: [
      echantillon('10:00:00', 'A', { t: 0 }),
      echantillon('10:00:30', 'caché', { cachee: true, note: 'mesure cachée' }),
      echantillon('10:01:00', 'B', { t: 5 }),
      echantillon('10:02:00', 'C', { t: 10 }),
    ],
  };
}
