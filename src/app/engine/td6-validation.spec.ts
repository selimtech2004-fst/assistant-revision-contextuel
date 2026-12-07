/**
 * Tableau de validation du TD 6 : une ligne = une situation, la règle attendue et l'adaptation attendue.
 * Chaque ligne rejoue ses relevés dans toute la chaîne (acquisition → contexte → moteur → adaptation)
 * et compare le dernier état à `attendu` (mêmes champs que dans les scénarios JSON).
 *
 * V01–V04 : lignes de la copie du TD 6 (situation, problème constaté, correction).
 * V05–V29 : lignes ajoutées à partir du brief (règles R1–R7, seuils, exclusions, égalités, Annuler, confiance).
 * V30–V34 : séparation de R1 (déplacement) et R1b (bruit), lieu fixe à grande vitesse, confirmations immédiates,
 *           mode soir jusqu'à 06:00.
 * V35–V36 : correction de l'étudiant appliquée tout de suite (sans hystérésis) et contexte verrouillé.
 */

import { donneesCatalogue, donneesRegles, etat, Modifs, scenarioDe } from '../../testing/fabriques';
import { Attendu, Echantillon, FichierRegles, Terminal } from '../modele';
import { rejouerScenario, verifierEtape } from './verification';

interface LigneTd6 {
  id: string;
  situation: string;
  /** Colonnes « Problème » et « Correction » de la copie du TD 6. */
  probleme?: string;
  correction?: string;
  origine: 'copie du TD 6' | 'brief';
  etapes: Echantillon[];
  attendu: Attendu;
  terminal?: Terminal;
  /** Variante de rules.json (ex. une règle décochée). */
  regles?: (r: FichierRegles) => void;
}

/** Au calme sur le campus (Wi-Fi), 45 min libres, examen dans 5 jours, batterie 70 %. */
const ici = (heure: string, modifs: Modifs = {}, options: Partial<Echantillon> = {}) =>
  etat(heure, { lieu: 'campus', bruitDb: 40, ...modifs }, options);

const bus: Modifs = { lieu: { valeur: 'bus', source: 'gps', confiance: 0.9 }, vitesseKmh: 25, bruitDb: 82 };
const busArrete = (vitesseKmh: number, bruitDb: number): Modifs => ({ ...bus, vitesseKmh, bruitDb });
const gpsImprecis: Modifs = {
  ...bus,
  lieu: { valeur: 'bus', source: 'gps', confiance: 0.5 },
  vitesseKmh: { valeur: 25, source: 'gps', confiance: 0.5 },
};
const desaccordLieu: Modifs = {
  lieu: { valeur: 'campus', source: 'gps', confiance: 0.7, conflit: { source: 'wifi', valeur: 'maison' } },
};
const soirMaison: Modifs = { lieu: 'maison', prochainCours: null };
/** Le GPS place l'étudiant à la maison, mais il roule à 77 km/h. */
const maisonRapide: Modifs = { lieu: { valeur: 'maison', source: 'gps', confiance: 0.9 }, vitesseKmh: 77, bruitDb: 60 };

