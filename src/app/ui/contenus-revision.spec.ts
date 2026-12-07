import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import matieresJson from '../../../public/data/contenus/matieres.json';

import { FICHIERS_CONTENUS } from '../../testing/contenus';
import { ListeMatieres, MATIERE_PERVASIVE, PaquetQcm, Resume } from '../modele';
import { ContenusRevision } from './contenus-revision';

describe('ContenusRevision : contenus de la matière en cours', () => {
  let http: HttpTestingController;
  let contenus: ContenusRevision;
  const matiere = (id: string) => (matieresJson as ListeMatieres).matieres.find((m) => m.id === id)!;
  const fichier = (chemin: string) => structuredClone(FICHIERS_CONTENUS[chemin]) as object;
  const servir = async (chemin: string) => (await vi.waitFor(() => http.expectOne(`data/contenus/${chemin}`))).flush(fichier(chemin));

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    contenus = TestBed.inject(ContenusRevision);
  });

  afterEach(() => http.verify());

  it('Informatique pervasive par défaut ; une autre matière relit ce qui avait été demandé', async () => {
    expect(contenus.matiere()).toBe(MATIERE_PERVASIVE);
    contenus.chargerQcm();
    contenus.chargerResumes();
    await servir('qcm.json');
    await servir('resumes.json');
    await vi.waitFor(() => expect(contenus.qcm()?.questions[0].id).toBe('q01'));

    contenus.choisirMatiere(matiere('reseaux'));
    expect(contenus.qcm()).toBeNull();
    expect(contenus.resumes()).toBeNull();
    await servir('reseaux/qcm.json');
    await servir('reseaux/resumes.json');
    await vi.waitFor(() => expect(contenus.qcm()?.questions[0].id).toBe('rx-q01'));
    expect((contenus.resumes() as Resume[]).map((r) => r.chapitre)).toEqual([1, 2, 3, 4]);
    // Même matière : rien n'est relu.
    contenus.choisirMatiere(matiere('reseaux'));
    contenus.chargerQcm();
    http.expectNone('data/contenus/reseaux/qcm.json');
  });

  it('les annales de la matière ; une matière sans annales n’en demande pas ; une réponse arrivée après le changement est ignorée', async () => {
    contenus.choisirMatiere(matiere('graphes'));
    contenus.chargerAnnales();
    await servir('graphes/annales.json');
    await vi.waitFor(() => expect(contenus.annales()?.sujets.map((s) => s.id)).toEqual(['tg-2025', 'tg-2024r']));

    contenus.chargerQcm();
    const enRetard = await vi.waitFor(() => http.expectOne('data/contenus/graphes/qcm.json'));
    contenus.choisirMatiere(matiere('probabilites'));
    enRetard.flush(fichier('graphes/qcm.json'));
    await new Promise((r) => setTimeout(r));
    expect(contenus.qcm()).toBeNull();
    await servir('probabilites/qcm.json');
    await vi.waitFor(() => expect((contenus.qcm() as PaquetQcm).questions[0].id).toBe('mp-q01'));
    await servir('probabilites/annales.json');

    // Une matière sans annales (`fichiers.annales` null) n'en demande pas.
    const sansAnnales = matiere('reseaux');
    contenus.choisirMatiere({ ...sansAnnales, fichiers: { ...sansAnnales.fichiers, annales: null } });
    http.expectNone((r) => r.url.includes('annales'));
    expect(contenus.annales()).toBeNull();
    await servir('reseaux/qcm.json');
  });
});
