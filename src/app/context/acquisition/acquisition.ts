/**
 * Acquisition : lit un relevé brut, rejette les valeurs impossibles et calcule la confiance de chaque mesure.
 * Sans mémoire : ce qui dépend du passé (dernier état fiable, durées) est fait par le gestionnaire de contexte.
 */

import {
  Anomalie,
  ContexteBrut,
  GROUPE_VARIABLE,
  LIEUX,
  Lecture,
  Mesure,
  PARAMETRES_CONTEXTE,
  PLAGES,
  RESEAUX,
  Source,
  ValeurVariable,
  VARIABLES_BRUTES,
  VariableBrute,
} from '../../modele';
import { arrondir, enSecondes, estHeure } from '../horloge';

/** valide : utilisable ; hors-plage : rejetée ; muette : capteur sans valeur ; refusee : permission refusée. */
export type StatutMesure = 'valide' | 'hors-plage' | 'muette' | 'refusee';

export interface MesureAcquise {
  /** null si la mesure est rejetée, muette ou refusée. */
  valeur: ValeurVariable;
  source: Source;
  confiance: number;
  statut: StatutMesure;
  /** Lecture d'une autre source qui contredit celle-ci. */
  conflit?: Lecture;
}

export interface ContexteAcquis {
  heure: string;
  secondes: number;
  mesures: Record<VariableBrute, MesureAcquise>;
  anomalies: Anomalie[];
}

/** Variables pour lesquelles null est une vraie réponse (« pas de cours avant demain »). */
const NULL_PERMIS: readonly VariableBrute[] = ['prochainCours'];

const NOMS_SOURCES: Record<Source, string> = {
  systeme: 'le système',
  gps: 'le GPS',
  wifi: 'le Wi-Fi',
  micro: 'le micro',
  agenda: "l'agenda",
  etudiant: "l'étudiant",
};

export function nomSource(source: Source): string {
  return NOMS_SOURCES[source] ?? source;
}

function borner(confiance: unknown): number {
  return typeof confiance === 'number' && Number.isFinite(confiance)
    ? Math.min(1, Math.max(0, confiance))
    : 0;
}

/** Explique pourquoi une valeur est refusée, ou renvoie null si elle est acceptable. */
function motifRejet(variable: VariableBrute, valeur: unknown): string | null {
  if (variable in PLAGES) {
    const plage = PLAGES[variable as keyof typeof PLAGES];
    if (typeof valeur !== 'number' || !Number.isFinite(valeur)) return `« ${String(valeur)} » n'est pas un nombre`;
    if (valeur < plage.min || valeur > plage.max) {
      return `${valeur} ${plage.unite} hors de la plage ${plage.min}–${plage.max}`;
    }
    return null;
  }
  switch (variable) {
    case 'enCharge':
      return typeof valeur === 'boolean' ? null : `« ${String(valeur)} » n'est pas vrai ou faux`;
    case 'reseau':
      return (RESEAUX as readonly unknown[]).includes(valeur) ? null : `réseau « ${String(valeur)} » inconnu`;
    case 'lieu':
      return (LIEUX as readonly unknown[]).includes(valeur) ? null : `lieu « ${String(valeur)} » inconnu`;
    case 'prochainCours':
      return estHeure(valeur) ? null : `heure « ${String(valeur)} » mal écrite`;
    default:
      return null;
  }
}

function lireMesure(brut: ContexteBrut, variable: VariableBrute): Mesure<ValeurVariable> | undefined {
  const groupe = brut[GROUPE_VARIABLE[variable]] as unknown as Record<string, Mesure<ValeurVariable>> | undefined;
  return groupe?.[variable];
}

export function acquerir(brut: ContexteBrut): ContexteAcquis {
  const secondes = enSecondes(brut.heure);
  if (Number.isNaN(secondes)) throw new Error(`Heure invalide : « ${brut.heure} »`);

  const anomalies: Anomalie[] = [];
  const mesures = {} as Record<VariableBrute, MesureAcquise>;

  for (const variable of VARIABLES_BRUTES) {
    const m = lireMesure(brut, variable);

    if (!m) {
      mesures[variable] = { valeur: null, source: 'systeme', confiance: 0, statut: 'muette' };
      anomalies.push({ variable, code: 'capteur-muet', detail: 'mesure absente du relevé' });
      continue;
    }

    const source = m.source;
    const confiance = borner(m.confiance);

    if (m.refus) {
      mesures[variable] = { valeur: null, source, confiance: 0, statut: 'refusee' };
      anomalies.push({ variable, code: 'refus', detail: `permission refusée pour ${nomSource(source)}` });
      continue;
    }

    if (m.valeur === null || m.valeur === undefined) {
      if (NULL_PERMIS.includes(variable)) {
        mesures[variable] = { valeur: null, source, confiance, statut: 'valide' };
      } else {
        mesures[variable] = { valeur: null, source, confiance: 0, statut: 'muette' };
        anomalies.push({ variable, code: 'capteur-muet', detail: `${nomSource(source)} ne renvoie rien` });
      }
      continue;
    }

    const rejet = motifRejet(variable, m.valeur);
    if (rejet) {
      mesures[variable] = { valeur: null, source, confiance: 0, statut: 'hors-plage' };
      anomalies.push({ variable, code: 'hors-plage', detail: `${rejet} : valeur rejetée` });
      continue;
    }

    if (m.conflit) {
      const autre: Lecture = { variable, source: m.conflit.source, valeur: m.conflit.valeur };
      mesures[variable] = {
        valeur: m.valeur,
        source,
        confiance: arrondir(confiance * PARAMETRES_CONTEXTE.penaliteConflit),
        statut: 'valide',
        conflit: autre,
      };
      anomalies.push({
        variable,
        code: 'contradiction',
        detail: `${nomSource(source)} indique « ${String(m.valeur)} », ${nomSource(autre.source)} « ${String(autre.valeur)} »`,
      });
      continue;
    }

    mesures[variable] = { valeur: m.valeur, source, confiance, statut: 'valide' };
  }

  return { heure: brut.heure, secondes, mesures, anomalies };
}
