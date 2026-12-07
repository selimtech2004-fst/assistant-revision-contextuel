import { TestBed } from '@angular/core/testing';

import { FauxNavigateur } from '../../../testing/faux-navigateur';
import { NAVIGATEUR } from '../../context/sources/navigateur';
import { STOCKAGE, stockageMemoire } from '../../context/sources/stockage';
import { Depot } from '../../donnees/depot';
import { ANCIENNES_CLES, PARAMETRES } from '../../donnees/initialisation';
import { MoteurMemoire } from '../../donnees/moteur';
import { fournirDepot } from '../../../testing/depot';
import { BrouillonAnnales, SessionAnnales, validerBrouillon } from './session-annales';

describe('SessionAnnales : brouillon par sujet, chronomètre avec pause, reprise', () => {
  const ids = ['1a', '1b', '1c', '2a'];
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
  const brouillonEnBase = async (depot: Depot) => (await depot.parametres.lire(PARAMETRES.brouillonAnnales))?.valeur as BrouillonAnnales;

  it('navigation bornée aux questions de l’épreuve', async () => {
    const { session } = await creer();
    session.ouvrir('ip-2025', 1);
    expect(session.question()).toBeNull();
    // Aucune question choisie : la première ; rien avant elle.
    session.precedente(ids);
    expect(session.question()).toBeNull();
    session.suivante(ids);
    expect(session.question()).toBe('1b');
    session.suivante(ids);
    expect(session.question()).toBe('1c');
    session.aller('2a', ids);
    session.suivante(ids);
    expect(session.question()).toBe('2a');
    session.aller('9z', ids);
    expect(session.question()).toBe('2a');
  });

  it('chronomètre sur l’horloge de l’application : pause, reprise, temps gardé à la fermeture', async () => {
    const { session, depot } = await creer();
    session.ouvrir('ip-2025', null);
    expect(session.ecoulees(navigateur.maintenant())).toBe(0);
    session.demarrer();
    navigateur.avancer(600);
    expect(session.ecoulees(navigateur.maintenant())).toBe(600);
    session.pause();
    expect(session.enCours()).toBe(false);
    navigateur.avancer(300);
    expect(session.ecoulees(navigateur.maintenant())).toBe(600);
    session.demarrer();
    navigateur.avancer(60);
    await session.fermer('14:11');
    expect(session.epreuve()).toBeNull();
    expect((await brouillonEnBase(depot)).sujets['ip-2025'].chronos).toEqual({ complet: 660 });

    // Rouverte : le chronomètre reprend à 11 min, la partie 1 a son propre temps.
    session.ouvrir('ip-2025', null);
    expect(session.ecoulees(navigateur.maintenant())).toBe(660);
    session.ouvrir('ip-2025', 1);
    expect(session.ecoulees(navigateur.maintenant())).toBe(0);
  });

  it('réponses partagées entre le sujet complet et ses parties, gardées par sujet', async () => {
    const { session, depot } = await creer();
    session.ouvrir('ip-2025', 1);
    session.ecrire('1a', 'Le contexte');
    session.ecrire('1b', '1');
    expect(session.modifie()).toBe(true);
    await session.enregistrer('08:31');
    expect(session.modifie()).toBe(false);
    session.ouvrir('tg-2025', null);
    expect(session.reponses()).toEqual({});
    session.ouvrir('ip-2025', null);
    expect(session.reponses()).toEqual({ '1a': 'Le contexte', '1b': '1' });
    const brouillon = await brouillonEnBase(depot);
    expect(brouillon.dernier).toEqual({ sujet: 'ip-2025', partie: 1 });
    expect(brouillon.sujets['ip-2025']).toMatchObject({ reponses: { '1a': 'Le contexte', '1b': '1' }, enregistreA: '08:31' });
  });

  it('relu après un rechargement ; « Recommencer » efface les réponses et le temps du sujet', async () => {
    const moteur = new MoteurMemoire();
    const { session } = await creer({}, moteur);
    session.ouvrir('rx-2024r', null);
    session.ecrire('1a', 'faux');
    session.demarrer();
    navigateur.avancer(120);
    await session.fermer('10:02');

    const relue = (await creer({}, moteur)).session;
    expect(relue.brouillons()['rx-2024r']).toMatchObject({ reponses: { '1a': 'faux' }, chronos: { complet: 120 } });
    await relue.recommencer('rx-2024r', '10:05');
    expect(relue.brouillons()['rx-2024r']).toBeUndefined();
  });

  it('un brouillon d’avant les sujets corrigés (version 1, repris de localStorage) est laissé de côté', async () => {
    const ancien = { [ANCIENNES_CLES.annales]: JSON.stringify({ question: 3, reponses: { '3': 'Deux règles ECA' }, enregistreA: '14:20' }) };
    const { session } = await creer(ancien);
    expect(session.brouillons()).toEqual({});
    expect(validerBrouillon({ version: 2, sujets: { x: { reponses: { a: 'b', c: 3 }, chronos: { complet: -1, p1: 30 }, question: 4 } }, dernier: { sujet: 'x', partie: 'p' } })).toEqual({
      version: 2,
      sujets: { x: { reponses: { a: 'b' }, question: null, chronos: { p1: 30 }, enregistreA: null } },
      dernier: null,
    });
  });
});
