import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import indexJson from '../../../../public/data/scenarios/index.json';
import s1Json from '../../../../public/data/scenarios/scenario_s1_trajet.json';
import s4Json from '../../../../public/data/scenarios/scenario_s4_erreurs.json';

import { donneesCatalogue, donneesRegles } from '../../../testing/fabriques';
import { LecteurScenario } from '../../context/sources/lecteur-scenario';
import { ReglesLocales } from '../../context/sources/regles-locales';
import { servirSuivi } from '../../../testing/depot';
import { FOURNISSEURS_DEMONSTRATION } from '../fournisseurs-demo';
import { STOCKAGE, stockageMemoire } from '../../context/sources/stockage';
import { ConsoleDemo } from './console-demo';

const PAUSE_R2 = 'Pause sur R2 : en attente de la réponse de l’étudiant (Activer ou Plus tard).';

describe('console de démonstration (/demo)', () => {
  let fixture: ComponentFixture<ConsoleDemo>;
  let http: HttpTestingController;
  let lecteur: LecteurScenario;
  let page: HTMLElement;

  const servir = async (url: string, corps: object) => (await vi.waitFor(() => http.expectOne(url))).flush(corps);
  const texte = (selecteur: string) => page.querySelector(selecteur)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const noeuds = () => [...page.querySelectorAll<HTMLButtonElement>('.frise button')];
  const bouton = (libelle: string) =>
    [...page.querySelectorAll<HTMLButtonElement>('button')].find((b) => {
      const t = b.textContent?.replace(/\s+/g, ' ').trim() ?? '';
      return t === libelle || t.startsWith(`${libelle} `);
    })!;
  const cliquer = async (b: HTMLElement) => {
    b.click();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: STOCKAGE, useValue: stockageMemoire() },
        // Comme la route /demo : données de l'étudiant fictif en mémoire.
        ...FOURNISSEURS_DEMONSTRATION,
      ],
    });
    http = TestBed.inject(HttpTestingController);
    lecteur = TestBed.inject(LecteurScenario);
    fixture = TestBed.createComponent(ConsoleDemo);
    page = fixture.nativeElement;
    fixture.detectChanges();
    await servir('data/rules.json', donneesRegles());
    await servir('data/contenus/activites.json', donneesCatalogue());
    await servir('data/scenarios/index.json', indexJson);
    await servir('data/scenarios/scenario_s1_trajet.json', s1Json);
    await vi.waitFor(() => expect(lecteur.etat()).toBe(0));
    await fixture.whenStable();
  });

  afterEach(() => {
    vi.useRealTimers();
    servirSuivi(http);
    http.verify();
  });

  it('ouvre S1 sur son premier état : frise de 8 états, valeurs P/U/E, décision R5, journal', () => {
    expect(page.getAttribute('data-mode')).toBe('console');
    expect(texte('.fichier')).toBe('scenario_s1_trajet.json · 8 états');
    expect(noeuds().map((n) => n.querySelector('.noeud-code')!.textContent)).toEqual([
      'R5', 'stable', 'R1', 'R2', 'R3', 'HYS', 'CONF', 'R6',
    ]);
    expect(noeuds()[0].getAttribute('aria-current')).toBe('step');
    expect(texte('.heure')).toBe('08:30');
    expect([...page.querySelectorAll('.dimension h2')].map((h) => h.textContent)).toEqual(['Plateforme', 'Utilisateur', 'Environnement']);
    expect(texte('.decision .code')).toBe('R5');
    expect(texte('.decision-nom')).toBe('Examen proche');
    expect(texte('.confiance .ligne-valeur')).toBe('0,95');
    expect(texte('.journal li')).toContain('Examen proche');
    expect(texte('.pastille')).toBe('Standard');
    expect(page.querySelector('.telephone-ecran app-ecran-etudiant')).not.toBeNull();
    expect(texte('.legende-texte')).toContain('les annales passent en tête');
  });

  it('un clic direct sur 08:42, sans Lecture : le téléphone passe en mode transport', async () => {
    const telephone = () => page.querySelector<HTMLElement>('app-ecran-etudiant .ecran')!;
    const vue = () => page.querySelector('app-ecran-etudiant .vue')!.tagName.toLowerCase();
    expect(telephone().dataset['mode']).toBe('standard');
    await cliquer(noeuds()[2]);
    expect(lecteur.enLecture()).toBe(false);
    expect(texte('.heure')).toBe('08:42');
    expect(noeuds()[2].getAttribute('aria-current')).toBe('step');
    expect(telephone().dataset['mode']).toBe('transport');
    expect(vue()).toBe('app-ecran-transport');
    expect(texte('app-ecran-etudiant .titre')).toBe('MODE TRANSPORT');
    expect(texte('.pastille')).toBe('Transport');
    expect(texte('.decision .code')).toBe('R1');
    // La mesure cachée de 08:41:30 a été rejouée : R1 a bien tenu 30 s.
    expect(texte('.journal')).toContain('08:41:30');
    expect(texte('.decision-condition')).toContain('stable 30 s');
  });

  it('… même si « Pourquoi ? » était ouvert sur le téléphone, et en revenant de 08:58', async () => {
    const vue = () => page.querySelector('app-ecran-etudiant .vue')!.tagName.toLowerCase();
    await cliquer(bouton('Pourquoi ?'));
    expect(vue()).toBe('app-ecran-pourquoi');
    await cliquer(noeuds()[2]);
    expect(vue()).toBe('app-ecran-transport');

    await cliquer(noeuds()[7]);
    expect(vue()).toBe('app-ecran-fin-session');
    await cliquer(noeuds()[2]);
    expect(vue()).toBe('app-ecran-transport');
  });

  it('un clic sur la frise saute à l’état ; R2 affiche le message de pause, « Activer » sur le téléphone l’efface', async () => {
    await cliquer(noeuds()[3]);
    expect(texte('.heure')).toBe('08:45');
    expect(texte('.attente')).toContain(PAUSE_R2);
    expect(texte('.lecture')).toBe('En attente');
    expect(page.querySelector<HTMLButtonElement>('.lecture')!.disabled).toBe(true);
    expect(texte('.pastille')).toBe('Transport · éco proposé');
    expect(texte('app-ecran-etudiant .bandeau h2')).toBe('Activer le mode économie ?');

    await cliquer(bouton('Activer'));
    expect(page.querySelector('.attente')!.children).toHaveLength(0);
    expect(texte('.journal li')).toContain('Mode économie activé');
    expect(page.querySelector('app-ecran-etudiant .ecran')!.hasAttribute('data-economie')).toBe(true);
  });

  it('en avant, les réponses restent ; en arrière, le scénario est rejoué', async () => {
    await cliquer(noeuds()[3]);
    await cliquer(bouton('Activer'));
    await cliquer(page.querySelector<HTMLButtonElement>('[aria-label="État suivant"]')!);
    expect(texte('.heure')).toBe('08:48');
    expect(texte('.pastille')).toBe('Transport · éco · hors ligne');

    await cliquer(page.querySelector<HTMLButtonElement>('[aria-label="État précédent"]')!);
    expect(texte('.heure')).toBe('08:45');
    expect(texte('.pastille')).toBe('Transport · éco proposé');
    expect(texte('.attente')).toContain(PAUSE_R2);
  });

  it('lecture : un état toutes les 5 s, arrêt sur R2, reprise après la réponse ; Pause arrête', () => {
    // Horloge simulée : le rafraîchissement se fait à la main (whenStable attendrait une minuterie figée).
    vi.useFakeTimers();
    const avancer = (ms: number) => {
      vi.advanceTimersByTime(ms);
      fixture.detectChanges();
    };
    const appuyer = (b: HTMLElement) => {
      b.click();
      fixture.detectChanges();
    };
    appuyer(page.querySelector<HTMLButtonElement>('.lecture')!);
    expect(texte('.lecture')).toBe('Pause');
    avancer(5000);
    expect(texte('.heure')).toBe('08:38');

    avancer(10_000);
    expect(texte('.heure')).toBe('08:45');
    avancer(20_000);
    expect(texte('.heure')).toBe('08:45');
    expect(texte('.attente')).toContain(PAUSE_R2);

    appuyer(bouton('Plus tard'));
    expect(texte('.lecture')).toBe('Pause');
    avancer(5000);
    expect(texte('.heure')).toBe('08:48');

    appuyer(page.querySelector<HTMLButtonElement>('.lecture')!);
    avancer(20_000);
    expect(texte('.heure')).toBe('08:48');
    expect(texte('.lecture')).toBe('Lecture');
  });

  it('lecture : entre deux états, l’horloge défile en accéléré avec la mention « temps accéléré » ; en pause, elle s’arrête où elle est', () => {
    vi.useFakeTimers();
    const avancer = (ms: number) => {
      vi.advanceTimersByTime(ms);
      fixture.detectChanges();
    };
    const lecture = () => {
      page.querySelector<HTMLButtonElement>('.lecture')!.click();
      fixture.detectChanges();
    };
    expect(page.querySelector('.accelere')).toBeNull();
    lecture();
    expect(texte('.accelere')).toBe("TEMPS ACCÉLÉRÉ · ×96 jusqu'à 08:38");
    expect(texte('.heure')).toBe('08:30');
    avancer(2500);
    expect(texte('.heure')).toBe('08:34');
    expect(texte('.instant-texte .lieu')).toBe('Maison');
    avancer(2500);
    expect(texte('.heure')).toBe('08:38');
    expect(texte('.accelere')).toBe("TEMPS ACCÉLÉRÉ · ×48 jusqu'à 08:42");
    avancer(1500);
    expect(texte('.heure')).toBe('08:39');
    lecture();
    expect(page.querySelector('.accelere')).toBeNull();
    expect(texte('.heure')).toBe('08:39');
  });

  it('lecture : une minute de plus sans règle ne change pas la carte Décision (R3 reste affichée à 08:49)', async () => {
    await cliquer(noeuds()[4]);
    expect(texte('.decision .code')).toBe('R3');
    vi.useFakeTimers();
    const avancer = (ms: number) => {
      vi.advanceTimersByTime(ms);
      fixture.detectChanges();
    };
    page.querySelector<HTMLButtonElement>('.lecture')!.click();
    // 08:48 → 08:50 en 5 s : 08:49:00 à 2,5 s (relevé « heure seule »), mesure cachée 08:49:20 à 3,33 s.
    avancer(2600);
    expect(texte('.heure')).toBe('08:49');
    expect(texte('.decision .code')).toBe('R3');
    avancer(800);
    expect(texte('.decision .code')).toBe('HYS');
    page.querySelector<HTMLButtonElement>('.lecture')!.click();
  });

  it('08:53 : « Où êtes-vous ? » sur le téléphone ; « Campus » puis Confirmer lève l’affichage sûr', async () => {
    await cliquer(noeuds()[6]);
    expect(texte('.decision .code')).toBe('CONF');
    expect(texte('.pastille')).toBe('Affichage sûr');
    expect(page.querySelector('.confiance .ligne-valeur')!.classList).toContain('faible');
    expect(bouton('Confirmer').disabled).toBe(true);

    await cliquer(bouton('Campus'));
    await cliquer(bouton('Confirmer'));
    expect(texte('.pastille')).toBe('Standard');
    expect(texte('.decision .code')).toBe('R1↓');
    // Le plus récent en haut : fin de R1b (58 dB) juste après la sortie de R1.
    const journal = [...page.querySelectorAll('.journal li')].slice(0, 2).map((li) => li.textContent!);
    expect(journal[0]).toContain('Fin de « Lieu bruyant »');
    expect(journal[1]).toContain('Sortie du mode transport');
  });

  it('lien vers /admin ; des règles modifiées (autre onglet) s’appliquent aussitôt : frise, téléphone et pastille', async () => {
    expect(page.querySelector('a[href="admin"]')!.textContent).toBe('Règles (/admin)');
    expect(page.querySelector('.pilule-regles')).toBeNull();
    await cliquer(noeuds()[2]);
    const telephone = () => page.querySelector<HTMLElement>('app-ecran-etudiant .ecran')!;
    expect(telephone().dataset['mode']).toBe('transport');
    TestBed.inject(ReglesLocales).basculer('R1');
    await fixture.whenStable();
    expect(texte('.heure')).toBe('08:42');
    expect(telephone().dataset['mode']).toBe('standard');
    expect(noeuds().map((n) => n.querySelector('.noeud-code')!.textContent)).toEqual([
      'R5', 'stable', 'stable', 'R2', 'R3', 'R3↓', 'CONF', 'R6',
    ]);
    expect(texte('.pilule-regles')).toBe('Règles modifiées · R1 désactivée');
    TestBed.inject(ReglesLocales).revenirAOrigine();
    await fixture.whenStable();
    expect(telephone().dataset['mode']).toBe('transport');
    expect(page.querySelector('.pilule-regles')).toBeNull();
  });

  it('change de scénario depuis l’en-tête', async () => {
    const choix = page.querySelector<HTMLSelectElement>('.boite-scenario select')!;
    choix.value = 'S4';
    choix.dispatchEvent(new Event('change'));
    await servir('data/scenarios/scenario_s4_erreurs.json', s4Json);
    await vi.waitFor(() => expect(lecteur.scenario()?.id).toBe('S4'));
    await fixture.whenStable();
    expect(noeuds()).toHaveLength(5);
    expect(texte('.fichier')).toBe('scenario_s4_erreurs.json · 5 états');
    expect(noeuds().map((n) => n.querySelector('.noeud-code')!.textContent)).toEqual(['R1b', 'ACQ', 'ACQ', 'CONF', 'ETU']);
  });
});

describe('console de démonstration : données absentes', () => {
  it('affiche une erreur lisible', async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), ...FOURNISSEURS_DEMONSTRATION] });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ConsoleDemo);
    fixture.detectChanges();
    (await vi.waitFor(() => http.expectOne('data/rules.json'))).flush('absent', { status: 404, statusText: 'Not Found' });
    http.match(() => true);
    await vi.waitFor(() => expect(fixture.nativeElement.querySelector('[role="alert"]')).not.toBeNull());
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('Impossible de charger les données de démonstration');
  });
});
