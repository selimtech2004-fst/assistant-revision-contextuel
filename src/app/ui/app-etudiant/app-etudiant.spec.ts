import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import annalesJson from '../../../../public/data/contenus/annales.json';
import videosJson from '../../../../public/data/contenus/videos.json';
import indexJson from '../../../../public/data/scenarios/index.json';
import s1Json from '../../../../public/data/scenarios/scenario_s1_trajet.json';

import { R8, donneesRegles } from '../../../testing/fabriques';
import { FauxNavigateur, POSITION_CAMPUS } from '../../../testing/faux-navigateur';
import { LecteurScenario } from '../../context/sources/lecteur-scenario';
import { Localisation } from '../../context/sources/localisation';
import { NAVIGATEUR } from '../../context/sources/navigateur';
import { ProfilEtudiant } from '../../context/sources/profil-etudiant';
import { ReglesLocales } from '../../context/sources/regles-locales';
import { SourceNavigateur } from '../../context/sources/source-navigateur';
import { STOCKAGE, stockageMemoire } from '../../context/sources/stockage';
import { AdaptationService } from '../../engine/adaptation/adaptation.service';
import { MoteurMemoire } from '../../donnees/moteur';
import { taille } from '../../donnees/telechargements';
import { CatalogueVideos } from '../../modele';
import { fournirDepot, servirContenus } from '../../../testing/depot';
import { fournirFausseCarte } from '../../../testing/carte';
import { DUREE_BIENVENUE_MS } from '../ouverture/ecran-bienvenue';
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
  /** Ce que lit le capteur réel, dans sa ligne du simulateur. */
  const lecture = (nom: string) =>
    [...page.querySelectorAll('app-ligne-capteur')]
      .find((l) => l.querySelector('.nom')?.textContent === nom)
      ?.querySelector('.lecture')
      ?.textContent?.trim() ?? '';
  const ouvrirPanneau = async () => {
    panneau().querySelector<HTMLButtonElement>('.bascule')!.click();
    await fixture.whenStable();
  };
  /** Règle l'horloge du simulateur (« HH:MM »). */
  const reglerHeure = async (heure: string) => {
    if (bouton('Heure : simulé')?.getAttribute('aria-pressed') !== 'true') await cliquer('Heure : simulé');
    const champ = panneau().querySelector<HTMLInputElement>('input[name="heure-simulee"]')!;
    champ.value = heure;
    champ.dispatchEvent(new Event('input'));
    await cliquer('Régler');
  };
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
        fournirFausseCarte(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: NAVIGATEUR, useValue: faux },
        { provide: STOCKAGE, useValue: stockageMemoire() },
        fournirDepot(new MoteurMemoire()),
        // Lancements suivants : pas d'écran d'accueil dans ces tests (voir ouverture.spec.ts).
        { provide: DUREE_BIENVENUE_MS, useValue: 0 },
      ],
    });
    // Le profil existe déjà : /app va droit à l'application.
    await TestBed.inject(ProfilEtudiant).enregistrer({ nom: 'Selim', photo: null, prochainCours: null, matieres: ['pervasive'], examens: {}, style: 'visuel' });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(AdaptationService);
    fixture = TestBed.createComponent(AppEtudiant);
    page = fixture.nativeElement;
    fixture.detectChanges();
    await servir('data/rules.json', donneesRegles());
    await servir('data/scenarios/index.json', indexJson);
    await vi.waitFor(() => {
      servirContenus(http);
      expect(service.etape()).not.toBeNull();
    });
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    servirContenus(http);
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

  it('panneau « Contexte » : barre toujours visible avec la pastille ; ouvert, chaque capteur réel ou simulé', async () => {
    const bascule = panneau().querySelector<HTMLButtonElement>('.bascule')!;
    expect(bascule.getAttribute('aria-expanded')).toBe('false');
    expect(texte('.resume')).toBe('08:30 · Téléphone · Wi-Fi · maison');
    expect(texte('.pastille')).toBe('Terminal et mode actifs : Téléphone · Standard');
    expect(panneau().querySelector('.contenu')).toBeNull();
    bascule.click();
    await fixture.whenStable();
    expect(bascule.getAttribute('aria-expanded')).toBe('true');
    expect(textes('app-ligne-capteur .nom')).toEqual([
      'Heure',
      'Terminal',
      'Batterie',
      'Réseau',
      'Temps disponible',
      'Prochain cours',
      'Examen',
      'Lieu',
      'Bruit',
      'Vitesse',
    ]);
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(lecture('Batterie')).toBe('80 %');
    });
    expect(lecture('Heure')).toBe('08:30:00 · heure du système');
    expect(lecture('Terminal')).toBe('Téléphone · 390 × 844');
    expect(lecture('Réseau')).toBe('Wi-Fi');
    expect(lecture('Temps disponible')).toBe('930 min · jusqu’à minuit');
    expect(lecture('Lieu')).toBe('aucun lieu enregistré (Mon profil)');
    // Bruit et vitesse sont simulés par défaut (ni micro ni GPS demandés à l'ouverture).
    expect(lecture('Bruit')).toBe('');
    expect(bouton('Bruit : simulé')?.getAttribute('aria-pressed')).toBe('true');
    expect(bouton('Terminal : réel (navigateur)')?.getAttribute('aria-pressed')).toBe('true');
    expect(texte('.profil')).toBe("Mon profil : pas de cours · pas de date d'examen · visuel");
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
    champ('examen-pervasive', '2026-12-10');
    await cliquer('Enregistrer');
    expect(vue()).toBe('app-ecran-standard');
    expect(texte('.badge-j')).toBe('J-3');
    expect(service.decision()?.declenchees).toContain('R5');
    expect(service.etape()?.contexte.valeurs.tempsDisponibleMin).toBe(30);
    expect(TestBed.inject(ProfilEtudiant).profil().examens).toEqual({ pervasive: '2026-12-10' });
  });

  it('trois matières : R5 suit l’examen le plus proche (Réseaux), l’accueil le dit ; changer de matière dans Activités', async () => {
    await TestBed.inject(ProfilEtudiant).enregistrer({
      nom: 'Selim',
      photo: null,
      prochainCours: null,
      matieres: ['pervasive', 'reseaux', 'graphes'],
      examens: { pervasive: '2026-12-18', reseaux: '2026-12-10' },
      style: 'visuel',
    });
    /** Titre de l'accueil, les retours à la ligne lus comme des espaces. */
    const titre = () =>
      [...page.querySelector('h1')!.childNodes].map((n) => n.textContent).join(' ').replace(/\s+/g, ' ').trim();
    /** Contenus de la matière lus, session rouverte : l'accueil est celui de la matière. */
    const attendreMatiere = async (code: string, id: string) => {
      await vi.waitFor(async () => {
        servirContenus(http);
        await fixture.whenStable();
        expect(service.catalogue()?.activites[0].id).toBe(`qcm-${id}`);
        expect(texte('.matiere-en-cours .code-matiere')).toBe(code);
      });
      // La session est rouverte juste après la lecture du catalogue.
      await new Promise((r) => setTimeout(r));
      await fixture.whenStable();
    };
    await attendreMatiere('RX', 'reseaux');
    expect(titre()).toBe('Examen de réseaux dans');
    expect(texte('.badge-j')).toBe('J-3');
    expect(texte('.matiere-en-cours span:last-child')).toBe('Réseaux · examen le plus proche de vos 3 matières');
    expect(service.decision()?.declenchees).toContain('R5');
    expect(service.etape()?.contexte.valeurs.examenJours).toBe(3);
    expect(service.catalogue()?.activites.map((a) => a.id)).toEqual(['qcm-reseaux', 'flashcards-reseaux', 'audio-reseaux', 'resume-reseaux']);
    // Pas d'annales en réseaux : le QCM garde le bonus de R5.
    expect(texte('.recommandee h2')).toBe('QCM · réseaux');

    await cliquer('Activités');
    const matieres = () => [...page.querySelectorAll<HTMLButtonElement>('.choix-matiere .matiere')];
    expect(matieres().map((b) => [b.querySelector('.code')?.textContent, b.getAttribute('aria-label'), b.getAttribute('aria-pressed')])).toEqual([
      ['IP', 'Informatique pervasive · J-11', 'false'],
      ['RX', 'Réseaux · J-3', 'true'],
      ['TG', 'Théorie des graphes · pas de date', 'false'],
    ]);
    // Choisir une matière rouvre la session : l'accueil de cette matière (R5 se joue à l'ouverture de l'accueil).
    matieres()[2].click();
    await attendreMatiere('TG', 'graphes');
    expect(vue()).toBe('app-ecran-standard');
    expect(texte('.matiere-en-cours span:last-child')).toBe('Théorie des graphes · choisie dans Activités');
    // Sans date d'examen pour cette matière, R5 ne s'applique pas.
    expect(titre()).toBe('Vos révisions du jour');
    expect(page.querySelector('.badge-j')).toBeNull();
    expect(service.etape()?.contexte.valeurs.examenJours).toBeNull();

    await cliquer('Activités');
    expect(page.querySelector('.choix-matiere .matiere[aria-pressed="true"]')?.getAttribute('aria-label')).toBe('Théorie des graphes · pas de date');
    await cliquer("Revenir à l'examen le plus proche");
    await attendreMatiere('RX', 'reseaux');
    expect(texte('.badge-j')).toBe('J-3');
    expect(texte('.matiere-en-cours span:last-child')).toBe('Réseaux · examen le plus proche de vos 3 matières');
  });

  it('Téléchargements (depuis Activités) : télécharger une matière, la place qu’elle prend, la supprimer', async () => {
    await cliquer('Activités');
    await cliquer('Téléchargements');
    expect(vue()).toBe('app-ecran-telechargements');
    const ligne = (nom: string) =>
      [...page.querySelectorAll('app-ecran-telechargements .matiere')].find((l) => l.querySelector('.nom')?.textContent === nom)!;
    const statut = (nom: string) => ligne(nom).querySelector('.statut')!.textContent!.trim();
    expect(textes('#suivies-titre + .matieres .nom')).toEqual(['Informatique pervasive']);
    expect(textes('#autres-titre + .matieres .nom')).toEqual(['Théorie des graphes', 'Modélisation probabiliste', 'Réseaux', 'Test logiciel']);
    expect(statut('Informatique pervasive')).toBe('Livrée avec l’application · toujours disponible');
    expect(ligne('Informatique pervasive').querySelector('button')).toBeNull();
    expect(statut('Réseaux')).toBe('Non téléchargée · 5 fichiers');
    expect(texte('#espace-titre + .mono')).toBe('0 o');
    expect(texte('.espace .resume')).toBe('Aucune matière ni vidéo téléchargée pour l’instant.');

    // Vidéos des matières suivies, avec leur taille ; une vidéo se télécharge seule (vidéo, sous-titres, affiche).
    const videos = (videosJson as CatalogueVideos).videos;
    const statutsVideos = () => textes('#videos-titre + .matieres .statut');
    await vi.waitFor(async () => {
      servirContenus(http);
      await fixture.whenStable();
      expect(textes('#videos-titre + .matieres .nom')).toEqual(videos.map((v) => v.titre));
    });
    expect(statutsVideos()).toEqual(videos.map((v) => `Non téléchargée · ${taille(v.octets!)}`));
    await cliquer('Télécharger la vidéo Le contexte U/P/E');
    (await vi.waitFor(() => http.expectOne('data/videos/pervasive/contexte-upe.mp4'))).flush(new Blob([new Uint8Array(3000)]));
    (await vi.waitFor(() => http.expectOne('data/videos/pervasive/contexte-upe.vtt'))).flush(new Blob(['WEBVTT\n\n00:00.000 --> 00:01.000\nBonjour']));
    (await vi.waitFor(() => http.expectOne('data/videos/pervasive/contexte-upe.jpg'))).flush(new Blob([new Uint8Array(500)]));
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(statutsVideos()[0]).toMatch(/^Téléchargée le 07\/12 à 08:30 · \d+ ko$/);
    });
    expect(texte('.espace .resume')).toBe('1 vidéo téléchargée pour réviser sans réseau.');

    await cliquer('Télécharger Réseaux');
    await vi.waitFor(async () => {
      servirContenus(http);
      await fixture.whenStable();
      expect(statut('Réseaux')).toMatch(/^Téléchargée le 07\/12 à 08:30 · \d+ ko$/);
    });
    expect(texte('#espace-titre + .mono')).toMatch(/^\d+ ko$/);
    expect(texte('.espace .resume')).toBe('1 matière et 1 vidéo téléchargées pour réviser sans réseau.');
    expect(bouton('Mettre à jour Réseaux')).toBeDefined();

    await cliquer('Supprimer la vidéo Le contexte U/P/E');
    await vi.waitFor(() => expect(statutsVideos()[0]).toBe(`Non téléchargée · ${taille(videos[0].octets!)}`));
    expect(texte('.espace .resume')).toBe('1 matière téléchargée pour réviser sans réseau.');
    await cliquer('Supprimer Réseaux');
    await vi.waitFor(() => expect(statut('Réseaux')).toBe('Non téléchargée · 5 fichiers'));
    await cliquer('Retour');
    expect(vue()).toBe('app-ecran-activites');
  });

  it('contenus illisibles (hors ligne, non téléchargés) : une autre matière suivie remplace, l’accueil le dit ; le réseau revient, la matière aussi', async () => {
    await TestBed.inject(ProfilEtudiant).enregistrer({
      nom: 'Selim',
      photo: null,
      prochainCours: null,
      matieres: ['pervasive', 'reseaux'],
      examens: { pervasive: '2026-12-18', reseaux: '2026-12-10' },
      style: 'visuel',
    });
    (await vi.waitFor(() => http.expectOne('data/contenus/reseaux/activites.json'))).error(new ProgressEvent('error'), {
      status: 0,
      statusText: 'Unknown Error',
    });
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(texte('.matiere-en-cours span:last-child')).toBe('Informatique pervasive · Réseaux n’est pas téléchargée : en attendant le réseau');
    });
    expect(service.catalogue()?.activites.some((a) => a.id === 'qcm-reseaux')).toBe(false);
    expect(page.querySelector('.badge-j')).toBeNull();
    // Le réseau revient : Réseaux est relue, R5 sur son examen.
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(async () => {
      servirContenus(http);
      await fixture.whenStable();
      expect(service.catalogue()?.activites[0].id).toBe('qcm-reseaux');
    });
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
    expect(texte('.badge-j')).toBe('J-3');
    expect(texte('.matiere-en-cours span:last-child')).toBe('Réseaux · examen le plus proche de vos 2 matières');
  });

  it('réseau simulé « aucun » : Activités ne propose que les matières disponibles sans réseau', async () => {
    await TestBed.inject(ProfilEtudiant).enregistrer({
      nom: 'Selim',
      photo: null,
      prochainCours: null,
      matieres: ['pervasive', 'graphes', 'test-logiciel'],
      examens: {},
      style: 'visuel',
    });
    await ouvrirPanneau();
    await cliquer('Réseau : simulé');
    panneau().querySelector<HTMLButtonElement>('[aria-label="Réseau simulé"] button:last-child')!.click();
    await fixture.whenStable();
    await ouvrirPanneau();
    expect(service.etape()?.contexte.valeurs.reseau).toBe('aucun');
    await cliquer('Activités');
    expect([...page.querySelectorAll('.choix-matiere .matiere')].map((b) => b.getAttribute('aria-label'))).toEqual([
      'Informatique pervasive · pas de date',
    ]);
    expect(texte('.choix-matiere .motif:last-of-type')).toBe('Hors ligne : Théorie des graphes, Test logiciel ne sont pas téléchargées.');
    await cliquer('Téléchargements');
    expect(texte('.hors-ligne')).toContain('Hors ligne : seules les matières téléchargées sont proposées.');
    expect(bouton('Télécharger Théorie des graphes')).toBeUndefined();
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
    expect(lecture('Lieu')).toBe('Campus à 0 m · ± 15 m · confiance 0,95');
    expect(texte('.lieu-reconnu')).toBe('Campus · par la position');
    expect(panneau().querySelector('select[name="lieu"]')).toBeNull();
    expect(texte('.resume')).toBe('08:30 · Téléphone · Wi-Fi · campus');

    await cliquer('Oublier Campus');
    expect(service.etape()?.contexte.valeurs.lieu).toBe('maison');
    expect(panneau().querySelector('select[name="lieu"]')).not.toBeNull();
    expect(lecture('Lieu')).toBe('aucun lieu enregistré (Mon profil)');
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
    expect(TestBed.inject(SourceNavigateur).reglages().valeurs).toMatchObject({ lieu: 'bibliotheque', bruitDb: 45, vitesseKmh: 0 });
  });

  it('mode soir (correctif) : après « Où êtes-vous ? », le lieu réglé ensuite s’applique tout de suite, pas 10 min plus tard', async () => {
    await ouvrirPanneau();
    await reglerHeure('22:05');
    await regler('select[name="lieu"]', 'bibliotheque');
    expect(ecran().dataset['mode']).toBe('standard');
    await cliquer('Modifier le contexte détecté');
    await cliquer('Bibliothèque');
    await cliquer('Calme');
    await cliquer('Confirmer');
    expect(service.etape()?.contexte.details.lieu.statut).toBe('corrigee');
    // Retour à la maison : la réponse de l'étudiant ne masque plus le capteur qui a changé.
    await regler('select[name="lieu"]', 'maison');
    expect(service.etape()?.contexte.heure).toBe('22:05:00');
    expect(service.etape()?.contexte.valeurs.lieu).toBe('maison');
    expect(ecran().dataset['mode']).toBe('soir');
    expect(page.getAttribute('data-mode')).toBe('soir');
  });

  it('horloge ×60 : réglée à 21:59, le mode soir arrive au relevé de 22:00, une seconde plus tard ; la pastille suit', async () => {
    await ouvrirPanneau();
    await reglerHeure('21:59');
    await cliquer('Accélérer ×60');
    expect(texte('.resume')).toBe('21:59 ×60 · Téléphone · Wi-Fi · maison');
    expect(ecran().dataset['mode']).toBe('standard');
    // Une seconde réelle plus tard (ici, le retour de l'onglet au premier plan déclenche le relevé sans attendre la minuterie).
    faux.avancer(1);
    faux.changer('visibilite');
    await fixture.whenStable();
    expect(service.etape()?.contexte.heure).toBe('22:00:00');
    expect(service.decision()?.declenchees).toContain('R7');
    expect(ecran().dataset['mode']).toBe('soir');
    expect(texte('.pastille')).toBe('Terminal et mode actifs : Téléphone · Soir');
    await cliquer('Heure : réel (horloge du système)');
    expect(service.etape()?.contexte.heure).toBe('08:30:01');
    expect(ecran().dataset['mode']).toBe('standard');
  });

  it('terminal simulé : tablette, colonne plus large, résumé recommandé (bonus tablette)', async () => {
    await ouvrirPanneau();
    await cliquer('Terminal : simulé');
    await cliquer('Tablette');
    expect(service.etape()?.contexte.terminal).toBe('tablette');
    expect(texte('.pastille')).toBe('Terminal et mode actifs : Tablette (simulé) · Standard');
    expect(page.querySelector('.colonne')!.getAttribute('data-terminal')).toBe('tablette');
    expect(service.decision()?.classement[0].type).toBe('resume');
  });

  it('pannes simulées : micro refusé → « Lieu bruyant ? » ; deux sources en désaccord → « Où êtes-vous ? »', async () => {
    await ouvrirPanneau();
    await regler('select[name="panne-bruit"]', 'refus');
    expect(service.etape()?.contexte.securite.raisons).toContain("bruit inconnu : pas d'audio par sécurité");
    expect(service.configuration()?.proposition?.type).toBe('confirmation-ambiance');
    expect(texte('.resume')).toBe('08:30 · Téléphone · Wi-Fi · maison · 1 panne');
    expect(page.querySelector('app-ligne-capteur.en-panne .nom')?.textContent).toBe('Bruit');

    await regler('select[name="panne-lieu"]', 'contradiction');
    expect(service.etape()?.contexte.details.lieu.confiance).toBe(0.54);
    expect(service.configuration()?.affichageSur).toBe(true);
    expect(page.textContent).toContain('Le GPS indique la maison, mais le Wi-Fi indique le campus');

    await cliquer('Retirer les 2 pannes');
    expect(service.configuration()?.affichageSur).toBe(false);
    expect(service.etape()?.contexte.securite.questions).toEqual([]);
  });

  it('un relevé par seconde sans changement ne fait pas grossir l’historique', async () => {
    await vi.waitFor(() => expect(service.etape()?.contexte.valeurs.batterie).toBe(80));
    const avant = service.deroulement().length;
    for (let i = 0; i < 30; i++) {
      faux.avancer(1);
      faux.changer('visibilite');
    }
    expect(service.deroulement().length).toBeLessThanOrEqual(avant + 2);
    expect(service.deroulement().at(-1)!.echantillon.heure).toBe('08:30:30');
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
