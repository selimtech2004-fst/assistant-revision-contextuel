import flashcardsJson from '../../../../public/data/contenus/flashcards.json';
import qcmJson from '../../../../public/data/contenus/qcm.json';

import { donneesCatalogue } from '../../../testing/fabriques';
import { cartesDuCours } from '../../donnees/initialisation';
import { CarteEnregistree, EtatCarte, PaquetFlashcards, PaquetQcm, ResultatQcm, SessionRevision } from '../../modele';
import {
  calculerProgres,
  cartesARevoir,
  dernieresReponsesQcm,
  historiqueParJour,
  ordreDeSeance,
  scoresQcm,
  texteAnnales,
  titreJour,
} from './progres';

const cours = () => cartesDuCours(structuredClone(flashcardsJson) as PaquetFlashcards);
const questions = (qcmJson as PaquetQcm).questions;
const etat = (id: string, su: boolean, le = '2026-12-06T10:00:00'): EtatCarte => ({ id, su, le, vues: 1 });
const parId = (...etats: EtatCarte[]) => Object.fromEntries(etats.map((e) => [e.id, e]));
const qcm = (id: string, le: string, reponses: [string, number, boolean][]): ResultatQcm => ({
  id,
  le,
  titre: 'QCM ciblé',
  courte: false,
  reponses: reponses.map(([question, chapitre, juste]) => ({ question, chapitre, juste })),
});
const perso = (id: string, modifieeLe: string, chapitre = 9): CarteEnregistree => ({
  id,
  chapitre,
  question: `Question ${id}`,
  reponse: 'Réponse',
  exemple: '',
  origine: 'etudiant',
  modifieeLe,
});

describe('progrès calculés sur les vraies données', () => {
  const entree = (etats: Record<string, EtatCarte> = {}, resultatsQcm: ResultatQcm[] = [], cartes = cours()) => ({
    espace: 'etudiant' as const,
    chapitres: donneesCatalogue().chapitres,
    cartes,
    etats,
    questionsQcm: questions,
    resultatsQcm,
  });

  it('rien de fait : 0 % partout ; un chapitre sans carte ni question est à part', () => {
    const p = calculerProgres(entree());
    expect(p.source).toBe('reel');
    expect(p.global).toBe(0);
    expect(p.chapitres.map((c) => [c.numero, c.maitrises, c.total])).toEqual([
      [8, 0, 5],
      [9, 0, 0],
      [10, 0, 3],
      [11, 0, 8],
      [12, 0, 1],
      [13, 0, 3],
    ]);
  });

  it('cartes sues et bonnes réponses au QCM : chapitre par chapitre, puis sur l’ensemble des éléments', () => {
    const p = calculerProgres(
      entree(parId(etat('fc-02', true), etat('fc-06', true), etat('fc-07', false), etat('fc-10', true)), [
        qcm('a', '2026-12-05T09:00:00', [['q02', 8, true], ['q06', 8, true]]),
      ]),
    );
    const ch8 = p.chapitres.find((c) => c.numero === 8)!;
    expect([ch8.maitrises, ch8.total, ch8.pourcentage]).toEqual([4, 5, 80]);
    expect(p.chapitres.find((c) => c.numero === 12)!.pourcentage).toBe(100);
    // 5 éléments maîtrisés (4 au chapitre 8, 1 au chapitre 12) sur 20
    expect(p.global).toBe(25);
  });

  it('la dernière réponse compte : une carte repassée « À revoir », une question ratée ensuite', () => {
    const resultats = [qcm('b', '2026-12-06T09:00:00', [['q02', 8, false]]), qcm('a', '2026-12-05T09:00:00', [['q02', 8, true]])];
    expect(dernieresReponsesQcm(resultats).get('q02')).toBe(false);
    const p = calculerProgres(entree(parId(etat('fc-02', false)), resultats));
    expect(p.chapitres.find((c) => c.numero === 8)!.maitrises).toBe(0);
  });

  it('une carte créée par l’étudiant compte dans son chapitre', () => {
    const p = calculerProgres(entree(parId(etat('perso-1', true)), [], [...cours(), perso('perso-1', '2026-12-06T10:00:00')]));
    const ch9 = p.chapitres.find((c) => c.numero === 9)!;
    expect([ch9.maitrises, ch9.total, ch9.pourcentage]).toEqual([1, 1, 100]);
  });

  it('/demo : la progression de l’étudiant fictif (activites.json), comme avant', () => {
    const p = calculerProgres({ ...entree(), espace: 'demonstration' });
    expect(p.source).toBe('scenario');
    expect(p.chapitres.map((c) => c.pourcentage)).toEqual([100, 80, 70, 60, 20, 10]);
    expect(p.global).toBe(57);
    expect(p.chapitres[0].total).toBeNull();
  });
});

