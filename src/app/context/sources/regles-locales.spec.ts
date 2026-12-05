import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { R8, donneesRegles } from '../../../testing/fabriques';
import { CLE_REGLES, ReglesLocales } from './regles-locales';
import { STOCKAGE, stockageMemoire } from './stockage';

describe('ReglesLocales : règles modifiées gardées dans le navigateur', () => {
  let http: HttpTestingController;
  let stockage: ReturnType<typeof stockageMemoire>;
  let service: ReglesLocales;

  const creer = async (initial: Record<string, string> = {}) => {
    stockage = stockageMemoire(initial);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: STOCKAGE, useValue: stockage }],
    });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(ReglesLocales);
    const charge = service.charger();
    http.expectOne('data/rules.json').flush(donneesRegles());
    return charge;
  };
  const enregistre = () => JSON.parse(stockage.contenu.get(CLE_REGLES)!);

  afterEach(() => http.verify());

  it('sans modification : rules.json s’applique, rien n’est écrit', async () => {
    const regles = await creer();
    expect(regles.regles).toHaveLength(7);
    expect(service.modifiees()).toBe(false);
    expect(stockage.contenu.has(CLE_REGLES)).toBe(false);
    expect(await service.charger()).toBe(regles);
  });

  it('désactiver R1 : enregistré, appliqué ; le réactiver revient à l’origine', async () => {
    await creer();
    service.basculer('R1');
    expect(service.regles()!.regles[0].active).toBe(false);
    expect(enregistre().regles[0].active).toBe(false);
    expect(service.differences()).toEqual(['R1 désactivée']);
    service.basculer('R1');
    expect(service.modifiees()).toBe(false);
    expect(stockage.contenu.has(CLE_REGLES)).toBe(false);
  });

  it('ajouter R8 puis revenir aux règles d’origine', async () => {
    await creer();
    service.ajouter(R8);
    expect(service.ajoutees()).toEqual(['R8']);
    expect(service.differences()).toEqual(['R8 ajoutée']);
    expect(enregistre().regles.at(-1).id).toBe('R8');
    service.revenirAOrigine();
    expect(service.regles()!.regles).toHaveLength(7);
    expect(service.ajoutees()).toEqual([]);
    expect(stockage.contenu.has(CLE_REGLES)).toBe(false);
  });

  it('les règles enregistrées reviennent au chargement suivant', async () => {
    const sansR3 = donneesRegles();
    sansR3.regles[2].active = false;
    const regles = await creer({ [CLE_REGLES]: JSON.stringify(sansR3) });
    expect(regles.regles[2].active).toBe(false);
    expect(service.differences()).toEqual(['R3 désactivée']);
  });

  it('une version enregistrée illisible ou invalide est ignorée', async () => {
    expect((await creer({ [CLE_REGLES]: '{"regles": "non"}' })).regles).toHaveLength(7);
    expect(service.modifiees()).toBe(false);
  });

  it('import : un rules.json valide remplace les règles ; un fichier invalide est refusé sans rien changer', async () => {
    await creer();
    const importe = donneesRegles();
    importe.regles = importe.regles.slice(0, 3);
    expect(service.importer(JSON.stringify(importe)).regles).toHaveLength(3);
    expect(service.differences()).toEqual(['R4 supprimée', 'R5 supprimée', 'R6 supprimée', 'R7 supprimée']);
    expect(() => service.importer('pas du json')).toThrow('Le fichier n’est pas du JSON valide.');
    expect(() => service.importer('{"regles": []}')).toThrow('seuilConfiance');
    expect(service.regles()!.regles).toHaveLength(3);
  });

  it('export : le rules.json en vigueur, relisible tel quel', async () => {
    await creer();
    service.basculer('R7');
    const texte = service.exporter();
    expect(texte.endsWith('}\n')).toBe(true);
    const relu = JSON.parse(texte);
    expect(relu.regles[6]).toMatchObject({ id: 'R7', active: false });
    service.revenirAOrigine();
    service.importer(texte);
    expect(service.differences()).toEqual(['R7 désactivée']);
  });

  it('un autre onglet modifie les règles : le changement arrive tout de suite (événement « storage »)', async () => {
    await creer();
    const autre = donneesRegles();
    autre.regles[1].active = false;
    stockage.contenu.set(CLE_REGLES, JSON.stringify(autre));
    window.dispatchEvent(new StorageEvent('storage', { key: CLE_REGLES }));
    expect(service.regles()!.regles[1].active).toBe(false);
    stockage.contenu.delete(CLE_REGLES);
    window.dispatchEvent(new StorageEvent('storage', { key: CLE_REGLES }));
    expect(service.modifiees()).toBe(false);
  });
});
