import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import annalesJson from '../../../../public/data/contenus/annales.json';
import indexJson from '../../../../public/data/scenarios/index.json';
import s1Json from '../../../../public/data/scenarios/scenario_s1_trajet.json';

import { R8, donneesCatalogue, donneesRegles } from '../../../testing/fabriques';
import { FauxNavigateur, POSITION_CAMPUS } from '../../../testing/faux-navigateur';
import { LecteurScenario } from '../../context/sources/lecteur-scenario';
import { Localisation } from '../../context/sources/localisation';
import { NAVIGATEUR } from '../../context/sources/navigateur';
import { ProfilEtudiant } from '../../context/sources/profil-etudiant';
import { ReglesLocales } from '../../context/sources/regles-locales';
import { SourceNavigateur } from '../../context/sources/source-navigateur';
import { STOCKAGE, stockageMemoire } from '../../context/sources/stockage';
import { AdaptationService } from '../../engine/adaptation/adaptation.service';
import { AppEtudiant } from './app-etudiant';

describe('/app : l’écran de l’étudiant seul, branché sur le navigateur', () => {
  let fixture: ComponentFixture<AppEtudiant>;
  let http: HttpTestingController;
  let faux: FauxNavigateur;
  let page: HTMLElement;
  let service: AdaptationService;

  const servir = async (url: string, corps: object) => (await vi.waitFor(() => http.expectOne(url))).flush(corps);
  const texte = (s: string) => page.querySelector(s)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const textes = (s: string) => [...page.querySelectorAll(s)].map((e) => e.textContent?.replace(/\s+/g, ' ').trim());
  const bouton = (libelle: string) =>
    [...page.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.replace(/\s+/g, ' ').trim().startsWith(libelle) || b.getAttribute('aria-label') === libelle,
    );
  const cliquer = async (libelle: string) => {
    const b = bouton(libelle);
    if (!b) throw new Error(`Bouton introuvable : ${libelle}`);
    b.click();
    await fixture.whenStable();
  };
  const ecran = () => page.querySelector<HTMLElement>('app-ecran-etudiant .ecran')!;
  const vue = () => page.querySelector('app-ecran-etudiant .vue')?.tagName.toLowerCase() ?? null;
  const panneau = () => page.querySelector<HTMLElement>('app-panneau-contexte')!;
  /** Change un réglage du panneau comme le ferait l'étudiant (menu ou curseur relâché). */
  const regler = async (selecteur: string, valeur: string) => {
    const champ = panneau().querySelector<HTMLInputElement | HTMLSelectElement>(selecteur)!;
    champ.value = valeur;
    champ.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  };

  beforeEach(async () => {
    faux = new FauxNavigateur();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: NAVIGATEUR, useValue: faux },
        { provide: STOCKAGE, useValue: stockageMemoire() },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(AdaptationService);
    fixture = TestBed.createComponent(AppEtudiant);
    page = fixture.nativeElement;
    fixture.detectChanges();
    await servir('data/rules.json', donneesRegles());
    await servir('data/contenus/activites.json', donneesCatalogue());
    await servir('data/scenarios/index.json', indexJson);
    await vi.waitFor(() => expect(service.etape()).not.toBeNull());
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
  });

  it('s’ouvre en plein écran sur l’accueil, sans console, avec le contexte réel du navigateur', async () => {
    expect(page.querySelector('app-console-demo, .frise, .journal')).toBeNull();
    expect(vue()).toBe('app-ecran-standard');
    expect(page.getAttribute('data-mode')).toBe('standard');
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(textes('app-ecran-standard .puce')).toEqual(['Maison', '45 dB', 'Wi-Fi', '80 %']);
    });
    expect(texte('app-ecran-standard .date')).toBe("AUJOURD'HUI · 08:30");
    expect(service.etape()?.contexte.terminal).toBe('mobile');
  });

  it('panneau « Contexte » replié, puis ouvert : ce que le navigateur a lu et les capteurs simulés', async () => {
    const bascule = panneau().querySelector<HTMLButtonElement>('.bascule')!;
    expect(bascule.getAttribute('aria-expanded')).toBe('false');
    expect(texte('.resume')).toBe('08:30 · Téléphone · Wi-Fi · maison');
    expect(panneau().querySelector('.contenu')).toBeNull();
    bascule.click();
    await fixture.whenStable();
    expect(bascule.getAttribute('aria-expanded')).toBe('true');
    expect(textes('.lectures dd')).toEqual([
      'Téléphone · 390 × 844',
      '08:30:00',
      'Wi-Fi',
      '80 %',
      'aucun lieu enregistré (Mon profil)',
    ]);
    expect(texte('.profil')).toBe("Profil : pas de cours · pas de date d'examen · visuel");
  });

  it('bus bruyant à 25 km/h pendant 30 s (heure réelle) : mode transport', async () => {
    panneau().querySelector<HTMLButtonElement>('.bascule')!.click();
    await fixture.whenStable();
    await regler('input[name="vitesse"]', '25');
    await regler('input[name="bruit"]', '82');
    await regler('select[name="lieu"]', 'bus');
    expect(texte('.resume')).toBe('08:30 · Téléphone · Wi-Fi · bus');
    expect(ecran().dataset['mode']).toBe('standard');
    faux.avancer(30);
    await regler('input[name="bruit"]', '83');
    expect(ecran().dataset['mode']).toBe('transport');
    expect(page.getAttribute('data-mode')).toBe('transport');
    expect(vue()).toBe('app-ecran-transport');
  });

  it('R8 créée dans /admin (autre onglet) s’applique aussitôt : bibliothèque calme → affichage complet', async () => {
    TestBed.inject(ReglesLocales).ajouter(R8);
    await fixture.whenStable();
    panneau().querySelector<HTMLButtonElement>('.bascule')!.click();
    await fixture.whenStable();
    await regler('select[name="lieu"]', 'bibliotheque');
    await regler('input[name="bruit"]', '40');
    expect(service.etape()?.decision.actives).toContain('R8');
    expect(service.configuration()?.miseEnPage).toBe('deux-colonnes');
    expect(service.configuration()?.pourquoi.regle).toBe('R8');
    // Deux colonnes : l'écran PC s'ouvre et charge les annales.
    await servir('data/contenus/annales.json', annalesJson);
    await fixture.whenStable();
    expect(page.querySelector('app-ecran-bureau')).not.toBeNull();
  });

  it('réseau coupé : hors ligne ; « Réessayer » revérifie la vraie connexion', async () => {
    faux.connecte = false;
    faux.changer('reseau');
    await fixture.whenStable();
    expect(ecran().hasAttribute('data-hors-ligne')).toBe(true);
    await cliquer('Réessayer');
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(texte('app-ecran-standard [role="status"]')).toBe('Toujours hors ligne · vérifié à 08:30');
    });
    expect(faux.verifications).toBe(0);

    faux.connecte = true;
    await cliquer('Réessayer');
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(ecran().hasAttribute('data-hors-ligne')).toBe(false);
    });
    expect(faux.verifications).toBe(1);
  });

  it('« Mon profil » : examen à J-3 et cours à 09:00 rouvrent l’accueil avec les annales en tête', async () => {
    expect(page.querySelector('.badge-j')).toBeNull();
    await cliquer('Profil');
    const champ = (nom: string, valeur: string) => {
      const i = page.querySelector<HTMLInputElement>(`input[name="${nom}"]`)!;
      i.value = valeur;
      i.dispatchEvent(new Event('input'));
    };
    champ('cours', '09:00');
    champ('examen', '2026-12-10');
    await cliquer('Enregistrer');
    expect(vue()).toBe('app-ecran-standard');
    expect(texte('.badge-j')).toBe('J-3');
    expect(service.decision()?.declenchees).toContain('R5');
    expect(service.etape()?.contexte.valeurs.tempsDisponibleMin).toBe(30);
    expect(TestBed.inject(ProfilEtudiant).profil().dateExamen).toBe('2026-12-10');
  });

  it('« Mes lieux » : le campus pris à la position actuelle est reconnu ; le panneau le montre à la place du menu', async () => {
    faux.gps = { ok: true, position: POSITION_CAMPUS };
    await cliquer('Profil');
    expect(textes('.lieu .libelle')).toEqual(['Maison', 'Campus', 'Bibliothèque']);
    await cliquer('Utiliser ma position actuelle pour Campus');
    const campus = () => page.querySelectorAll('.lieu')[1];
    await vi.waitFor(() => expect(campus().querySelector('.message-lieu')!.textContent).toBe('Position enregistrée · précision ± 15 m.'));
    await fixture.whenStable();
    expect(campus().querySelector('.ici')?.textContent).toBe('vous êtes ici');
    expect(campus().querySelector('.aide')!.textContent).toBe('enregistré le 07/12 à 08:30 · ± 15 m');
    expect(service.etape()?.contexte.valeurs.lieu).toBe('campus');

    panneau().querySelector<HTMLButtonElement>('.bascule')!.click();
    await fixture.whenStable();
    expect(textes('.lectures dd').at(-1)).toBe('Campus à 0 m · ± 15 m · confiance 0,95');
    expect(texte('.lieu-reconnu')).toBe('Campus · par la position');
    expect(panneau().querySelector('select[name="lieu"]')).toBeNull();
    expect(texte('.resume')).toBe('08:30 · Téléphone · Wi-Fi · campus');

    await cliquer('Oublier Campus');
    expect(service.etape()?.contexte.valeurs.lieu).toBe('maison');
    expect(panneau().querySelector('select[name="lieu"]')).not.toBeNull();
    expect(textes('.lectures dd').at(-1)).toBe('aucun lieu enregistré (Mon profil)');
  });

  it('« Mes lieux » : permission refusée, rien n’est enregistré, le lieu reste manuel', async () => {
    faux.gps = { ok: false, erreur: 'refusee' };
    await cliquer('Profil');
    await cliquer('Utiliser ma position actuelle pour Maison');
    await vi.waitFor(() =>
      expect(page.querySelector('.lieu .message-lieu')!.textContent).toContain('Permission refusée : autorisez la localisation'),
    );
    expect(TestBed.inject(Localisation).lieux()).toEqual({});
    expect(service.etape()?.contexte.valeurs.lieu).toBe('maison');
    expect(bouton('Oublier Maison')).toBeUndefined();
  });

  it('« Où êtes-vous ? » : la réponse de l’étudiant reste dans le panneau', async () => {
    await cliquer('Modifier le contexte détecté');
    await cliquer('Bibliothèque');
    await cliquer('Calme');
    await cliquer('Confirmer');
    expect(TestBed.inject(SourceNavigateur).capteurs()).toEqual({ lieu: 'bibliotheque', bruitDb: 45, vitesseKmh: 0 });
  });

  it('le panneau rejoue un scénario à la place du navigateur, puis revient au navigateur', async () => {
    const navigateur = TestBed.inject(SourceNavigateur);
    const lecteur = TestBed.inject(LecteurScenario);
    panneau().querySelector<HTMLButtonElement>('.bascule')!.click();
    await fixture.whenStable();
    await regler('select[name="source"]', 'S1');
    await servir('data/scenarios/scenario_s1_trajet.json', s1Json);
    await vi.waitFor(() => expect(lecteur.scenario()?.id).toBe('S1'));
    await fixture.whenStable();
    expect(navigateur.actif()).toBe(false);
    expect(texte('.resume')).toBe('Scénario S1 · 08:30 · Maison');
    expect(texte('.badge-j')).toBe('J-3');
    await cliquer('État suivant');
    await cliquer('État suivant');
    expect(ecran().dataset['mode']).toBe('transport');
    await cliquer('État suivant');
    await cliquer('État suivant');
    // Le réseau du scénario est simulé : pas de « Réessayer » sur la vraie connexion.
    expect(ecran().hasAttribute('data-hors-ligne')).toBe(true);
    expect(bouton('Réessayer')).toBeUndefined();

    await regler('select[name="source"]', 'navigateur');
    expect(navigateur.actif()).toBe(true);
    expect(ecran().dataset['mode']).toBe('standard');
    expect(texte('.resume')).toBe('08:30 · Téléphone · Wi-Fi · maison');
  });

  it('quitter /app arrête la source du navigateur', () => {
    const navigateur = TestBed.inject(SourceNavigateur);
    expect(navigateur.actif()).toBe(true);
    fixture.destroy();
    expect(navigateur.actif()).toBe(false);
    expect(faux.abonnes).toBe(0);
  });
});
