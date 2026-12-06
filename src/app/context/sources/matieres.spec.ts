import { TestBed } from '@angular/core/testing';

import { FauxNavigateur } from '../../../testing/faux-navigateur';
import { Echantillon } from '../../modele';
import { NAVIGATEUR } from './navigateur';
import { MatiereCourante } from './matiere-courante';
import { examensAVenir, matiereEnCours } from './matieres';
import { ProfilEtudiant } from './profil-etudiant';
import { SourceNavigateur } from './source-navigateur';
import { STOCKAGE, stockageMemoire } from './stockage';

const lundi = new Date(2026, 11, 7, 8, 30);
const profil = (matieres: string[], examens: Record<string, string>) => ({ matieres, examens });

describe('matière en cours (fonctions pures)', () => {
  it('examens à venir : le plus proche d’abord, une date passée ignorée, l’ordre du profil départage', () => {
    const p = profil(['pervasive', 'graphes', 'reseaux', 'test-logiciel'], {
      pervasive: '2026-12-10',
      graphes: '2026-12-01',
      reseaux: '2026-12-09',
      'test-logiciel': '2026-12-09',
    });
    expect(examensAVenir(p, lundi)).toEqual([
      { matiere: 'reseaux', date: '2026-12-09', jours: 2 },
      { matiere: 'test-logiciel', date: '2026-12-09', jours: 2 },
      { matiere: 'pervasive', date: '2026-12-10', jours: 3 },
    ]);
  });

  it('choisie dans Activités, sinon l’examen le plus proche, sinon la première suivie', () => {
    const p = profil(['pervasive', 'reseaux'], { pervasive: '2026-12-10', reseaux: '2026-12-09' });
    expect(matiereEnCours(p, null, lundi)).toEqual({ id: 'reseaux', raison: 'examen-proche', examen: '2026-12-09', jours: 2 });
    expect(matiereEnCours(p, 'pervasive', lundi)).toEqual({ id: 'pervasive', raison: 'choisie', examen: '2026-12-10', jours: 3 });
    // Une matière choisie qui n'est plus suivie ne compte plus.
    expect(matiereEnCours(p, 'graphes', lundi).id).toBe('reseaux');
    expect(matiereEnCours(profil(['graphes', 'reseaux'], {}), null, lundi)).toEqual({ id: 'graphes', raison: 'premiere', examen: null, jours: null });
    expect(matiereEnCours(profil(['reseaux'], { reseaux: '2026-12-01' }), null, lundi)).toEqual({
      id: 'reseaux',
      raison: 'premiere',
      examen: '2026-12-01',
      jours: null,
    });
  });
});

describe('MatiereCourante et source navigateur', () => {
  let faux: FauxNavigateur;
  let source: SourceNavigateur;
  let releves: Echantillon[];

  beforeEach(() => {
    faux = new FauxNavigateur();
    TestBed.configureTestingModule({
      providers: [
        { provide: NAVIGATEUR, useValue: faux },
        { provide: STOCKAGE, useValue: stockageMemoire() },
      ],
    });
    source = TestBed.inject(SourceNavigateur);
    releves = [];
    source.abonner((e) => {
      if (e.type === 'echantillon') releves.push(e.echantillon);
    });
  });

  afterEach(() => source.arreter());

  it('l’échéance d’examen du relevé est celle de la matière en cours', async () => {
    await TestBed.inject(ProfilEtudiant).enregistrer({
      nom: 'Selim',
      photo: null,
      prochainCours: null,
      matieres: ['pervasive', 'reseaux'],
      examens: { pervasive: '2026-12-10', reseaux: '2026-12-09' },
      style: 'visuel',
    });
    source.demarrer();
    expect(releves.at(-1)!.utilisateur.examenJours.valeur).toBe(2);

    const matieres = TestBed.inject(MatiereCourante);
    matieres.choisir('pervasive');
    expect(matieres.courante()).toMatchObject({ id: 'pervasive', raison: 'choisie' });
    source.reinitialiser();
    expect(releves.at(-1)!.utilisateur.examenJours.valeur).toBe(3);
  });

  it('nom d’une matière : celui de la liste, sinon son identifiant', () => {
    const matieres = TestBed.inject(MatiereCourante);
    expect(matieres.matiere('pervasive').nom).toBe('Informatique pervasive');
    expect(matieres.matiere('chimie')).toMatchObject({ nom: 'chimie', code: 'CH' });
  });
});
