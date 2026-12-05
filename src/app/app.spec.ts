import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { App } from './app';
import { routes } from './app.routes';
import { ConsoleDemo } from './demo/console-demo/console-demo';
import { AppEtudiant } from './ui/app-etudiant/app-etudiant';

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

  it('/app affiche l’écran de l’étudiant seul', async () => {
    const harness = await RouterTestingHarness.create();
    const composant = await harness.navigateByUrl('/app', AppEtudiant);
    expect(composant).toBeInstanceOf(AppEtudiant);
    expect(harness.routeNativeElement?.querySelector('app-ecran-etudiant')).not.toBeNull();
    expect(harness.routeNativeElement?.querySelector('app-panneau-contexte')).not.toBeNull();
  });

  it.each(['/', '/inconnue'])('%s mène à la console de démonstration (/demo)', async (url) => {
    const harness = await RouterTestingHarness.create();
    const composant = await harness.navigateByUrl(url, ConsoleDemo);
    expect(composant).toBeInstanceOf(ConsoleDemo);
    expect(TestBed.inject(Router).url).toBe('/demo');
  });
});
