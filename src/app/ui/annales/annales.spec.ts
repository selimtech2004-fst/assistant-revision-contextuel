import annalesJson from '../../../../public/data/contenus/annales.json';

import { SujetAnnales } from '../../modele';
import { ajouterSecondes, chrono, dureeCourte, dureeLongue, enParties, planDuTemps, questionsDuSujet } from './annales';

const sujet = annalesJson as unknown as SujetAnnales;

describe('annales chronométrées (fonctions pures)', () => {
  it('sujet complet : les 6 questions ; version courte : les premières qui tiennent dans la durée', () => {
    expect(questionsDuSujet(sujet, null).map((q) => q.numero)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(questionsDuSujet(sujet, sujet.dureeMin).length).toBe(6);
    const courte = questionsDuSujet(sujet, 20);
    expect(courte.reduce((t, q) => t + q.dureeMin, 0)).toBeLessThanOrEqual(20);
    expect(courte[0].numero).toBe(1);
    expect(questionsDuSujet(sujet, 1).map((q) => q.numero)).toEqual([1]);
  });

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
