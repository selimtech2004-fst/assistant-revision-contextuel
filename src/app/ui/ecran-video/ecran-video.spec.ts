import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import s1Json from '../../../../public/data/scenarios/scenario_s1_trajet.json';
import videosJson from '../../../../public/data/contenus/videos.json';

import { fournirDepot } from '../../../testing/depot';
import { donneesCatalogue, donneesRegles } from '../../../testing/fabriques';
import { FauxNavigateur } from '../../../testing/faux-navigateur';
import { LecteurScenario } from '../../context/sources/lecteur-scenario';
import { taille } from '../../donnees/telechargements';
import { NAVIGATEUR } from '../../context/sources/navigateur';
import { STOCKAGE, stockageMemoire } from '../../context/sources/stockage';
import { AdaptationService } from '../../engine/adaptation/adaptation.service';
import { CatalogueVideos, EtapeAssistant, Scenario, Video } from '../../modele';
import { PositionsVideo } from '../video/positions-video';
import { texteDuree } from '../video/videos';
import { EcranVideo } from './ecran-video';

const VTT = 'WEBVTT\n\n00:00.000 --> 00:04.000\nLe contexte, en trois dimensions.\n\n00:04.000 --> 00:08.000\nUtilisateur, plateforme, environnement.\n';
const VIDEO = (videosJson as CatalogueVideos).videos[0];

