import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import indexJson from '../../public/data/scenarios/index.json';

import { donneesCatalogue, donneesRegles } from '../testing/fabriques';
import { servirSuivi } from '../testing/depot';
import { App } from './app';
import { routes } from './app.routes';
import { ConsoleDemo } from './demo/console-demo/console-demo';
import { Depot } from './donnees/depot';
import { AppEtudiant } from './ui/app-etudiant/app-etudiant';
import { SuiviRevision } from './ui/suivi/suivi-revision';

describe('routes de l’application', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    });
  });

  afterEach(() => TestBed.inject(HttpTestingController).match(() => true));

  it('la coquille ne contient que le routeur', () => {
    const fixture = TestBed.createComponent(App);
    expect(fixture.nativeElement.querySelector('router-outlet')).not.toBeNull();
  });

  it('/app : premier lancement, la présentation avant l’écran de l’étudiant', async () => {
    const harness = await RouterTestingHarness.create();
    const composant = await harness.navigateByUrl('/app', AppEtudiant);
    expect(composant).toBeInstanceOf(AppEtudiant);
    const http = TestBed.inject(HttpTestingController);
    (await vi.waitFor(() => http.expectOne('data/rules.json'))).flush(donneesRegles());
    (await vi.waitFor(() => http.expectOne('data/contenus/activites.json'))).flush(donneesCatalogue());
    (await vi.waitFor(() => http.expectOne('data/scenarios/index.json'))).flush(indexJson);
    await vi.waitFor(() => {
      servirSuivi(http);
      harness.detectChanges();
      expect(harness.routeNativeElement?.querySelector('app-ecran-ouverture')).not.toBeNull();
    });
    expect(harness.routeNativeElement?.querySelector('app-ecran-etudiant')).toBeNull();
    expect(harness.routeNativeElement?.querySelector('app-panneau-contexte')).toBeNull();
  });

  it('/demo a sa propre base en mémoire ; /app et /admin partagent celle du navigateur', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/demo', ConsoleDemo);
    const depotDemo = harness.routeDebugElement!.injector.get(Depot);
    expect(depotDemo.espace).toBe('demonstration');
    expect(depotDemo.persistant).toBe(false);
    expect(harness.routeDebugElement!.injector.get(SuiviRevision)).not.toBe(TestBed.inject(SuiviRevision));
    expect(TestBed.inject(Depot).espace).toBe('etudiant');
    // Ce que /app écrit n'entre pas dans /demo.
    await TestBed.inject(Depot).profils.enregistrer({ id: 'principal', nom: 'Selim', photo: null, prochainCours: null, matieres: ['pervasive'], examens: {}, style: 'visuel' });
    expect(await depotDemo.profils.lister()).toEqual([]);
    await harness.navigateByUrl('/app', AppEtudiant);
    expect(harness.routeDebugElement!.injector.get(Depot)).toBe(TestBed.inject(Depot));
  });

  it.each(['/', '/inconnue'])('%s mène à la console de démonstration (/demo)', async (url) => {
    const harness = await RouterTestingHarness.create();
    const composant = await harness.navigateByUrl(url, ConsoleDemo);
    expect(composant).toBeInstanceOf(ConsoleDemo);
    expect(TestBed.inject(Router).url).toBe('/demo');
  });
});
