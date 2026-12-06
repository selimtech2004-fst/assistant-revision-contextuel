import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { FauxNavigateur } from '../../../testing/faux-navigateur';
import { fournirDepot, servirSuivi } from '../../../testing/depot';
import { NAVIGATEUR } from '../../context/sources/navigateur';
import { Depot } from '../../donnees/depot';
import { MoteurMemoire } from '../../donnees/moteur';
import { SuiviRevision } from '../suivi/suivi-revision';
import { SeanceFlashcards } from './seance-flashcards';

describe('séance de flashcards (cartes de la base locale)', () => {
  let seance: SeanceFlashcards;
  let http: HttpTestingController;
  let navigateur: FauxNavigateur;

  const creer = async (moteur = new MoteurMemoire()) => {
    TestBed.resetTestingModule();
    navigateur = new FauxNavigateur();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), fournirDepot(moteur), { provide: NAVIGATEUR, useValue: navigateur }],
    });
    http = TestBed.inject(HttpTestingController);
    seance = TestBed.inject(SeanceFlashcards);
    const premier = seance.preparer();
    const second = seance.preparer();
    await vi.waitFor(() => {
      servirSuivi(http);
      http.verify();
      expect(seance.total()).toBeGreaterThan(0);
    });
    await Promise.all([premier, second]);
    return moteur;
  };

  it('premier lancement : les 10 cartes du cours sont copiées dans la base, lues une seule fois, dans l’ordre du fichier', async () => {
    const moteur = await creer();
    expect(seance.total()).toBe(10);
    expect(seance.carte()?.id).toBe('fc-01');
    expect(await moteur.lister('flashcards')).toHaveLength(10);
  });

  it('retourne la carte, puis « Je sais » et « À revoir » passent à la suivante côté question ; chaque réponse est gardée', async () => {
    await creer();
    expect(seance.retournee()).toBe(false);
    seance.retourner();
    expect(seance.retournee()).toBe(true);
    seance.repondre(true);
    expect(seance.index()).toBe(1);
    expect(seance.retournee()).toBe(false);
    seance.repondre(false);
    expect([seance.su(), seance.aRevoir(), seance.minutesRestantes()]).toEqual([1, 1, 8]);
    expect(seance.cartesARevoir().map((c) => c.id)).toEqual(['fc-02']);
    await vi.waitFor(async () =>
      expect(await TestBed.inject(Depot).etatsCartes.lister()).toEqual([
        { id: 'fc-01', su: true, le: '2026-12-07T08:30:00', vues: 1 },
        { id: 'fc-02', su: false, le: '2026-12-07T08:30:00', vues: 1 },
      ]),
    );
  });

  it('se termine après 10 cartes, rejoint l’historique, et peut recommencer', async () => {
    await creer();
    for (let i = 0; i < 10; i++) seance.repondre(i % 2 === 0);
    expect(seance.terminee()).toBe(true);
    expect(seance.carte()).toBeNull();
    seance.repondre(true);
    expect(seance.su()).toBe(5);
    await vi.waitFor(() => expect(TestBed.inject(SuiviRevision).sessions()).toHaveLength(1));
    expect(TestBed.inject(SuiviRevision).sessions()[0]).toMatchObject({ activite: 'flashcards', resultat: '5/10 cartes retenues' });
    seance.recommencer();
    expect([seance.terminee(), seance.index(), seance.su()]).toEqual([false, 0, 0]);
  });

  it('séance suivante (prochain lancement) : les cartes à revoir d’abord, puis celles jamais vues, les sues à la fin', async () => {
    const moteur = await creer();
    seance.repondre(true); // fc-01 sue
    seance.repondre(false); // fc-02 à revoir
    await vi.waitFor(async () => expect(await moteur.lister('etatsCartes')).toHaveLength(2));

    await creer(moteur);
    expect(seance.cartes().map((c) => c.id)).toEqual(['fc-02', 'fc-03', 'fc-04', 'fc-05', 'fc-06', 'fc-07', 'fc-08', 'fc-09', 'fc-10', 'fc-01']);
  });

  it('une carte de l’étudiant entre dans la séance pas encore commencée, avant les cartes du cours jamais vues', async () => {
    await creer();
    const suivi = TestBed.inject(SuiviRevision);
    const carte = await suivi.ajouterCarte({ chapitre: 9, question: 'Trois dimensions du contexte ?', reponse: 'Plateforme, utilisateur, environnement.', exemple: '' });
    seance.actualiser();
    expect(seance.carte()?.id).toBe(carte.id);
    expect(seance.total()).toBe(10);
    // Séance commencée : l'ordre reste figé.
    seance.repondre(true);
    await suivi.supprimerCarte(carte.id);
    seance.actualiser();
    expect(seance.index()).toBe(1);
  });
});
