/**
 * Tableau de validation du TD 6 : une ligne = une situation, la règle attendue et l'adaptation attendue.
 * Chaque ligne rejoue ses relevés dans toute la chaîne (acquisition → contexte → moteur → adaptation)
 * et compare le dernier état à `attendu` (mêmes champs que dans les scénarios JSON).
 *
 * Le tableau a été reconstruit à partir du brief (règles R1–R7, seuils, exclusions, égalités, Annuler,
 * confiance) : à comparer ligne à ligne avec la feuille du TD 6.
 */

import { donneesCatalogue, donneesRegles, etat, Modifs, scenarioDe } from '../../testing/fabriques';
import { Attendu, Echantillon, FichierRegles, Terminal } from '../modele';
import { rejouerScenario, verifierEtape } from './verification';

interface LigneTd6 {
  id: string;
  situation: string;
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
const desaccordLieu: Modifs = {
  lieu: { valeur: 'campus', source: 'gps', confiance: 0.7, conflit: { source: 'wifi', valeur: 'maison' } },
};
const soirMaison: Modifs = { lieu: 'maison', prochainCours: null };

const TABLEAU_TD6: LigneTd6[] = [
  // R1 — mode transport (durée et hystérésis)
  {
    id: 'V01',
    situation: 'Bus à 25 km/h dans 82 dB depuis 30 s → mode transport, flashcards en tête (R1 +40, mobile +20)',
    etapes: [ici('08:41:30', bus), ici('08:42:00', bus)],
    attendu: { declenchees: ['R1'], mode: 'transport', recommandee: 'flashcards-ch11', scores: { 'flashcards-ch11': 60 } },
  },
  {
    id: 'V02',
    situation: 'Mêmes valeurs depuis 20 s seulement → pas encore de mode transport',
    etapes: [ici('08:41:40', bus), ici('08:42:00', bus)],
    attendu: { declenchees: [], mode: 'standard' },
  },
  {
    id: 'V03',
    situation: '25 km/h mais 65 dB → pas de mode transport (bruit sous 70 dB)',
    etapes: [ici('08:41:30', busArrete(25, 65)), ici('08:42:00', busArrete(25, 65))],
    attendu: { declenchees: [], mode: 'standard' },
  },
  {
    id: 'V04',
    situation: 'Transport actif, arrêt au feu à 3 km/h depuis 40 s → transport maintenu (hystérésis)',
    etapes: [
      ici('08:41:30', bus),
      ici('08:42:00', bus),
      ici('08:49:20', busArrete(4, 72)),
      ici('08:50:00', busArrete(3, 70)),
    ],
    attendu: { declenchees: [], terminees: [], mode: 'transport' },
  },
  {
    id: 'V05',
    situation: 'Moins de 5 km/h depuis 2 min → fin du mode transport',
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
    id: 'V06',
    situation: 'Batterie 19 %, pas en charge → le système propose le mode économie, sans l’imposer',
    etapes: [ici('08:45:00', { batterie: 19 })],
    attendu: { declenchees: ['R2'], proposition: 'economie', economie: false },
  },
  {
    id: 'V07',
    situation: 'Batterie 19 % mais en charge → aucune proposition',
    etapes: [ici('08:45:00', { batterie: 19, enCharge: true })],
    attendu: { declenchees: [] },
  },
  {
    id: 'V08',
    situation: 'L’étudiant répond « Activer » → mode économie, audio masqué',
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
    id: 'V09',
    situation: 'Réseau perdu → hors ligne : annales et résumé audio (en ligne) exclus',
    etapes: [ici('08:47:00'), ici('08:48:00', { reseau: 'aucun' })],
    attendu: {
      declenchees: ['R3'],
      horsLigne: true,
      exclues: ['annales-2025', 'audio-ch8'],
      raisons: { 'annales-2025': 'hors ligne', 'audio-ch8': 'hors ligne' },
    },
  },
  {
    id: 'V10',
    situation: 'Le réseau revient → fin du hors ligne',
    etapes: [ici('08:47:00'), ici('08:48:00', { reseau: 'aucun' }), ici('08:50:00', { reseau: '4g' })],
    attendu: { declenchees: [], terminees: ['R3'], horsLigne: false, exclues: [] },
  },
  // R4 — séance courte (initiative utilisateur)
  {
    id: 'V11',
    situation: '15 min libres, appui sur « J’ai peu de temps » → séance courte, flashcards en tête (R4 +30)',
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
    id: 'V12',
    situation: '15 min libres sans appui → pas de séance courte (c’est à l’étudiant de la demander)',
    etapes: [ici('12:10:00', { tempsDisponibleMin: 15 })],
    attendu: { declenchees: [], seanceCourte: false },
  },
  {
    id: 'V13',
    situation: 'Appui avec 45 min libres → pas de séance courte (condition ≤ 20 min fausse)',
    etapes: [ici('12:10:00', {}, { actions: [{ type: 'signaler', evenement: 'appui-peu-de-temps' }] })],
    attendu: { declenchees: [], seanceCourte: false },
  },
  // R5 — examen proche
  {
    id: 'V14',
    situation: 'Ouverture de l’accueil à J-3 → annales en tête, badge J-3, annales et QCM +30',
    etapes: [ici('08:30:00', { examenJours: 3 })],
    attendu: {
      declenchees: ['R5'],
      badgeExamen: 'J-3',
      recommandee: 'annales-2025',
      scores: { 'annales-2025': 30, 'qcm-points-faibles': 30 },
    },
  },
  {
    id: 'V15',
    situation: 'Examen dans 4 jours → pas de badge, pas de bonus',
    etapes: [ici('08:30:00', { examenJours: 4 })],
    attendu: { declenchees: [], badgeExamen: null, scores: { 'annales-2025': 0 } },
  },
  {
    id: 'V16',
    situation: 'J-3 mais 18 min libres → annales exclues (25 min > 18 min), le QCM garde son bonus',
    etapes: [ici('08:41:00', { examenJours: 3, tempsDisponibleMin: 18 })],
    attendu: {
      declenchees: ['R5'],
      recommandee: 'qcm-points-faibles',
      exclues: ['annales-2025'],
      raisons: { 'annales-2025': '25 min > 18 min' },
      scores: { 'qcm-points-faibles': 30 },
    },
  },
  // R6 — cours imminent
  {
    id: 'V17',
    situation: 'Cours dans 2 min → progression sauvegardée, reprise proposée',
    etapes: [ici('08:58:00', { prochainCours: '09:00', tempsDisponibleMin: 2 })],
    attendu: { declenchees: ['R6'], proposition: 'reprise', recommandee: null },
  },
  // R7 — mode soir
  {
    id: 'V18',
    situation: '22:30 à la maison → mode soir, résumé en tête, annales et QCM exclus',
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
    id: 'V19',
    situation: '22:30 à la bibliothèque → pas de mode soir',
    etapes: [ici('22:30:00', { lieu: 'bibliotheque', prochainCours: null })],
    attendu: { declenchees: [], mode: 'standard' },
  },
  // Confiance et corrections
  {
    id: 'V20',
    situation: 'GPS « campus » contre Wi-Fi « maison » (0,70 × 0,6 = 0,42) → affichage sûr, aucune adaptation, « Où êtes-vous ? »',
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
    id: 'V21',
    situation: 'L’étudiant répond « Campus » → contexte fiable, l’accueil est adapté (R5)',
    etapes: [
      ici('08:53:00', { ...desaccordLieu, examenJours: 3 }),
      ici('08:54:00', { ...desaccordLieu, examenJours: 3 }, { correction: { lieu: 'campus' } }),
    ],
    attendu: { declenchees: ['R5'], affichageSur: false, badgeExamen: 'J-3', contexte: { confiances: { lieu: 1 } } },
  },
  // Exclusions
  {
    id: 'V22',
    situation: '82 dB à l’arrêt → résumé audio exclu (bruit trop fort), sans mode transport',
    etapes: [ici('12:10:00', { bruitDb: 82 })],
    attendu: { declenchees: [], mode: 'standard', exclues: ['audio-ch8'], raisons: { 'audio-ch8': 'bruit trop fort (82 dB)' } },
  },
  {
    id: 'V23',
    situation: 'Micro refusé → audio retiré par sécurité, question « Lieu bruyant ? »',
    etapes: [ici('12:12:00', { bruitDb: { valeur: null, confiance: 0, refus: true } })],
    attendu: {
      declenchees: [],
      proposition: 'confirmation-ambiance',
      exclues: ['audio-ch8'],
      raisons: { 'audio-ch8': 'bruit inconnu' },
    },
  },
  // Égalités
  {
    id: 'V24',
    situation: 'Égalité à 20 : résumé (R7) et flashcards (bonus mobile) → la règle passe devant le bonus',
    etapes: [ici('22:30:00', soirMaison)],
    attendu: {
      declenchees: ['R7'],
      recommandee: 'resume-express-ch11',
      alternative: 'flashcards-ch11',
      scores: { 'resume-express-ch11': 20, 'flashcards-ch11': 20 },
    },
  },
  {
    id: 'V25',
    situation: 'Égalité à 30 entre annales et QCM (R5) → l’ordre de activites.json départage',
    etapes: [ici('08:30:00', { examenJours: 3 })],
    attendu: { declenchees: ['R5'], recommandee: 'annales-2025', alternative: 'qcm-points-faibles' },
  },
  // Annuler, règles modifiables, terminal
  {
    id: 'V26',
    situation: 'L’étudiant annule le mode transport → écran standard, flashcards sans les +40, jusqu’à la fin de R1',
    etapes: [
      ici('08:41:30', bus),
      ici('08:42:00', bus, { actions: [{ type: 'annuler', regle: 'R1' }] }),
      ici('08:43:00', bus),
    ],
    attendu: { declenchees: [], mode: 'standard', scores: { 'flashcards-ch11': 20 } },
  },
  {
    id: 'V27',
    situation: 'R1 décochée dans rules.json → pas de mode transport dans le bus',
    etapes: [ici('08:41:30', bus), ici('08:42:00', bus)],
    regles: (r) => {
      r.regles.find((x) => x.id === 'R1')!.active = false;
    },
    attendu: { declenchees: [], mode: 'standard' },
  },
  {
    id: 'V28',
    situation: 'Ordinateur, 2 h libres → deux colonnes, sujet complet d’annales (bonus PC +20)',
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
];

describe('tableau de validation du TD 6', () => {
  it.each(TABLEAU_TD6)('$id — $situation', (ligne) => {
    const regles = donneesRegles();
    ligne.regles?.(regles);
    const pas = rejouerScenario(scenarioDe(ligne.etapes, ligne.terminal), regles, donneesCatalogue());
    expect(verifierEtape(ligne.attendu, pas.at(-1)!.etape)).toEqual([]);
  });

  it('couvre chaque règle de rules.json au moins une fois', () => {
    const couvertes = new Set(TABLEAU_TD6.flatMap((l) => [...l.attendu.declenchees, ...(l.attendu.terminees ?? [])]));
    expect([...couvertes].sort()).toEqual(donneesRegles().regles.map((r) => r.id));
  });

  it('a des identifiants uniques', () => {
    expect(new Set(TABLEAU_TD6.map((l) => l.id)).size).toBe(TABLEAU_TD6.length);
  });
});
