import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FauxNavigateur } from '../../../testing/faux-navigateur';
import { Localisation } from '../../context/sources/localisation';
import { NAVIGATEUR } from '../../context/sources/navigateur';
import { URL_NOMINATIM } from '../../context/sources/recherche-adresse';
import { STOCKAGE, stockageMemoire } from '../../context/sources/stockage';
import { CarteLieux, participe } from './carte-lieux';
import { CENTRE_PAR_DEFAUT, Coordonnees, FABRIQUE_CARTE, OptionsCarte, PointCarte, VueCarte, ZOOM_PAR_DEFAUT } from './moteur-carte';

/** Fausse carte : retient ce qu'on lui demande, et laisse le test cliquer, déplacer un repère ou couper les tuiles. */
class FausseCarte implements VueCarte {
  points: readonly PointCarte[] = [];
  ici: unknown = null;
  vue: Coordonnees & { zoom?: number } = CENTRE_PAR_DEFAUT;
  cadrages = 0;
  detruite = false;
  constructor(
    readonly element: HTMLElement,
    readonly options: OptionsCarte,
  ) {
    this.vue = { ...options.centre, zoom: options.zoom };
  }
  afficher(points: readonly PointCarte[], ici: unknown): void {
    this.points = points;
    this.ici = ici;
  }
  centrer(point: Coordonnees, zoom?: number): void {
    this.vue = { latitude: point.latitude, longitude: point.longitude, zoom };
  }
  cadrer(): void {
    this.cadrages++;
  }
  centre(): Coordonnees {
    return { latitude: this.vue.latitude, longitude: this.vue.longitude };
  }
  ajuster(): void {}
  detruire(): void {
    this.detruite = true;
  }
}

