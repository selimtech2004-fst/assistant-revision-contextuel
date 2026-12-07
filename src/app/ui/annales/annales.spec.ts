import pervasiveJson from '../../../../public/data/contenus/annales.json';
import graphesJson from '../../../../public/data/contenus/graphes/annales.json';
import probabilitesJson from '../../../../public/data/contenus/probabilites/annales.json';
import reseauxJson from '../../../../public/data/contenus/reseaux/annales.json';
import testJson from '../../../../public/data/contenus/test-logiciel/annales.json';

import { FichierAnnales, NATURES_EXERCICE, QuestionAnnale, QuestionNumerique } from '../../modele';
import {
  ajouterSecondes,
  cellulesARemplir,
  chrono,
  cleCellule,
  cleJustification,
  corrigerQuestion,
  dureeCourte,
  dureeLongue,
  elementsDuSujet,
  enParties,
  epreuve,
  estRepondue,
  lireNombre,
  normaliserTexte,
  noteSur20,
  partiesDuSujet,
  planDuTemps,
} from './annales';

const FICHIERS: Record<string, FichierAnnales> = {
  pervasive: pervasiveJson as unknown as FichierAnnales,
  graphes: graphesJson as unknown as FichierAnnales,
  probabilites: probabilitesJson as unknown as FichierAnnales,
  reseaux: reseauxJson as unknown as FichierAnnales,
  'test-logiciel': testJson as unknown as FichierAnnales,
};
const ip2025 = FICHIERS['pervasive'].sujets[0];
const question = (id: string) => elementsDuSujet(ip2025).find((e) => e.question.id === id)!.question;

/** Réponses du corrigé : ce qu'un étudiant qui a tout juste aurait saisi. */
function reponsesJustes(q: QuestionAnnale): Record<string, string> {
  switch (q.type) {
    case 'numerique':
      return { [q.id]: String(q.reponse).replace('.', ',') };
    case 'choix':
      return { [q.id]: String(q.bonne) };
    case 'vrai-faux':
      return { [q.id]: q.reponse ? 'vrai' : 'faux', [cleJustification(q.id)]: 'parce que' };
    case 'tableau':
      return Object.fromEntries(
        cellulesARemplir(q).map(({ ligne, colonne, cellule }) => [
          cleCellule(q.id, ligne, colonne),
          'nombre' in cellule ? String(cellule.nombre) : 'accepte' in cellule ? cellule.accepte[0].toUpperCase() : '',
        ]),
      );
    case 'ouverte':
      return { [q.id]: 'Ma réponse' };
  }
}

describe('annales : sujets des cinq matières', () => {
  for (const [matiere, fichier] of Object.entries(FICHIERS)) {
    it(`${matiere} : deux sujets d’examen réalistes, sur 20, durées cohérentes, corrigés`, () => {
      expect(fichier.sujets.length).toBeGreaterThanOrEqual(2);
      expect(fichier.sujets.map((s) => s.titre)).toEqual(['Session principale 2025', 'Rattrapage 2024']);
      const natures = new Set<string>();
      const types = new Set<string>();
      for (const s of fichier.sujets) {
        expect(s.documents).toBe('Documents non autorisés');
        expect(s.exercices.length).toBeGreaterThanOrEqual(3);
        expect(s.exercices.length).toBeLessThanOrEqual(5);
        const elements = elementsDuSujet(s);
        expect(new Set(elements.map((e) => e.question.id)).size).toBe(elements.length);
        expect(elements.reduce((t, e) => t + e.question.points, 0)).toBeCloseTo(20, 9);
        expect(elements.reduce((t, e) => t + e.question.dureeMin, 0)).toBe(s.dureeMin);
        for (const { exercice, question: q } of elements) {
          natures.add(exercice.nature);
          types.add(q.type);
          expect(NATURES_EXERCICE).toContain(exercice.nature);
          expect(q.dureeMin).toBeLessThanOrEqual(20);
          expect(q.corrige.trim(), `corrigé de ${s.id} ${q.id}`).not.toBe('');
          if (q.type === 'ouverte' || q.type === 'vrai-faux') {
            const bareme = q.bareme.reduce((t, c) => t + c.points, 0) + (q.type === 'vrai-faux' ? q.pointsChoix : 0);
            expect(bareme, `barème de ${s.id} ${q.id}`).toBeCloseTo(q.points, 9);
          }
          if (q.type === 'choix') expect(q.choix[q.bonne]).toBeDefined();
          if (q.type === 'tableau') expect(cellulesARemplir(q).length).toBeGreaterThan(0);
          // Le corrigé obtient tous les points de la partie automatique.
          const c = corrigerQuestion(q, reponsesJustes(q));
          expect(c.auto, `${s.id} ${q.id}`).toBeCloseTo(c.autoMax, 9);
        }
        // Les parties de 20 min au plus couvrent tout le sujet, dans l'ordre.
        const parties = partiesDuSujet(s);
        expect(parties.flatMap((p) => p.elements.map((e) => e.question.id))).toEqual(elements.map((e) => e.question.id));
        for (const p of parties) expect(p.dureeMin).toBeLessThanOrEqual(20);
      }
      for (const n of ['cours', 'calcul', 'etude-de-cas', 'vrai-faux']) expect(natures.has(n), n).toBe(true);
      expect([...natures].some((n) => n === 'tableau') || types.has('tableau')).toBe(true);
      for (const t of ['ouverte', 'numerique', 'choix', 'vrai-faux', 'tableau']) expect(types.has(t), `${matiere} : ${t}`).toBe(true);
    });
  }
});

