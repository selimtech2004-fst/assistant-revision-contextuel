import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { EnvironmentInjector, createEnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { FichierRegles, Parametre, RegleEnregistree } from '../../modele';
import { CANAL_DIFFUSION, CanalDonnees } from '../../donnees/canal';
import { ANCIENNES_CLES, PARAMETRES, assemblerRegles } from '../../donnees/initialisation';
import { MoteurMemoire } from '../../donnees/moteur';
import { R8, donneesRegles } from '../../../testing/fabriques';
import { FauxCanal, fournirDepot } from '../../../testing/depot';
import { ReglesLocales } from './regles-locales';
import { STOCKAGE, stockageMemoire } from './stockage';

describe('ReglesLocales : règles modifiées gardées dans la base locale', () => {
  let http: HttpTestingController;
  let moteur: MoteurMemoire;
  let canal: FauxCanal;
  let service: ReglesLocales;

  const creer = async (
    options: { moteur?: MoteurMemoire; ancien?: Record<string, string>; publie?: FichierRegles; canal?: FauxCanal } = {},
  ) => {
    TestBed.resetTestingModule();
    moteur = options.moteur ?? new MoteurMemoire();
    canal = options.canal ?? new FauxCanal();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        fournirDepot(moteur),
        { provide: STOCKAGE, useValue: stockageMemoire(options.ancien ?? {}) },
        { provide: CANAL_DIFFUSION, useValue: canal },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(ReglesLocales);
    const charge = service.charger();
    http.expectOne('data/rules.json').flush(options.publie ?? donneesRegles());
    return charge;
  };
  /** rules.json recomposé depuis la base, une fois les écritures finies. */
  const enBase = async () => {
    await service.enregistrement();
    const regles = (await moteur.lister('regles')) as RegleEnregistree[];
    const entete = (await moteur.lire('parametres', PARAMETRES.reglesFichier)) as Parametre | undefined;
    return assemblerRegles(regles, entete ?? null);
  };

  afterEach(() => http.verify());

  it('premier lancement : rules.json est copié dans la base, et rien n’est « modifié »', async () => {
    const regles = await creer();
    expect(regles.regles).toHaveLength(8);
    expect(service.modifiees()).toBe(false);
    expect(await enBase()).toEqual(regles);
    expect(await service.charger()).toBe(regles);
  });

  it('désactiver R1 : écrit dans la base et annoncé aux autres onglets ; le réactiver revient à l’origine', async () => {
    await creer();
    service.basculer('R1');
    expect(service.regles()!.regles[0].active).toBe(false);
    expect((await enBase())!.regles[0].active).toBe(false);
    expect(canal.envoyes).toEqual(['regles']);
    expect(service.differences()).toEqual(['R1 désactivée']);
    service.basculer('R1');
    expect(service.modifiees()).toBe(false);
    expect((await enBase())!.regles[0].active).toBe(true);
  });

  it('ajouter R8 puis revenir aux règles d’origine', async () => {
    await creer();
    service.ajouter(R8);
    expect(service.ajoutees()).toEqual(['R8']);
    expect(service.differences()).toEqual(['R8 ajoutée']);
    // L'ordre du fichier est gardé (la base, elle, range par identifiant).
    expect((await enBase())!.regles.map((r) => r.id)).toEqual(['R1', 'R1b', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8']);
    service.revenirAOrigine();
    expect(service.regles()!.regles).toHaveLength(8);
    expect(service.ajoutees()).toEqual([]);
    expect((await enBase())!.regles).toHaveLength(8);
  });

  it('les règles modifiées reviennent au lancement suivant', async () => {
    await creer();
    service.basculer('R3');
    await service.enregistrement();
    const memeBase = moteur;
    http.verify();

    await creer({ moteur: memeBase });
    expect(service.regles()!.regles[3].active).toBe(false);
    expect(service.differences()).toEqual(['R3 désactivée']);
  });

  it('reprend les règles modifiées par l’ancienne version (localStorage), si elles sont valides', async () => {
    const sansR3 = donneesRegles();
    sansR3.regles[3].active = false;
    const regles = await creer({ ancien: { [ANCIENNES_CLES.regles]: JSON.stringify(sansR3) } });
    expect(regles.regles[3].active).toBe(false);
    expect(service.differences()).toEqual(['R3 désactivée']);
    http.verify();

    expect((await creer({ ancien: { [ANCIENNES_CLES.regles]: '{"regles": "non"}' } })).regles).toHaveLength(8);
    expect(service.modifiees()).toBe(false);
  });

  it('règles de la base invalides : rules.json s’applique', async () => {
    await creer();
    await service.enregistrement();
    await moteur.ecrire('regles', { id: 'R1', nom: 'abîmée' } as never, 'remplacement');
    http.verify();
    await creer({ moteur });
    expect(service.modifiees()).toBe(false);
    expect(service.regles()!.regles).toHaveLength(8);
  });

  it('rules.json republié alors que rien n’avait été modifié : la nouvelle version s’applique et remplace la copie', async () => {
    await creer();
    await service.enregistrement();
    http.verify();
    const nouveau = donneesRegles();
    nouveau.seuilConfiance = 0.65;
    const regles = await creer({ moteur, publie: nouveau });
    expect(regles.seuilConfiance).toBe(0.65);
    expect(service.modifiees()).toBe(false);
    expect((await enBase())!.seuilConfiance).toBe(0.65);
  });

  it('import : un rules.json valide remplace les règles ; un fichier invalide est refusé sans rien changer', async () => {
    await creer();
    const importe = donneesRegles();
    importe.regles = importe.regles.slice(0, 4);
    expect(service.importer(JSON.stringify(importe)).regles).toHaveLength(4);
    expect(service.differences()).toEqual(['R4 supprimée', 'R5 supprimée', 'R6 supprimée', 'R7 supprimée']);
    expect(() => service.importer('pas du json')).toThrow('Le fichier n’est pas du JSON valide.');
    expect(() => service.importer('{"regles": []}')).toThrow('seuilConfiance');
    expect(service.regles()!.regles).toHaveLength(4);
    expect((await enBase())!.regles).toHaveLength(4);
  });

  it('export : le rules.json en vigueur, relisible tel quel', async () => {
    await creer();
    service.basculer('R7');
    const texte = service.exporter();
    expect(texte.endsWith('}\n')).toBe(true);
    const relu = JSON.parse(texte);
    expect(relu.regles[7]).toMatchObject({ id: 'R7', active: false });
    service.revenirAOrigine();
    service.importer(texte);
    expect(service.differences()).toEqual(['R7 désactivée']);
  });

  it('un autre onglet modifie les règles : celui-ci les relit dans la base dès le message', async () => {
    await creer();
    const ici = service;
    // Autre onglet (/admin) : même base, un autre canal sur le même réseau.
    const onglet = createEnvironmentInjector(
      [ReglesLocales, CanalDonnees, { provide: CANAL_DIFFUSION, useValue: canal.voisin() }],
      TestBed.inject(EnvironmentInjector),
    );
    const admin = onglet.get(ReglesLocales);
    await admin.charger();
    admin.basculer('R2');
    await admin.enregistrement();
    await vi.waitFor(() => expect(ici.regles()!.regles[2].active).toBe(false));
    expect(ici.differences()).toEqual(['R2 désactivée']);
    admin.revenirAOrigine();
    await admin.enregistrement();
    await vi.waitFor(() => expect(ici.modifiees()).toBe(false));
    onglet.destroy();
  });
});
