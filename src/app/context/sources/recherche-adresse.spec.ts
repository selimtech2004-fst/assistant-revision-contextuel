import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { RechercheAdresse, URL_NOMINATIM, lireResultats } from './recherche-adresse';

/** Réponse de Nominatim (format jsonv2), raccourcie. */
const REPONSE = [
  { lat: '36.8379', lon: '10.1428', display_name: 'Faculté des Sciences de Tunis, Campus universitaire El Manar, Tunis' },
  { lat: 'abc', lon: '10', display_name: 'Coordonnées illisibles' },
  { lat: '36.80', lon: '10.18', display_name: '' },
  { lat: '36.80', lon: '10.18', display_name: 'Avenue Habib Bourguiba, Tunis' },
];

describe('Recherche d’adresse (Nominatim, OpenStreetMap)', () => {
  let http: HttpTestingController;
  let recherche: RechercheAdresse;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    recherche = TestBed.inject(RechercheAdresse);
  });

  afterEach(() => http.verify());

  it('lit les résultats valides, au plus 5 ; une réponse abîmée ne donne rien', () => {
    expect(lireResultats(REPONSE)).toEqual([
      { nom: 'Faculté des Sciences de Tunis, Campus universitaire El Manar, Tunis', latitude: 36.8379, longitude: 10.1428 },
      { nom: 'Avenue Habib Bourguiba, Tunis', latitude: 36.8, longitude: 10.18 },
    ]);
    expect(lireResultats(Array.from({ length: 8 }, () => REPONSE[0]))).toHaveLength(5);
    expect(lireResultats({ erreur: 'x' })).toEqual([]);
  });

  it('seul le texte tapé part, en français, 5 résultats au plus', async () => {
    const r = recherche.chercher('  faculté des sciences tunis ');
    const requete = http.expectOne((req) => req.url === URL_NOMINATIM);
    expect(requete.request.params.get('q')).toBe('faculté des sciences tunis');
    expect(requete.request.params.get('format')).toBe('jsonv2');
    expect(requete.request.params.get('limit')).toBe('5');
    expect(requete.request.params.get('accept-language')).toBe('fr');
    expect(requete.request.params.keys().sort()).toEqual(['accept-language', 'format', 'limit', 'q']);
    requete.flush(REPONSE);
    expect(await r).toEqual({ ok: true, resultats: lireResultats(REPONSE) });
  });

  it('trop court, rien trouvé, sans réseau, trop de recherches : un message, jamais d’exception', async () => {
    expect(await recherche.chercher('ab')).toEqual({ ok: false, message: 'Tapez au moins 3 caractères (rue, ville, nom du lieu).' });
    http.expectNone(() => true);

    const vide = recherche.chercher('rue inexistante');
    (await vi.waitFor(() => http.expectOne((req) => req.url === URL_NOMINATIM))).flush([]);
    expect((await vide).ok).toBe(false);
    expect(await vide).toMatchObject({ message: expect.stringContaining('Aucune adresse trouvée pour « rue inexistante »') });

    const sansReseau = recherche.chercher('Tunis');
    (await vi.waitFor(() => http.expectOne((req) => req.url === URL_NOMINATIM), { timeout: 2000 })).error(new ProgressEvent('error'), {
      status: 0,
      statusText: 'Unknown Error',
    });
    expect(await sansReseau).toMatchObject({ ok: false, message: expect.stringContaining('sans réseau') });

    const tropDeRecherches = recherche.chercher('Tunis');
    (await vi.waitFor(() => http.expectOne((req) => req.url === URL_NOMINATIM), { timeout: 2000 })).flush('', {
      status: 429,
      statusText: 'Too Many Requests',
    });
    expect(await tropDeRecherches).toMatchObject({ ok: false, message: expect.stringContaining('Trop de recherches') });
  });

  it('au plus une recherche par seconde (règle d’usage de Nominatim)', async () => {
    const premiere = recherche.chercher('Tunis');
    const debut = Date.now();
    http.expectOne((req) => req.url === URL_NOMINATIM).flush(REPONSE);
    await premiere;
    const seconde = recherche.chercher('Ariana');
    http.expectNone((req) => req.url === URL_NOMINATIM);
    (await vi.waitFor(() => http.expectOne((req) => req.url === URL_NOMINATIM), { timeout: 2000 })).flush(REPONSE);
    await seconde;
    expect(Date.now() - debut).toBeGreaterThanOrEqual(950);
  });
});