describe('annales : parties, saisie et correction (fonctions pures)', () => {
  it('épreuve complète (90 min, 20 points) ou par parties de 20 min ; la partie 1 de la session principale est l’exercice 1', () => {
    expect(epreuve(ip2025, null)).toMatchObject({ partie: null, dureeMin: 90, points: 20 });
    const p1 = partiesDuSujet(ip2025)[0];
    expect(p1.elements.map((e) => e.question.id)).toEqual(['1a', '1b', '1c']);
    expect(p1).toMatchObject({ numero: 1, dureeMin: 16, points: 4 });
    expect(epreuve(ip2025, 1)).toMatchObject({ partie: 1, dureeMin: 16, points: 4 });
    expect(epreuve(ip2025, 99)).toBeNull();
  });

  it('lit les nombres à la française', () => {
    expect([lireNombre('0,81'), lireNombre(' 1 000 '), lireNombre('−3'), lireNombre('12.5'), lireNombre(',5')]).toEqual([0.81, 1000, -3, 12.5, 0.5]);
    expect([lireNombre(''), lireNombre('abc'), lireNombre('1,2,3')]).toEqual([null, null, null]);
    expect(normaliserTexte('  Récurrent. ')).toBe('recurrent');
  });

  it('réponse numérique : juste dans la tolérance', () => {
    const q = question('2a') as QuestionNumerique;
    expect(corrigerQuestion(q, { '2a': '0,81' })).toMatchObject({ juste: true, obtenus: 1.5, attendue: '0,81 (à 0,005 près)' });
    expect(corrigerQuestion(q, { '2a': '0,814' }).juste).toBe(true);
    expect(corrigerQuestion(q, { '2a': '0,9' })).toMatchObject({ juste: false, obtenus: 0 });
    expect(corrigerQuestion(q, {})).toMatchObject({ juste: false, obtenus: 0 });
  });

  it('choix unique, vrai ou faux justifié (choix corrigé, justification auto-évaluée)', () => {
    expect(corrigerQuestion(question('1b'), { '1b': '1' })).toMatchObject({ juste: true, obtenus: 1, attendue: 'présentation' });
    expect(corrigerQuestion(question('1c'), { '1c': '0' })).toMatchObject({ juste: false, obtenus: 0, attendue: 'mixte' });
    const vf = question('2c');
    expect(corrigerQuestion(vf, { '2c': 'faux' })).toMatchObject({ juste: true, auto: 1, autoMax: 1, obtenus: 1 });
    expect(corrigerQuestion(vf, { '2c': 'faux' }, [0, 1])).toMatchObject({ obtenus: 2, coches: [true, true] });
    expect(corrigerQuestion(vf, { '2c': 'vrai' }, [1])).toMatchObject({ juste: false, obtenus: 0.5 });
  });

  it('tableau : points partagés entre les cellules, textes comparés sans casse ni accents', () => {
    const q = question('4a');
    const c = corrigerQuestion(q, { [cleCellule('4a', 0, 2)]: 'Aucune', [cleCellule('4a', 1, 2)]: 'r1', [cleCellule('4a', 2, 2)]: 'R3' });
    expect(c.cellules.map((x) => x.juste)).toEqual([true, true, false, false, false]);
    expect(c.obtenus).toBeCloseTo(1.2, 9);
    expect(c.cellules[2]).toMatchObject({ saisie: 'R3', attendue: 'R2' });
    expect(estRepondue(q, { [cleCellule('4a', 0, 2)]: ' ' })).toBe(false);
    expect(estRepondue(q, { [cleCellule('4a', 0, 2)]: 'R1' })).toBe(true);
  });

  it('question ouverte : points des critères cochés ; note sur 20 au quart de point', () => {
    expect(corrigerQuestion(question('1a'), { '1a': 'texte' })).toMatchObject({ juste: null, attendue: null, obtenus: 0, autoMax: 0 });
    expect(corrigerQuestion(question('1a'), { '1a': 'texte' }, [0, 2]).obtenus).toBe(1.5);
    expect([noteSur20(2, 4), noteSur20(13.4, 20), noteSur20(7, 16), noteSur20(0, 0)]).toEqual([10, 13.5, 8.75, 0]);
  });

});