const TABLEAU_TD6: LigneTd6[] = [
  // Copie du TD 6
  {
    id: 'V01',
    situation: 'S1 Bus : texte et son coupé',
    probleme: 'aucun',
    origine: 'copie du TD 6',
    etapes: [ici('08:41:30', bus), ici('08:42:00', bus)],
    attendu: {
      declenchees: ['R1'],
      mode: 'transport',
      son: false,
      recommandee: 'flashcards-ch11',
      // R1 +40, R1b +20 (bruit), mobile +20
      scores: { 'flashcards-ch11': 80 },
    },
  },
  {
    id: 'V02',
    situation: 'S2 Batterie : proposer le mode éco',
    probleme: 'le pop-up coupait la question en cours',
    correction: 'la proposition s’affiche en bandeau après la question en cours, sans l’interrompre',
    origine: 'copie du TD 6',
    etapes: [ici('08:41:30', bus), ici('08:42:00', bus), ici('08:45:00', { ...bus, batterie: 19 })],
    attendu: {
      declenchees: ['R2'],
      mode: 'transport',
      recommandee: 'flashcards-ch11',
      proposition: 'economie',
      affichageProposition: 'bandeau',
      economie: false,
    },
  },
  {
    id: 'V03',
    situation: 'S1 Arrêt au feu : rester en mode transport',
    probleme: 'oscillation',
    correction: 'hystérésis (sortie seulement sous 5 km/h pendant 2 min)',
    origine: 'copie du TD 6',
    etapes: [
      ici('08:41:30', bus),
      ici('08:42:00', bus),
      ici('08:49:20', busArrete(4, 72)),
      ici('08:50:00', busArrete(3, 70)),
    ],
    attendu: { declenchees: [], terminees: [], mode: 'transport' },
  },
  {
    id: 'V04',
    situation: 'GPS imprécis : aucune adaptation',
    probleme: 'faux positif',
    correction: 'confiance ≥ 0,6, sinon confirmation',
    origine: 'copie du TD 6',
    etapes: [ici('08:41:30', gpsImprecis), ici('08:42:00', gpsImprecis)],
    attendu: {
      declenchees: [],
      mode: 'standard',
      affichageSur: true,
      proposition: 'confirmation-lieu',
      affichageProposition: 'ecran',
      contexte: { fiable: false },
    },
  },

  // R1 (déplacement) et R1b (bruit) — durée, indépendance, sortie
  {
    id: 'V05',
    situation: 'Bus depuis 20 s seulement → pas encore de mode transport',
    origine: 'brief',
    etapes: [ici('08:41:40', bus), ici('08:42:00', bus)],
    attendu: { declenchees: [], mode: 'standard' },
  },
  {
    id: 'V06',
    situation: '25 km/h à 65 dB → mode transport (R1), le son reste (pas de R1b sous 70 dB)',
    origine: 'brief',
    etapes: [ici('08:41:30', busArrete(25, 65)), ici('08:42:00', busArrete(25, 65))],
    attendu: { declenchees: ['R1'], mode: 'transport', son: true, exclues: ['annales-2025'] },
  },
  {
    id: 'V07',
    situation: 'Moins de 5 km/h depuis 2 min → fin du mode transport',
    origine: 'brief',
    etapes: [
      ici('08:41:30', bus),
      ici('08:42:00', bus),
      ici('08:49:20', busArrete(4, 72)),
      ici('08:51:20', busArrete(3, 70)),
    ],
    attendu: { declenchees: [], terminees: ['R1'], mode: 'standard' },
  },
  // R2 — mode économie (initiative mixte)
  {
    id: 'V08',
    situation: 'Batterie 19 % mais en charge → aucune proposition',
    origine: 'brief',
    etapes: [ici('08:45:00', { batterie: 19, enCharge: true })],
    attendu: { declenchees: [] },
  },
  {
    id: 'V09',
    situation: 'L’étudiant répond « Activer » → mode économie, audio masqué',
    origine: 'brief',
    etapes: [
      ici('08:45:00', { batterie: 19 }, { actions: [{ type: 'repondre', proposition: 'economie', accepte: true }] }),
    ],
    attendu: {
      declenchees: ['R2'],
      economie: true,
      exclues: ['audio-ch8'],
      raisons: { 'audio-ch8': 'mode économie' },
    },
  },
  // R3 — hors ligne
  {
    id: 'V10',
    situation: 'Réseau perdu → hors ligne : annales et résumé audio (en ligne) exclus',
    origine: 'brief',
    etapes: [ici('08:47:00'), ici('08:48:00', { reseau: 'aucun' })],
    attendu: {
      declenchees: ['R3'],
      horsLigne: true,
      exclues: ['annales-2025', 'audio-ch8'],
      raisons: { 'annales-2025': 'hors ligne', 'audio-ch8': 'hors ligne' },
    },
  },
  {
    id: 'V11',
    situation: 'Le réseau revient → fin du hors ligne',
    origine: 'brief',
    etapes: [ici('08:47:00'), ici('08:48:00', { reseau: 'aucun' }), ici('08:50:00', { reseau: '4g' })],
    attendu: { declenchees: [], terminees: ['R3'], horsLigne: false, exclues: [] },
  },
  // R4 — séance courte (initiative utilisateur)
  {
    id: 'V12',
    situation: '15 min libres, appui sur « J’ai peu de temps » → séance courte, flashcards en tête (R4 +30)',
    origine: 'brief',
    etapes: [
      ici('12:10:00', { tempsDisponibleMin: 15 }, { actions: [{ type: 'signaler', evenement: 'appui-peu-de-temps' }] }),
    ],
    attendu: {
      declenchees: ['R4'],
      seanceCourte: true,
      recommandee: 'flashcards-ch11',
      scores: { 'flashcards-ch11': 50 },
    },
  },
  {
    id: 'V13',
    situation: '15 min libres sans appui → pas de séance courte (c’est à l’étudiant de la demander)',
    origine: 'brief',
    etapes: [ici('12:10:00', { tempsDisponibleMin: 15 })],
    attendu: { declenchees: [], seanceCourte: false },
  },
  {
    id: 'V14',
    situation: 'Appui avec 45 min libres → pas de séance courte (condition ≤ 20 min fausse)',
    origine: 'brief',
    etapes: [ici('12:10:00', {}, { actions: [{ type: 'signaler', evenement: 'appui-peu-de-temps' }] })],
    attendu: { declenchees: [], seanceCourte: false },
  },
  // R5 — examen proche
  {
    id: 'V15',
    situation: 'Ouverture de l’accueil à J-3 → annales en tête, badge J-3, annales et QCM +30',
    origine: 'brief',
    etapes: [ici('08:30:00', { examenJours: 3 })],
    attendu: {
      declenchees: ['R5'],
      badgeExamen: 'J-3',
      recommandee: 'annales-2025',
      scores: { 'annales-2025': 30, 'qcm-points-faibles': 30 },
    },
  },
  {
    id: 'V16',
    situation: 'Examen dans 4 jours → pas de badge, pas de bonus',
    origine: 'brief',
    etapes: [ici('08:30:00', { examenJours: 4 })],
    attendu: { declenchees: [], badgeExamen: null, scores: { 'annales-2025': 0 } },
  },
  {
    id: 'V17',
    situation: 'J-3 mais 18 min libres → annales exclues (20 min > 18 min), le QCM garde son bonus',
    origine: 'brief',
    etapes: [ici('08:41:00', { examenJours: 3, tempsDisponibleMin: 18 })],
    attendu: {
      declenchees: ['R5'],
      recommandee: 'qcm-points-faibles',
      exclues: ['annales-2025'],
      raisons: { 'annales-2025': '20 min > 18 min' },
      scores: { 'qcm-points-faibles': 30 },
    },
  },
  // R6 — cours imminent
  {
    id: 'V18',
    situation: 'Cours dans 2 min → progression sauvegardée, reprise proposée',
    origine: 'brief',
    etapes: [ici('08:58:00', { prochainCours: '09:00', tempsDisponibleMin: 2 })],
    attendu: { declenchees: ['R6'], proposition: 'reprise', affichageProposition: 'ecran', recommandee: null },
  },
  // R7 — mode soir
  {
    id: 'V19',
    situation: '22:30 à la maison → mode soir, résumé en tête, annales et QCM exclus',
    origine: 'brief',
    etapes: [ici('22:30:00', soirMaison)],
    attendu: {
      declenchees: ['R7'],
      mode: 'soir',
      recommandee: 'resume-express-ch11',
      exclues: ['annales-2025', 'qcm-points-faibles'],
      raisons: { 'annales-2025': 'R7 : mode soir' },
    },
  },
  {
    id: 'V20',
    situation: '22:30 à la bibliothèque → pas de mode soir',
    origine: 'brief',
    etapes: [ici('22:30:00', { lieu: 'bibliotheque', prochainCours: null })],
    attendu: { declenchees: [], mode: 'standard' },
  },
  // Confiance et corrections
  {
    id: 'V21',
    situation: 'GPS « campus » contre Wi-Fi « maison » (0,70 × 0,6 = 0,42) → affichage sûr, « Où êtes-vous ? »',
    origine: 'brief',
    etapes: [ici('08:53:00', { ...desaccordLieu, examenJours: 3 })],
    attendu: {
      declenchees: [],
      affichageSur: true,
      proposition: 'confirmation-lieu',
      badgeExamen: null,
      contexte: { confiances: { lieu: 0.42 } },
    },
  },
  {
    id: 'V22',
    situation: 'L’étudiant répond « Campus » → contexte fiable, l’accueil est adapté (R5)',
    origine: 'brief',
    etapes: [
      ici('08:53:00', { ...desaccordLieu, examenJours: 3 }),
      ici('08:54:00', { ...desaccordLieu, examenJours: 3 }, { correction: { lieu: 'campus' } }),
    ],
    attendu: { declenchees: ['R5'], affichageSur: false, badgeExamen: 'J-3', contexte: { confiances: { lieu: 1 } } },
  },
  // Exclusions
  {
    id: 'V23',
    situation: '82 dB à l’arrêt → R1b : son coupé, résumé audio exclu, sans mode transport',
    origine: 'brief',
    etapes: [ici('12:10:00', { bruitDb: 82 })],
    attendu: {
      declenchees: ['R1b'],
      mode: 'standard',
      son: false,
      exclues: ['audio-ch8'],
      raisons: { 'audio-ch8': 'bruit trop fort (82 dB)' },
    },
  },
  {
    id: 'V24',
    situation: 'Micro refusé → audio retiré par sécurité, question « Lieu bruyant ? » en bandeau',
    origine: 'brief',
    etapes: [ici('12:12:00', { bruitDb: { valeur: null, confiance: 0, refus: true } })],
    attendu: {
      declenchees: [],
      proposition: 'confirmation-ambiance',
      affichageProposition: 'bandeau',
      exclues: ['audio-ch8'],
      raisons: { 'audio-ch8': 'bruit inconnu' },
    },
  },
  // Égalités
  {
    id: 'V25',
    situation: 'Égalité à 20 : résumé (R7) et flashcards (bonus mobile) → la règle passe devant le bonus',
    origine: 'brief',
    etapes: [ici('22:30:00', soirMaison)],
    attendu: {
      declenchees: ['R7'],
      recommandee: 'resume-express-ch11',
      alternative: 'flashcards-ch11',
      scores: { 'resume-express-ch11': 20, 'flashcards-ch11': 20 },
    },
  },
  {
    id: 'V26',
    situation: 'Égalité à 30 entre annales et QCM (R5) → l’ordre de activites.json départage',
    origine: 'brief',
    etapes: [ici('08:30:00', { examenJours: 3 })],
    attendu: { declenchees: ['R5'], recommandee: 'annales-2025', alternative: 'qcm-points-faibles' },
  },
  // Annuler, règles modifiables, terminal
  {
    id: 'V27',
    situation: 'L’étudiant annule le mode transport → écran standard, flashcards sans les +40 (R1b reste), jusqu’à la fin de R1',
    origine: 'brief',
    etapes: [
      ici('08:41:30', bus),
      ici('08:42:00', bus, { actions: [{ type: 'annuler', regle: 'R1' }] }),
      ici('08:43:00', bus),
    ],
    attendu: { declenchees: [], mode: 'standard', son: false, scores: { 'flashcards-ch11': 40 } },
  },
  {
    id: 'V28',
    situation: 'R1 décochée dans rules.json → pas de mode transport dans le bus',
    origine: 'brief',
    etapes: [ici('08:41:30', bus), ici('08:42:00', bus)],
    regles: (r) => {
      r.regles.find((x) => x.id === 'R1')!.active = false;
    },
    attendu: { declenchees: [], mode: 'standard' },
  },
  {
    id: 'V29',
    situation: 'Ordinateur, 2 h libres → deux colonnes, sujet complet d’annales (bonus PC +20)',
    origine: 'brief',
    terminal: 'pc',
    etapes: [
      ici('14:00:00', { lieu: 'bibliotheque', bruitDb: 38, tempsDisponibleMin: 120, prochainCours: '16:30', enCharge: true }),
    ],
    attendu: {
      declenchees: [],
      miseEnPage: 'deux-colonnes',
      recommandee: 'annales-2025',
      scores: { 'annales-2025': 20 },
    },
  },
  // Cohérence lieu et vitesse, confirmations de l'étudiant, nuit
  {
    id: 'V30',
    situation: 'Maison à 77 km/h → contradiction : lieu sous 0,60, affichage sûr, « Où êtes-vous ? »',
    origine: 'brief',
    etapes: [ici('09:00:00', maisonRapide), ici('09:00:40', maisonRapide)],
    attendu: {
      declenchees: [],
      mode: 'standard',
      affichageSur: true,
      proposition: 'confirmation-lieu',
      contexte: { fiable: false, anomalies: ['lieu:contradiction'], questions: ['lieu'], confiances: { lieu: 0.54 } },
    },
  },
  {
    id: 'V31',
    situation: 'L’étudiant confirme « Bus » → mode transport tout de suite, sans attendre 30 s (initiative utilisateur)',
    origine: 'brief',
    etapes: [ici('09:00:00', maisonRapide), ici('09:00:05', maisonRapide, { correction: { lieu: 'bus' } })],
    attendu: { declenchees: ['R1'], mode: 'transport', affichageSur: false, contexte: { fiable: true, confiances: { lieu: 1 } } },
  },
  {
    id: 'V32',
    situation: 'Micro refusé, l’étudiant répond « Bruyant » → R1b tout de suite : son coupé',
    origine: 'brief',
    etapes: [
      ici('12:12:00', { bruitDb: { valeur: null, confiance: 0, refus: true } }),
      ici('12:12:10', { bruitDb: { valeur: null, confiance: 0, refus: true } }, { correction: { ambiance: 'bruyant' } }),
    ],
    attendu: { declenchees: ['R1b'], son: false, contexte: { valeurs: { bruitDb: 70 } } },
  },
  {
    id: 'V33',
    situation: '82 dB, l’étudiant répond « Calme » → R1b retirée, le son revient',
    origine: 'brief',
    etapes: [ici('12:10:00', { bruitDb: 82 }), ici('12:10:10', { bruitDb: 82 }, { correction: { ambiance: 'calme' } })],
    attendu: { declenchees: [], terminees: ['R1b'], son: true, contexte: { valeurs: { bruitDb: 45 } } },
  },
  {
    id: 'V34',
    situation: '04:00 à la maison → mode soir (de 22:00 à 06:00)',
    origine: 'brief',
    etapes: [ici('04:00:00', soirMaison)],
    attendu: { declenchees: ['R7'], mode: 'soir' },
  },
  {
    id: 'V35',
    situation: 'En transport, l’étudiant corrige « Campus, calme » → sortie du transport tout de suite, sans hystérésis',
    probleme: 'le bus roule encore : l’hystérésis (2 min sous 5 km/h) gardait le mode transport',
    correction: 'l’hystérésis ne concerne que les capteurs ; la réponse de l’étudiant s’applique aussitôt',
    origine: 'brief',
    etapes: [ici('08:41:30', bus), ici('08:42:00', bus), ici('08:43:00', bus, { correction: { lieu: 'campus', ambiance: 'calme' } })],
    attendu: {
      declenchees: [],
      terminees: ['R1', 'R1b'],
      mode: 'standard',
      son: true,
      contexte: { fiable: true, valeurs: { lieu: 'campus', bruitDb: 45, vitesseKmh: 25 }, confiances: { lieu: 1, bruitDb: 1 } },
    },
  },
  {
    id: 'V36',
    situation: 'Contexte fixé « jusqu’à ce que je change » : GPS « bus » ignoré, mais batterie et réseau déclenchent R2 et R3',
    origine: 'brief',
    etapes: [
      ici('08:41:30', bus),
      ici('08:42:00', bus),
      ici('08:43:00', bus, { correction: { lieu: 'campus', ambiance: 'calme', verrou: 'jusqu-a-changement' } }),
      ici('09:30:00', { ...bus, batterie: 19, reseau: 'aucun' }),
    ],
    attendu: {
      declenchees: ['R2', 'R3'],
      mode: 'standard',
      horsLigne: true,
      proposition: 'economie',
      contexte: { fiable: true, valeurs: { lieu: 'campus', bruitDb: 45, batterie: 19, reseau: 'aucun' } },
    },
  },
];

