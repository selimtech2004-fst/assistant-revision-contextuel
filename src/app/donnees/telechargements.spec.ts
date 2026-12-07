import { HttpEventType, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import matieresJson from '../../../public/data/contenus/matieres.json';
import videosJson from '../../../public/data/contenus/videos.json';

import { FICHIERS_CONTENUS } from '../../testing/contenus';
import { FauxNavigateur } from '../../testing/faux-navigateur';
import { ChargeurDonnees } from '../context/sources/chargeur-donnees';
import { NAVIGATEUR } from '../context/sources/navigateur';
import { CatalogueVideos, ListeMatieres, MATIERE_PERVASIVE } from '../modele';
import { MAGASIN_FICHIERS, MagasinMemoire } from './magasin-fichiers';
import { Telechargements, etatMatiere, fichiersDeMatiere, taille } from './telechargements';

const matiere = (id: string) => (matieresJson as ListeMatieres).matieres.find((m) => m.id === id)!;
const reseaux = matiere('reseaux');
const corps = (url: string) => new Blob([JSON.stringify(FICHIERS_CONTENUS[url.slice('data/contenus/'.length)])], { type: 'application/json' });

describe('Téléchargements : matières gardées pour réviser sans réseau', () => {
  let http: HttpTestingController;
  let magasin: MagasinMemoire;
  let telechargements: Telechargements;

  /** Répond aux lectures de la matière, une à une, comme le réseau. */
  const servir = async (sauf: string | null = null) => {
    for (const url of fichiersDeMatiere(reseaux)) {
      const requete = await vi.waitFor(() => http.expectOne(url));
      expect(requete.request.headers.get('ngsw-bypass')).toBe('true');
      if (url === sauf) {
        requete.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });
        return;
      }
      requete.flush(corps(url));
    }
  };

  beforeEach(() => {
    magasin = new MagasinMemoire();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MAGASIN_FICHIERS, useValue: magasin },
        { provide: NAVIGATEUR, useValue: new FauxNavigateur() },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    telechargements = TestBed.inject(Telechargements);
  });

  afterEach(() => http.verify());

  it('fichiers d’une matière, tailles lisibles', () => {
    expect(fichiersDeMatiere(reseaux)).toEqual([
      'data/contenus/reseaux/activites.json',
      'data/contenus/reseaux/flashcards.json',
      'data/contenus/reseaux/qcm.json',
      'data/contenus/reseaux/resumes.json',
      'data/contenus/reseaux/annales.json',
      'data/contenus/reseaux/videos.json',
    ]);
    expect(fichiersDeMatiere(MATIERE_PERVASIVE)).toContain('data/contenus/annales.json');
    expect([taille(512), taille(48_400), taille(1_240_000), taille(12_000_000), taille(300_000_000_000)]).toEqual([
      '512 o',
      '48 ko',
      '1,2 Mo',
      '12 Mo',
      '300 Go',
    ]);
  });

  it('télécharger : progression, puis la matière est disponible hors ligne ; supprimer la retire', async () => {
    expect(telechargements.etat(reseaux)).toMatchObject({ incluse: false, disponible: false, presents: 0, total: 6 });
    expect(telechargements.etat(MATIERE_PERVASIVE)).toMatchObject({ incluse: true, disponible: true });
    const fini = telechargements.telecharger(reseaux);
    expect(telechargements.enCours()).toEqual({ matiere: 'reseaux', faits: 0, total: 6 });
    await servir();
    expect(await fini).toBe(true);
    expect(telechargements.enCours()).toBeNull();
    const etat = telechargements.etat(reseaux);
    expect(etat).toMatchObject({ disponible: true, presents: 6, total: 6, le: '2026-12-07T08:30:00' });
    expect(etat.octets).toBe(telechargements.octets());
    expect(etat.octets).toBeGreaterThan(5000);
    expect([...telechargements.disponibles((matieresJson as ListeMatieres).matieres)]).toEqual(['pervasive', 'reseaux']);

    await telechargements.supprimer(reseaux);
    expect(telechargements.etat(reseaux)).toMatchObject({ disponible: false, presents: 0 });
    expect(await magasin.lister()).toEqual([]);
  });

  it('un fichier manquant (pas de réseau) ou abîmé : rien n’est gardé, l’erreur est dite', async () => {
    const sansReseau = telechargements.telecharger(reseaux);
    await servir('data/contenus/reseaux/qcm.json');
    expect(await sansReseau).toBe(false);
    expect(telechargements.erreur()).toEqual({ matiere: 'reseaux', message: 'pas de réseau : réessayez une fois connecté.' });
    expect(await magasin.lister()).toEqual([]);

    const abime = telechargements.telecharger(reseaux);
    (await vi.waitFor(() => http.expectOne('data/contenus/reseaux/activites.json'))).flush(new Blob(['{ pas du json'], { type: 'application/json' }));
    expect(await abime).toBe(false);
    expect(telechargements.erreur()?.message).toBe('fichier abîmé : rien n’a été gardé.');
    expect(telechargements.etat(reseaux).presents).toBe(0);
  });

  it('incomplète (un fichier effacé par le navigateur) : pas disponible', () => {
    const urls = fichiersDeMatiere(reseaux);
    const gardes = urls.slice(0, 3).map((url) => ({ url, octets: 1000, le: '2026-12-07T08:30:00' }));
    expect(etatMatiere(reseaux, gardes)).toMatchObject({ disponible: false, presents: 3, total: 6, octets: 3000 });
  });

  it('vidéo : progression, puis vidéo, sous-titres et affiche gardés avec leur taille ; supprimer la retire', async () => {
    const video = (videosJson as CatalogueVideos).videos[0];
    expect(telechargements.etatVideo(video)).toMatchObject({ aAjouter: false, disponible: false, total: 3 });
    expect(telechargements.etatVideo({ ...video, fichier: null })).toMatchObject({ aAjouter: true, disponible: false, total: 0 });
    const fini = telechargements.telechargerVideo(video);
    const mp4 = await vi.waitFor(() => http.expectOne('data/videos/pervasive/contexte-upe.mp4'));
    expect(mp4.request.headers.get('ngsw-bypass')).toBe('true');
    mp4.event({ type: HttpEventType.DownloadProgress, loaded: 450, total: 1000 });
    expect(telechargements.videoEnCours()).toEqual({ video: 'ip-v1', pourcent: 45 });
    mp4.flush(new Blob([new Uint8Array(1000)], { type: 'video/mp4' }));
    (await vi.waitFor(() => http.expectOne('data/videos/pervasive/contexte-upe.vtt'))).flush(new Blob(['WEBVTT\n\n00:00.000 --> 00:01.000\nBonjour']));
    (await vi.waitFor(() => http.expectOne('data/videos/pervasive/contexte-upe.jpg'))).flush(new Blob([new Uint8Array(200)]));
    expect(await fini).toBe(true);
    expect(telechargements.videoEnCours()).toBeNull();
    expect(telechargements.etatVideo(video)).toMatchObject({ disponible: true, presents: 3, le: '2026-12-07T08:30:00' });
    expect(telechargements.etatVideo(video).octets).toBeGreaterThan(1200);
    expect((await telechargements.copie('data/videos/pervasive/contexte-upe.mp4'))?.size).toBe(1000);

    await telechargements.supprimerVideo(video);
    expect(telechargements.etatVideo(video).presents).toBe(0);
    expect(await telechargements.copie('data/videos/pervasive/contexte-upe.mp4')).toBeNull();
  });

  it('vidéo trop lourde (plus de 20 Mo) ou sous-titres abîmés : rien n’est gardé, la raison est dite', async () => {
    const video = (videosJson as CatalogueVideos).videos[0];
    const lourde = telechargements.telechargerVideo(video);
    (await vi.waitFor(() => http.expectOne('data/videos/pervasive/contexte-upe.mp4'))).flush(new Blob([new Uint8Array(20_000_001)]));
    expect(await lourde).toBe(false);
    expect(telechargements.erreurVideo()?.message).toContain('vidéo trop lourde (20 Mo, 20 Mo au plus)');

    const abimee = telechargements.telechargerVideo(video);
    (await vi.waitFor(() => http.expectOne('data/videos/pervasive/contexte-upe.mp4'))).flush(new Blob([new Uint8Array(10)]));
    (await vi.waitFor(() => http.expectOne('data/videos/pervasive/contexte-upe.vtt'))).flush(new Blob(['<html>404</html>']));
    expect(await abimee).toBe(false);
    expect(telechargements.erreurVideo()).toEqual({ video: 'ip-v1', message: 'sous-titres abîmés (WEBVTT attendu) : rien n’a été gardé.' });
    expect(await magasin.lister()).toEqual([]);
  });

  it('sans réseau, ChargeurDonnees relit la copie téléchargée ; sans copie, l’erreur du réseau', async () => {
    const chargeur = TestBed.inject(ChargeurDonnees);
    const echec = () => ({ status: 0, statusText: 'Unknown Error' });
    const sansCopie = chargeur.catalogue('reseaux/activites.json');
    (await vi.waitFor(() => http.expectOne('data/contenus/reseaux/activites.json'))).error(new ProgressEvent('error'), echec());
    await expect(sansCopie).rejects.toMatchObject({ status: 0 });

    await magasin.ecrire('data/contenus/reseaux/activites.json', corps('data/contenus/reseaux/activites.json'), '2026-12-07T08:30:00');
    const avecCopie = chargeur.catalogue('reseaux/activites.json');
    (await vi.waitFor(() => http.expectOne('data/contenus/reseaux/activites.json'))).error(new ProgressEvent('error'), echec());
    expect((await avecCopie).activites[0].id).toBe('annales-reseaux');
  });
});