describe('Écran Vidéo : lecteur, reprise et adaptations au contexte', () => {
  let fixture: ComponentFixture<EcranVideo>;
  let page: HTMLElement;
  let http: HttpTestingController;
  let service: AdaptationService;
  let lecteur: LecteurScenario;
  let temps: number;
  let enPause: boolean;

  const texte = (s: string) => page.querySelector(s)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const textes = (s: string) => [...page.querySelectorAll(s)].map((e) => e.textContent!.replace(/\s+/g, ' ').trim());
  const bouton = (libelle: string) =>
    [...page.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent!.replace(/\s+/g, ' ').trim() === libelle || b.getAttribute('aria-label') === libelle,
    );
  const stable = async () => {
    await new Promise((r) => setTimeout(r));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  /** Étape de S1 à l'état n (0 : maison, 2 : bus 82 dB en 4G, 4 : tunnel sans réseau). */
  const etapeS1 = async (n: number): Promise<EtapeAssistant> => {
    lecteur.charger(s1Json as unknown as Scenario);
    lecteur.allerA(n);
    await new Promise((r) => setTimeout(r));
    return service.etape()!;
  };
  const ouvrir = async (etape: EtapeAssistant, video: Video = VIDEO) => {
    fixture = TestBed.createComponent(EcranVideo);
    page = fixture.nativeElement;
    fixture.componentRef.setInput('video', video);
    fixture.componentRef.setInput('etape', etape);
    fixture.detectChanges();
    await stable();
    for (const r of http.match('data/videos/pervasive/contexte-upe.vtt')) r.flush(VTT);
    await stable();
  };
  /** Le lecteur de jsdom ne lit rien : durée, temps et pause sont simulés sur l'élément. */
  const videoEl = () => {
    const el = page.querySelector('video')!;
    if (!Object.getOwnPropertyDescriptor(el, 'currentTime')) {
      Object.defineProperty(el, 'duration', { configurable: true, value: 62 });
      Object.defineProperty(el, 'currentTime', { configurable: true, get: () => temps, set: (v: number) => (temps = v) });
      Object.defineProperty(el, 'paused', { configurable: true, get: () => enPause });
    }
    return el;
  };

  beforeEach(() => {
    temps = 0;
    enPause = true;
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
      enPause = false;
      this.dispatchEvent(new Event('play'));
      return Promise.resolve();
    });
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) {
      enPause = true;
      this.dispatchEvent(new Event('pause'));
    });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        fournirDepot(),
        { provide: NAVIGATEUR, useValue: new FauxNavigateur() },
        { provide: STOCKAGE, useValue: stockageMemoire() },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(AdaptationService);
    service.configurer(donneesRegles(), donneesCatalogue());
    lecteur = TestBed.inject(LecteurScenario);
    service.ecouter(lecteur);
  });

  afterEach(() => {
    lecteur.pause();
    vi.restoreAllMocks();
  });

  it('à la maison, au calme : lecture, vitesse, sous-titres au choix, position enregistrée puis reprise', async () => {
    await ouvrir(await etapeS1(0));
    expect(texte('.date')).toBe('VIDÉO · CH. 8 · ' + texteDuree(VIDEO.dureeS));
    expect(texte('h1')).toBe('Le contexte U/P/E');
    expect(page.querySelector('.notes')!.children).toHaveLength(0);
    const el = videoEl();
    expect(el.getAttribute('src')).toBe('data/videos/pervasive/contexte-upe.mp4?ngsw-bypass=1');
    expect(el.getAttribute('poster')).toBe('data/videos/pervasive/contexte-upe.jpg');
    expect(el.getAttribute('preload')).toBe('metadata');
    expect(el.muted).toBe(false);

    el.dispatchEvent(new Event('loadedmetadata'));
    await stable();
    expect(texte('.horloge')).toBe('0:00 / 1:02');
    bouton('Lecture')!.click();
    await stable();
    expect(bouton('Pause')).toBeDefined();
    bouton('1,5×')!.click();
    await stable();
    expect(el.playbackRate).toBe(1.5);
    expect(bouton('1,5×')!.getAttribute('aria-pressed')).toBe('true');

    // Sous-titres : cachés par défaut au calme, affichés au choix, réplique suivant le temps.
    expect(page.querySelector('.sous-titre')).toBeNull();
    bouton('Sous-titres')!.click();
    temps = 5;
    el.dispatchEvent(new Event('timeupdate'));
    await stable();
    expect(texte('.sous-titre')).toBe('Utilisateur, plateforme, environnement.');

    temps = 42;
    el.dispatchEvent(new Event('timeupdate'));
    bouton('Pause')!.click();
    await stable();
    expect(TestBed.inject(PositionsVideo).positions()['ip-v1']).toMatchObject({ secondes: 42, vue: false });

    // Rouverte : la lecture reprend à 0:42.
    fixture.destroy();
    temps = 0;
    await ouvrir(await etapeS1(0));
    videoEl().dispatchEvent(new Event('loadedmetadata'));
    await stable();
    expect(temps).toBe(42);
    expect(texte('.note-video')).toContain('Reprise à 0:42');
    bouton('Recommencer')!.click();
    await stable();
    expect(temps).toBe(0);
  });

  it('08:42 dans le bus (82 dB, 4G) : muet et sous-titres, avertissement de données ; « Remettre le son »', async () => {
    await ouvrir(await etapeS1(2));
    expect(textes('.note-video')).toEqual([
      'Son coupé : bruit trop fort (82 dB). Sous-titres affichés.',
      `Réseau mobile : cette vidéo ${VIDEO.octets ? 'pèse ' + taille(VIDEO.octets) : 'consomme vos données'}. Téléchargez-la en Wi-Fi pour la revoir sans réseau.`,
    ]);
    const el = videoEl();
    expect(el.muted).toBe(true);
    expect(el.getAttribute('preload')).toBe('none');
    expect(bouton('Sous-titres')!.getAttribute('aria-pressed')).toBe('true');
    temps = 1;
    el.dispatchEvent(new Event('timeupdate'));
    await stable();
    expect(texte('.sous-titre')).toBe('Le contexte, en trois dimensions.');
    bouton('Remettre le son')!.click();
    await stable();
    expect(el.muted).toBe(false);
    expect(bouton('Couper le son')).toBeDefined();
  });

  it('mode économie : avertissement, vidéo masquée jusqu’à « Regarder quand même », alors en muet', async () => {
    const e = await etapeS1(0);
    const economie: EtapeAssistant = { ...e, configuration: { ...e.configuration, economie: true } };
    await ouvrir(economie);
    expect(textes('.note-video')[0]).toContain('Mode économie');
    expect(page.querySelector('video')).toBeNull();
    expect(texte('.masquee p')).toBe('Vidéo masquée en mode économie.');
    bouton('Regarder quand même, en muet')!.click();
    await stable();
    expect(page.querySelector('video')).not.toBeNull();
  });

  it('08:48 dans le tunnel (hors ligne) : non téléchargée, indisponible ; sans fichier ou introuvable : « Vidéo à ajouter »', async () => {
    await ouvrir(await etapeS1(4));
    expect(page.querySelector('video')).toBeNull();
    expect(texte('.indisponible')).toContain('Indisponible sans réseau');

    fixture.destroy();
    await ouvrir(await etapeS1(0), { ...VIDEO, id: 'tg-v1', fichier: null, sousTitres: null, affiche: null });
    expect(texte('#a-ajouter-titre')).toBe('Vidéo à ajouter');
    expect(page.querySelector('[role="alert"]')).toBeNull();

    fixture.destroy();
    await ouvrir(await etapeS1(0));
    videoEl().dispatchEvent(new Event('error'));
    await stable();
    expect(texte('#a-ajouter-titre')).toBe('Vidéo à ajouter');
    expect(texte('.a-ajouter')).toContain('public/data/videos/pervasive/contexte-upe.mp4');
  });

  it('clavier : Espace lit et met en pause, flèches ±5 s, C sous-titres, M son', async () => {
    await ouvrir(await etapeS1(0));
    const el = videoEl();
    el.dispatchEvent(new Event('loadedmetadata'));
    const touche = (key: string) => page.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    touche(' ');
    await stable();
    expect(enPause).toBe(false);
    touche('ArrowRight');
    touche('ArrowRight');
    expect(temps).toBe(10);
    touche('ArrowLeft');
    expect(temps).toBe(5);
    touche('c');
    touche('m');
    await stable();
    expect(bouton('Sous-titres')!.getAttribute('aria-pressed')).toBe('true');
    expect(el.muted).toBe(true);
    touche('k');
    await stable();
    expect(enPause).toBe(true);
  });
});
