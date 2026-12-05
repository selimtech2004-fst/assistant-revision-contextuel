/** Données de test partagées par les fichiers *.spec.ts. */

import reglesJson from '../../public/data/rules.json';
import catalogueJson from '../../public/data/contenus/activites.json';

import {
  CatalogueActivites,
  ContexteBrut,
  Echantillon,
  FichierRegles,
  GROUPE_VARIABLE,
  Mesure,
  RegleEca,
  Scenario,
  Terminal,
  ValeurVariable,
  VariableBrute,
} from '../app/modele';

/** Copies neuves des données réelles (rules.json, activites.json), modifiables sans effet sur les autres tests. */
export const donneesRegles = (): FichierRegles => structuredClone(reglesJson) as unknown as FichierRegles;
export const donneesCatalogue = (): CatalogueActivites => structuredClone(catalogueJson) as unknown as CatalogueActivites;

/** R8 « Mode bibliothèque » de la maquette AdminRegles. */
export const R8: Readonly<RegleEca> = {
  id: 'R8',
  nom: 'Mode bibliothèque',
  active: true,
  evenement: 'lieu-mis-a-jour',
  conditions: [
    { variable: 'lieu', operateur: '=', valeur: 'bibliotheque' },
    { variable: 'bruitDb', operateur: '<=', valeur: 45 },
  ],
  action: 'affichage-complet',
  typesAdaptation: ['presentation'],
  initiative: 'systeme',
  poids: [{ type: 'annales', points: 20 }],
  explication: 'Lieu = bibliothèque et bruit ≤ 45 dB : affichage complet (deux colonnes).',
};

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

export type Modifs = Partial<Record<VariableBrute, ValeurVariable | Partial<Mesure<ValeurVariable>>>>;

/**
 * Relevé de référence (cafétéria, 12:10) modifié en une ligne :
 * `etat('08:42:00', { vitesseKmh: 25, bruitDb: 82, lieu: { valeur: 'bus', source: 'gps' } })`.
 * Une valeur simple remplace la valeur ; un objet remplace les champs donnés (confiance, refus, conflit…).
 */
export function etat(heure: string, modifs: Modifs = {}, options: Partial<Echantillon> = {}): Echantillon {
  const e = echantillon(heure, options.libelle ?? heure, options);
  for (const [variable, modif] of Object.entries(modifs) as [VariableBrute, Modifs[VariableBrute]][]) {
    const groupe = e[GROUPE_VARIABLE[variable]] as unknown as Record<string, Mesure<ValeurVariable>>;
    if (modif !== null && typeof modif === 'object') Object.assign(groupe[variable], modif);
    else groupe[variable].valeur = modif ?? null;
  }
  return e;
}

/** Scénario de test : les états non cachés sont numérotés toutes les 5 s. */
export function scenarioDe(echantillons: Echantillon[], terminal: Terminal = 'mobile'): Scenario {
  let t = 0;
  return {
    id: 'TEST',
    nom: 'Test',
    description: 'Scénario de test',
    appareil: terminal === 'pc' ? { terminal, largeur: 1440, hauteur: 900 } : { terminal, largeur: 390, hauteur: 844 },
    preferences: { audio: true, animations: true },
    intervalleS: 5,
    echantillons: echantillons.map((e) => (e.cachee ? e : { ...e, t: (t++) * 5 })),
  };
}
