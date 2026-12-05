import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import flashcardsJson from '../../../../public/data/contenus/flashcards.json';

import { PaquetFlashcards } from '../../modele';
import { SeanceFlashcards } from './seance-flashcards';

describe('séance de flashcards', () => {
  let seance: SeanceFlashcards;
  const paquet = flashcardsJson as PaquetFlashcards;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    seance = TestBed.inject(SeanceFlashcards);
  });

  it('charge le paquet une seule fois', async () => {
    const http = TestBed.inject(HttpTestingController);
    const premier = seance.preparer();
    const second = seance.preparer();
    http.expectOne('data/contenus/flashcards.json').flush(paquet);
    await Promise.all([premier, second]);
    http.verify();
    expect(seance.total()).toBe(10);
    expect(seance.carte()?.id).toBe('fc-01');
  });

  it('retourne la carte, puis « Je sais » et « À revoir » passent à la suivante côté question', () => {
    seance.charger(paquet);
    expect(seance.retournee()).toBe(false);
    seance.retourner();
    expect(seance.retournee()).toBe(true);
    seance.repondre(true);
    expect(seance.index()).toBe(1);
    expect(seance.retournee()).toBe(false);
    seance.repondre(false);
    expect([seance.su(), seance.aRevoir(), seance.minutesRestantes()]).toEqual([1, 1, 8]);
    expect(seance.cartesARevoir().map((c) => c.id)).toEqual(['fc-02']);
  });

  it('se termine après 10 cartes et peut recommencer', () => {
    seance.charger(paquet);
    for (let i = 0; i < 10; i++) seance.repondre(i % 2 === 0);
    expect(seance.terminee()).toBe(true);
    expect(seance.carte()).toBeNull();
    seance.repondre(true);
    expect(seance.su()).toBe(5);
    seance.recommencer();
    expect([seance.terminee(), seance.index(), seance.su()]).toEqual([false, 0, 0]);
  });
});
