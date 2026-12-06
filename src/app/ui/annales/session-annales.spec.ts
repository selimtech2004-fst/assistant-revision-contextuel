import { TestBed } from '@angular/core/testing';

import { FauxNavigateur } from '../../../testing/faux-navigateur';
import { NAVIGATEUR } from '../../context/sources/navigateur';
import { STOCKAGE, stockageMemoire } from '../../context/sources/stockage';
import { Depot } from '../../donnees/depot';
import { ANCIENNES_CLES, PARAMETRES } from '../../donnees/initialisation';
import { MoteurMemoire } from '../../donnees/moteur';
import { fournirDepot } from '../../../testing/depot';
import { SessionAnnales } from './session-annales';

describe('SessionAnnales : brouillon dans la base locale et chronomètre', () => {
  const numeros = [1, 2, 3, 4, 5, 6];
  let navigateur: FauxNavigateur;

  /** `ancien` : localStorage de l'ancienne version, repris au premier lancement. */
  const creer = async (ancien: Record<string, string> = {}, moteur = new MoteurMemoire()) => {
    TestBed.resetTestingModule();
    navigateur = new FauxNavigateur();
    TestBed.configureTestingModule({
      providers: [
        fournirDepot(moteur),
        { provide: STOCKAGE, useValue: stockageMemoire(ancien) },
        { provide: NAVIGATEUR, useValue: navigateur },
      ],
    });
    const session = TestBed.inject(SessionAnnales);
    await session.chargement;
    return { session, depot: TestBed.inject(Depot), moteur };
  };

  it('navigation bornée aux questions du sujet', async () => {
    const { session } = await creer();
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

  it('enregistre les réponses non vides et la question en cours, à l’heure de l’épreuve', async () => {
    const { session, depot, moteur } = await creer();
    session.aller(3, numeros);
    session.ecrire(3, 'R1 : vitesse > 15');
    session.ecrire(4, '   ');
    expect(session.modifie()).toBe(true);
    await session.enregistrer('14:47');
    expect(session.modifie()).toBe(false);
    expect(session.enregistreA()).toBe('14:47');
    expect((await depot.parametres.lire(PARAMETRES.brouillonAnnales))?.valeur).toEqual({
      question: 3,
      reponses: { '3': 'R1 : vitesse > 15' },
      enregistreA: '14:47',
    });

    // Rechargement de la page : le brouillon revient.
    const { session: suivante } = await creer({}, moteur);
    expect([suivante.question(), suivante.reponse(3), suivante.enregistreA()]).toEqual([3, 'R1 : vitesse > 15', '14:47']);
  });

  it('reprend le brouillon de l’ancienne version (localStorage), ignore les valeurs invalides', async () => {
    const { session } = await creer({
      [ANCIENNES_CLES.annales]: JSON.stringify({ question: 2, reponses: { '2': 'Réponse', x: 'non', '3': 4 }, enregistreA: '14:10' }),
    });
    expect(session.question()).toBe(2);
    expect(session.reponses()).toEqual({ '2': 'Réponse' });
    expect(session.reponse(2)).toBe('Réponse');
    expect(session.enregistreA()).toBe('14:10');
  });

  it('brouillon illisible : on repart de zéro', async () => {
    const { session } = await creer({ [ANCIENNES_CLES.annales]: '{pas du json' });
    expect([session.question(), session.reponses(), session.enregistreA()]).toEqual([1, {}, null]);
  });

  it('chronomètre : démarre une fois, horloge de l’épreuve sur l’heure du contexte, repart à la session suivante', async () => {
    const { session } = await creer();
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
