import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import reglesJson from '../../../../public/data/rules.json';
import s4Json from '../../../../public/data/scenarios/scenario_s4_erreurs.json';
import { ChargeurDonnees } from './chargeur-donnees';

describe('chargeur de données JSON', () => {
  let chargeur: ChargeurDonnees;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    chargeur = TestBed.inject(ChargeurDonnees);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lit rules.json par un chemin relatif (compatible GitHub Pages)', async () => {
    const promesse = chargeur.regles();
    http.expectOne('data/rules.json').flush(reglesJson);
    expect((await promesse).regles).toHaveLength(8);
  });

  it('refuse un rules.json sans liste de règles', async () => {
    const promesse = chargeur.regles();
    http.expectOne('data/rules.json').flush({ version: 1 });
    await expect(promesse).rejects.toThrow('rules.json invalide');
  });

  it('lit la liste des scénarios puis un scénario', async () => {
    const liste = chargeur.listeScenarios();
    http.expectOne('data/scenarios/index.json').flush([{ id: 'S4', nom: 'Capteurs défaillants', fichier: 'scenario_s4_erreurs.json' }]);
    const [ref] = await liste;
    const scenario = chargeur.scenario(ref.fichier);
    http.expectOne('data/scenarios/scenario_s4_erreurs.json').flush(s4Json);
    expect((await scenario).echantillons).toHaveLength(5);
  });

  it('refuse un scénario vide ou sans état visible', async () => {
    const vide = chargeur.scenario('vide.json');
    http.expectOne('data/scenarios/vide.json').flush({ id: 'X', echantillons: [] });
    await expect(vide).rejects.toThrow('aucun échantillon');

    const cache = chargeur.scenario('cache.json');
    http.expectOne('data/scenarios/cache.json').flush({ id: 'X', echantillons: [{ cachee: true }] });
    await expect(cache).rejects.toThrow('aucun état visible');
  });

  it('refuse un nom de fichier qui sortirait du dossier des scénarios', async () => {
    await expect(chargeur.scenario('../rules.json')).rejects.toThrow('Nom de scénario invalide');
  });

  it('remonte l’erreur si un fichier manque', async () => {
    const promesse = chargeur.scenario('absent.json');
    http.expectOne('data/scenarios/absent.json').flush('introuvable', { status: 404, statusText: 'Not Found' });
    await expect(promesse).rejects.toBeTruthy();
  });

  it('lit les contenus', async () => {
    const catalogue = chargeur.catalogue();
    const flashcards = chargeur.flashcards();
    const annales = chargeur.annales();
    const resumes = chargeur.resumes();
    http.expectOne('data/contenus/activites.json').flush({ chapitres: [], activites: [] });
    http.expectOne('data/contenus/flashcards.json').flush({ activite: 'x', cartes: [] });
    http.expectOne('data/contenus/annales.json').flush({ activite: 'x', sujets: [{ id: 's', exercices: [] }] });
    http.expectOne('data/contenus/resumes.json').flush([]);
    await Promise.all([catalogue, flashcards, annales, resumes]);
  });

  it('refuse des annales à l’ancien format (une liste de questions sans sujets)', async () => {
    const annales = chargeur.annales('graphes/annales.json');
    http.expectOne('data/contenus/graphes/annales.json').flush({ activite: 'x', questions: [] });
    await expect(annales).rejects.toThrow('graphes/annales.json invalide : « sujets » manquant.');
  });
});