describe('tableau de validation du TD 6', () => {
  it.each(TABLEAU_TD6)('$id — $situation', (ligne) => {
    const regles = donneesRegles();
    ligne.regles?.(regles);
    const pas = rejouerScenario(scenarioDe(ligne.etapes, ligne.terminal), regles, donneesCatalogue());
    expect(verifierEtape(ligne.attendu, pas.at(-1)!.etape)).toEqual([]);
  });

  it('commence par les 4 lignes de la copie du TD 6, numérotées V01 à V04', () => {
    expect(TABLEAU_TD6.filter((l) => l.origine === 'copie du TD 6').map((l) => `${l.id} ${l.situation}`)).toEqual([
      'V01 S1 Bus : texte et son coupé',
      'V02 S2 Batterie : proposer le mode éco',
      'V03 S1 Arrêt au feu : rester en mode transport',
      'V04 GPS imprécis : aucune adaptation',
    ]);
  });

  it('couvre chaque règle de rules.json au moins une fois', () => {
    const couvertes = new Set(TABLEAU_TD6.flatMap((l) => [...l.attendu.declenchees, ...(l.attendu.terminees ?? [])]));
    expect([...couvertes].sort()).toEqual(donneesRegles().regles.map((r) => r.id));
  });

  it('numérote les lignes de V01 à V36, sans trou', () => {
    expect(TABLEAU_TD6.map((l) => l.id)).toEqual(TABLEAU_TD6.map((_, i) => `V${String(i + 1).padStart(2, '0')}`));
  });
});