describe('annales : chronomètre et plan du temps', () => {
  it('chronomètre HH:MM:SS, jamais négatif', () => {
    expect(chrono(4360)).toBe('01:12:40');
    expect(chrono(5400)).toBe('01:30:00');
    expect(chrono(-3)).toBe('00:00:00');
  });

  it('durées courtes et longues', () => {
    expect([dureeCourte(90), dureeCourte(120), dureeCourte(45), dureeCourte(65)]).toEqual(['1 h 30', '2 h', '45 min', '1 h 05']);
    expect([dureeLongue(120), dureeLongue(60), dureeLongue(90), dureeLongue(45), dureeLongue(1)]).toEqual([
      '2 heures',
      '1 heure',
      '1 h 30',
      '45 minutes',
      '1 minute',
    ]);
  });

  it('ajoute des secondes à une heure, passe minuit', () => {
    expect(ajouterSecondes('14:00:00', 95)).toBe('14:01');
    expect(ajouterSecondes('14:00', 47 * 60)).toBe('14:47');
    expect(ajouterSecondes('23:50', 20 * 60)).toBe('00:10');
  });

  it('passages en gras sans HTML', () => {
    expect(enParties('Proposez **deux règles ECA** pour **S1**.')).toEqual([
      { texte: 'Proposez ', gras: false },
      { texte: 'deux règles ECA', gras: true },
      { texte: ' pour ', gras: false },
      { texte: 'S1', gras: true },
      { texte: '.', gras: false },
    ]);
    expect(enParties('Sans gras')).toEqual([{ texte: 'Sans gras', gras: false }]);
  });

  it('plan des 2 heures : annales 90 min, pause 10, correction 20', () => {
    expect(planDuTemps('14:00:00', 120, { libelle: 'Annales chronométrées', dureeMin: 90 }, 'Correction et points faibles')).toEqual([
      { heure: '14:00', libelle: 'Annales chronométrées', dureeMin: 90 },
      { heure: '15:30', libelle: 'Pause', dureeMin: 10 },
      { heure: '15:40', libelle: 'Correction et points faibles', dureeMin: 20 },
    ]);
  });

  it('plan d’une journée libre (979 min avant minuit) : les 2 prochaines heures, aucune étape de plus de 120 min', () => {
    const plan = planDuTemps('07:41:00', 979, { libelle: 'Annales chronométrées', dureeMin: 90 }, 'Correction et points faibles');
    expect(plan).toEqual([
      { heure: '07:41', libelle: 'Annales chronométrées', dureeMin: 90 },
      { heure: '09:11', libelle: 'Pause', dureeMin: 10 },
      { heure: '09:21', libelle: 'Correction et points faibles', dureeMin: 20 },
    ]);
    expect(Math.max(...planDuTemps('08:00', 979, { libelle: 'Résumé', dureeMin: 600 }, 'Points faibles').map((e) => e.dureeMin))).toBe(120);
  });

  it('plan court : pas de pause sous 20 min restantes, activité bornée au temps disponible', () => {
    expect(planDuTemps('10:00', 30, { libelle: 'QCM', dureeMin: 15 }, 'Points faibles')).toEqual([
      { heure: '10:00', libelle: 'QCM', dureeMin: 15 },
      { heure: '10:15', libelle: 'Points faibles', dureeMin: 15 },
    ]);
    expect(planDuTemps('10:00', 20, { libelle: 'Annales', dureeMin: 90 }, 'Points faibles')).toEqual([
      { heure: '10:00', libelle: 'Annales', dureeMin: 20 },
    ]);
  });
});
