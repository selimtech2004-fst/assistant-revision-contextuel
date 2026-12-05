import { TestBed } from '@angular/core/testing';

import { FauxNavigateur } from '../../../testing/faux-navigateur';
import { NAVIGATEUR } from '../../context/sources/navigateur';
import { STOCKAGE, stockageMemoire } from '../../context/sources/stockage';
import { CLE_ANNALES, SessionAnnales } from './session-annales';

describe('SessionAnnales : brouillon dans le navigateur et chronomètre', () => {
  const numeros = [1, 2, 3, 4, 5, 6];
  let navigateur: FauxNavigateur;

  const creer = (initial: Record<string, string> = {}) => {
    const stockage = stockageMemoire(initial);
    navigateur = new FauxNavigateur();
    TestBed.configureTestingModule({
      providers: [
        { provide: STOCKAGE, useValue: stockage },
        { provide: NAVIGATEUR, useValue: navigateur },
      ],
    });
    return { session: TestBed.inject(SessionAnnales), stockage };
  };

  it('navigation bornée aux questions du sujet', () => {
    const { session } = creer();
    expect(session.question()).toBe(1);
    session.precedente(numeros);
    expect(session.question()).toBe(1);
    session.suivante(numeros);
    session.suivante(numeros);
    expect(session.question()).toBe(3);
    session.aller(6, numeros);
    session.suivante(numeros);
    expect(session.question()).toBe(6);
    session.aller(9, numeros);
    expect(session.question()).toBe(6);
    session.suivante([1, 2]);
    expect(session.question()).toBe(1);
  });

  it('enregistre les réponses non vides et la question en cours, à l’heure de l’épreuve', () => {
    const { session, stockage } = creer();
    session.aller(3, numeros);
    session.ecrire(3, 'R1 : vitesse > 15');
    session.ecrire(4, '   ');
    expect(session.modifie()).toBe(true);
    session.enregistrer('14:47');
    expect(session.modifie()).toBe(false);
    expect(session.enregistreA()).toBe('14:47');
    expect(JSON.parse(stockage.contenu.get(CLE_ANNALES)!)).toEqual({ question: 3, reponses: { '3': 'R1 : vitesse > 15' }, enregistreA: '14:47' });
  });

  it('reprend le brouillon enregistré (rechargement de la page), ignore les valeurs invalides', () => {
    const { session } = creer({
      [CLE_ANNALES]: JSON.stringify({ question: 2, reponses: { '2': 'Réponse', x: 'non', '3': 4 }, enregistreA: '14:10' }),
    });
    expect(session.question()).toBe(2);
    expect(session.reponses()).toEqual({ '2': 'Réponse' });
    expect(session.reponse(2)).toBe('Réponse');
    expect(session.enregistreA()).toBe('14:10');
  });

  it('brouillon illisible : on repart de zéro', () => {
    const { session } = creer({ [CLE_ANNALES]: '{pas du json' });
    expect([session.question(), session.reponses(), session.enregistreA()]).toEqual([1, {}, null]);
  });

  it('chronomètre : démarre une fois, horloge de l’épreuve sur l’heure du contexte, repart à la session suivante', () => {
    const { session } = creer();
    expect(session.demarree()).toBe(false);
    session.demarrer('14:00:00');
    const debut = navigateur.maintenant();
    const plus = (s: number) => new Date(debut.getTime() + s * 1000);
    expect(session.ecoulees(plus(125))).toBe(125);
    session.demarrer('15:00:00');
    expect(session.horloge(plus(47 * 60))).toBe('14:47');
    session.reinitialiserChrono();
    expect(session.demarree()).toBe(false);
    expect(session.ecoulees(plus(60))).toBe(0);
  });
});