describe('Carte de Mes lieux (OpenStreetMap)', () => {
  let fixture: ComponentFixture<CarteLieux>;
  let page: HTMLElement;
  let localisation: Localisation;
  let http: HttpTestingController;
  let cartes: FausseCarte[];
  let refus: boolean;

  const carte = () => cartes.at(-1)!;
  const stable = async () => {
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const bouton = (texte: string) =>
    [...page.querySelectorAll('button')].find((b) => b.textContent!.replace(/\s+/g, ' ').trim() === texte) as HTMLButtonElement;
  const message = () => page.querySelector('.message-carte')!.textContent!.trim();

  const creer = async (horsLigne = false) => {
    fixture = TestBed.createComponent(CarteLieux);
    fixture.componentRef.setInput('horsLigne', horsLigne);
    page = fixture.nativeElement;
    fixture.detectChanges();
    await stable();
  };

  beforeEach(async () => {
    cartes = [];
    refus = false;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: NAVIGATEUR, useValue: new FauxNavigateur() },
        { provide: STOCKAGE, useValue: stockageMemoire() },
        {
          provide: FABRIQUE_CARTE,
          useValue: (element: HTMLElement, options: OptionsCarte) => {
            if (refus) return Promise.reject(new Error('Leaflet introuvable'));
            const c = new FausseCarte(element, options);
            cartes.push(c);
            return Promise.resolve(c);
          },
        },
      ],
    });
    localisation = TestBed.inject(Localisation);
    http = TestBed.inject(HttpTestingController);
    await localisation.charger();
  });

  afterEach(() => http.verify());

  it('sans lieu : vue sur Tunis ; un clic place la maison (choisie d’abord), son repère et son cercle apparaissent', async () => {
    await creer();
    expect(cartes).toHaveLength(1);
    expect(carte().options).toMatchObject({ centre: CENTRE_PAR_DEFAUT, zoom: ZOOM_PAR_DEFAUT });
    expect(bouton('Maison').getAttribute('aria-pressed')).toBe('true');
    expect(page.querySelector('.carte-osm')!.getAttribute('aria-label')).toContain('Cliquez pour placer Maison');

    carte().options.surClic({ latitude: 36.81, longitude: 10.17 });
    await stable();
    expect(localisation.lieux().maison).toMatchObject({ latitude: 36.81, longitude: 10.17, origine: 'carte', precisionM: 0 });
    expect(carte().points).toEqual([{ lieu: 'maison', nom: 'Maison', lettre: 'M', latitude: 36.81, longitude: 10.17, rayonM: 150 }]);
    expect(message()).toBe('Maison placée sur la carte : reconnue dans un rayon de 150 m.');
    expect(bouton('Voir tous mes lieux')).toBeTruthy();
  });

  it('Campus choisi : placé au centre de la carte (clavier) ; repère glissé : déplacé ; « Voir tous mes lieux » cadre', async () => {
    await creer();
    bouton('Campus').click();
    await stable();
    expect(bouton('Campus').getAttribute('aria-pressed')).toBe('true');
    carte().centrer({ latitude: 36.838, longitude: 10.142 }, 15);
    bouton('Placer Campus au centre').click();
    await stable();
    expect(localisation.lieux().campus).toMatchObject({ latitude: 36.838, longitude: 10.142, origine: 'carte' });
    expect(message()).toBe('Campus placé sur la carte : reconnu dans un rayon de 150 m.');

    bouton('Maison').click();
    carte().options.surDeplacement('campus', { latitude: 36.839, longitude: 10.143 });
    await stable();
    expect(localisation.lieux().campus).toMatchObject({ latitude: 36.839, longitude: 10.143 });
    expect(bouton('Campus').getAttribute('aria-pressed')).toBe('true');
    expect(message()).toBe('Campus déplacé sur la carte : reconnu dans un rayon de 150 m.');

    bouton('Voir tous mes lieux').click();
    expect(carte().cadrages).toBe(1);
  });

  it('lieux déjà enregistrés : la carte les cadre à l’ouverture, avec leur rayon ; Bibliothèque est proposée la première', async () => {
    await localisation.placer('maison', { latitude: 36.8, longitude: 10.18 });
    await localisation.placer('campus', { latitude: 36.838, longitude: 10.142 });
    await localisation.reglerRayon('campus', 300);
    await creer();
    expect(carte().cadrages).toBe(1);
    expect(carte().points.map((p) => [p.lettre, p.rayonM])).toEqual([
      ['M', 150],
      ['C', 300],
    ]);
    expect(bouton('Bibliothèque').getAttribute('aria-pressed')).toBe('true');
  });

  it('recherche d’adresse : résultats, puis « Placer Bibliothèque ici » enregistre l’adresse et centre la carte', async () => {
    await creer();
    bouton('Bibliothèque').click();
    await stable();
    const champ = page.querySelector<HTMLInputElement>('#recherche-adresse')!;
    expect(page.querySelector('label[for="recherche-adresse"]')!.textContent).toContain('Chercher l’adresse de Bibliothèque');
    champ.value = 'bibliothèque nationale tunis';
    champ.dispatchEvent(new Event('input'));
    page.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    const requete = http.expectOne((r) => r.url === URL_NOMINATIM);
    expect(requete.request.params.get('q')).toBe('bibliothèque nationale tunis');
    requete.flush([
      { lat: '36.7994', lon: '10.1766', display_name: 'Bibliothèque nationale de Tunisie, Boulevard du 9 Avril, Tunis' },
      { lat: '36.85', lon: '10.2', display_name: 'Autre bibliothèque, Ariana' },
    ]);
    await stable();
    expect(page.querySelector('.message-recherche')!.textContent).toContain('2 adresses trouvées : choisissez celle de votre bibliothèque.');
    const resultats = [...page.querySelectorAll<HTMLButtonElement>('.resultat')];
    expect(resultats.map((b) => b.querySelector('.resultat-action')!.textContent!.trim())).toEqual([
      'Placer Bibliothèque ici',
      'Placer Bibliothèque ici',
    ]);
    resultats[0].click();
    await stable();
    expect(localisation.lieux().bibliotheque).toMatchObject({
      latitude: 36.7994,
      longitude: 10.1766,
      origine: 'adresse',
      adresse: 'Bibliothèque nationale de Tunisie, Boulevard du 9 Avril, Tunis',
    });
    expect(carte().vue).toEqual({ latitude: 36.7994, longitude: 10.1766, zoom: 16 });
    expect(page.querySelectorAll('.resultat')).toHaveLength(0);
    expect(message()).toBe('Bibliothèque placée à l’adresse choisie : reconnue dans un rayon de 150 m.');
  });

  it('hors ligne : un message remplace la carte et la recherche ; le réseau revenu, la carte s’ouvre', async () => {
    await creer(true);
    expect(cartes).toHaveLength(0);
    expect(page.querySelector('.carte-osm')).toBeNull();
    expect(page.querySelector('form')).toBeNull();
    expect(page.querySelector('.carte-indisponible')!.textContent).toContain('Hors ligne : pas de carte.');
    expect(page.querySelector('.carte-indisponible')!.textContent).toContain('« Utiliser ma position actuelle » reste possible');
    // Le choix du lieu reste (il servira à la carte au retour du réseau).
    expect(bouton('Campus')).toBeTruthy();

    fixture.componentRef.setInput('horsLigne', false);
    await stable();
    expect(cartes).toHaveLength(1);
    fixture.componentRef.setInput('horsLigne', true);
    await stable();
    expect(cartes[0].detruite).toBe(true);
  });

  it('tuiles qui n’arrivent pas : bandeau, la carte reste cliquable ; Leaflet introuvable : message, la recherche reste', async () => {
    await creer();
    carte().options.surTuiles(false);
    await stable();
    expect(page.querySelector('.bandeau-carte')!.textContent).toContain('Les images de la carte n’arrivent pas');
    carte().options.surTuiles(true);
    await stable();
    expect(page.querySelector('.bandeau-carte')).toBeNull();
    fixture.destroy();
    expect(cartes[0].detruite).toBe(true);

    refus = true;
    await creer();
    expect(page.querySelector('.bandeau-carte')!.textContent).toContain('La carte n’a pas pu s’ouvrir');
    expect(bouton('Placer Bibliothèque au centre') ?? bouton('Placer Maison au centre')).toBeTruthy();
    expect(page.querySelector('form')).not.toBeNull();
  });

  it('accords : « Maison placée », « Campus placé », « Bibliothèque déplacée »', () => {
    expect([participe('maison', 'placé'), participe('campus', 'placé'), participe('bibliotheque', 'déplacé')]).toEqual([
      'Maison placée',
      'Campus placé',
      'Bibliothèque déplacée',
    ]);
  });
});