describe('séance, scores et historique', () => {
  it('ordre d’une séance : à revoir (la plus ancienne d’abord), nouvelles (les siennes d’abord), puis sues', () => {
    const cartes = [...cours(), perso('perso-a', '2026-12-05T10:00:00'), perso('perso-b', '2026-12-06T10:00:00')];
    const etats = parId(
      etat('fc-03', false, '2026-12-06T08:00:00'),
      etat('fc-01', false, '2026-12-05T08:00:00'),
      etat('fc-02', true, '2026-12-06T09:00:00'),
      etat('fc-04', true, '2026-12-04T09:00:00'),
    );
    expect(ordreDeSeance(cartes, etats).map((c) => c.id)).toEqual([
      'fc-01',
      'fc-03',
      'perso-b',
      'perso-a',
      'fc-05',
      'fc-06',
      'fc-07',
      'fc-08',
      'fc-09',
      'fc-10',
      'fc-04',
      'fc-02',
    ]);
    expect(cartesARevoir(cartes, etats).map((c) => c.id)).toEqual(['fc-01', 'fc-03']);
  });

  it('sans aucune réponse, l’ordre du fichier', () => {
    expect(ordreDeSeance(cours(), {}).map((c) => c.id)).toEqual(cours().map((c) => c.id));
  });

  it('scores des QCM, le plus récent d’abord', () => {
    expect(
      scoresQcm([
        qcm('a', '2026-12-05T09:00:00', [['q01', 11, true], ['q02', 8, false]]),
        qcm('b', '2026-12-06T09:00:00', [['q01', 11, true], ['q02', 8, true], ['q03', 11, false]]),
      ]),
    ).toEqual([
      { id: 'b', le: '2026-12-06T09:00:00', titre: 'QCM ciblé', bonnes: 2, total: 3, pourcentage: 67 },
      { id: 'a', le: '2026-12-05T09:00:00', titre: 'QCM ciblé', bonnes: 1, total: 2, pourcentage: 50 },
    ]);
  });

  it('historique groupé par jour : aujourd’hui, hier, puis la date', () => {
    const session = (id: string, debut: string): SessionRevision => ({
      id,
      debut,
      fin: debut,
      activite: 'flashcards',
      titre: 'Flashcards',
      resultat: '8/10',
      mode: 'standard',
      lieu: 'maison',
      terminal: 'mobile',
    });
    const lundi = new Date(2026, 11, 7, 20, 0);
    const jours = historiqueParJour(
      [session('a', '2026-12-03T10:00:00'), session('b', '2026-12-07T08:30:00'), session('c', '2026-12-06T21:00:00'), session('d', '2026-12-07T18:00:00')],
      lundi,
    );
    expect(jours.map((j) => [j.titre, j.sessions.map((s) => s.id)])).toEqual([
      ['Aujourd’hui', ['d', 'b']],
      ['Hier', ['c']],
      ['Jeudi 3 décembre', ['a']],
    ]);
    expect(titreJour('2026-01-01T00:00:00', lundi)).toBe('Jeudi 1 janvier');
  });

  it('résumé d’une épreuve d’annales', () => {
    const r = { id: 'x', le: '', titre: 'Annales', courte: false, questions: 6, repondues: 4, dureeS: 1090 };
    expect(texteAnnales(r)).toBe('4/6 questions traitées · 18 min');
    expect(texteAnnales({ ...r, questions: 1, repondues: 1, dureeS: 10 })).toBe('1/1 question traitée · 1 min');
    // « traitées » s'accorde avec « questions » (le total), même quand aucune n'est traitée.
    expect(texteAnnales({ ...r, repondues: 0, dureeS: 40, points: 0, total: 7, note20: 0 })).toBe('0/20 (0/7 pts) · 0/6 questions traitées · 1 min');
  });
});
