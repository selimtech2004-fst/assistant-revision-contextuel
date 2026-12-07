import { TestBed } from '@angular/core/testing';

import { fournirDepot } from '../../../testing/depot';
import { FauxNavigateur } from '../../../testing/faux-navigateur';
import { NAVIGATEUR } from '../../context/sources/navigateur';
import { Depot } from '../../donnees/depot';
import { Video } from '../../modele';
import { PositionsVideo, reprise } from './positions-video';
import { EntreeAdaptationVideo, adaptationVideo, cheminVideo, fichiersDeVideo, lireVtt, repliqueA, texteDuree } from './videos';

const VTT = `﻿WEBVTT

1
00:00:00.000 --> 00:00:03.200
<v Hortense>Le contexte, c'est tout ce qui entoure
l'étudiant au moment où il révise.</v>

00:03.200 --> 00:06.500 align:center
Trois dimensions : <i>utilisateur</i>, plateforme, environnement.

bloc sans horodatage

00:00:09.000 --> 00:00:08.000
fin avant le début : ignoré
`;

const video = (modifs: Partial<Video> = {}): Video => ({
  id: 'ip-v1',
  titre: 'Le contexte U/P/E',
  chapitre: 8,
  resume: 'Utilisateur, plateforme, environnement.',
  dureeS: 62,
  fichier: 'videos/pervasive/contexte-upe.mp4',
  sousTitres: 'videos/pervasive/contexte-upe.vtt',
  affiche: 'videos/pervasive/contexte-upe.jpg',
  octets: 2_140_000,
  ...modifs,
});

const calme: EntreeAdaptationVideo = {
  interdictionSon: null,
  economie: false,
  reseau: 'wifi',
  horsLigne: false,
  telechargee: false,
  octets: 2_140_000,
};

describe('Vidéos : chemins, durée, sous-titres (fonctions pures)', () => {
  it('chemins sous data/videos/ seulement ; une vidéo à ajouter n’a aucun fichier', () => {
    expect(fichiersDeVideo(video())).toEqual([
      'data/videos/pervasive/contexte-upe.mp4',
      'data/videos/pervasive/contexte-upe.vtt',
      'data/videos/pervasive/contexte-upe.jpg',
    ]);
    expect(fichiersDeVideo(video({ fichier: null }))).toEqual([]);
    expect(cheminVideo('videos/reseaux/tcp.webm')).toBe('data/videos/reseaux/tcp.webm');
    for (const mauvais of ['../rules.json', 'videos/../../x.mp4', 'contenus/qcm.json', 'videos/x.exe']) {
      expect(() => cheminVideo(mauvais)).toThrow('Fichier vidéo invalide');
    }
  });

  it('durée lisible', () => {
    expect([0, 9.9, 62, 600, 3725, Number.NaN].map(texteDuree)).toEqual(['0:00', '0:09', '1:02', '10:00', '1:02:05', '0:00']);
  });

  it('WebVTT : répliques datées, balises retirées, blocs illisibles ignorés ; la réplique à l’écran suit le temps', () => {
    const r = lireVtt(VTT);
    expect(r).toEqual([
      { debut: 0, fin: 3.2, texte: "Le contexte, c'est tout ce qui entoure\nl'étudiant au moment où il révise." },
      { debut: 3.2, fin: 6.5, texte: 'Trois dimensions : utilisateur, plateforme, environnement.' },
    ]);
    expect(repliqueA(r, 1)).toContain('Le contexte');
    expect(repliqueA(r, 3.2)).toContain('Trois dimensions');
    expect(repliqueA(r, 7)).toBeNull();
    expect(lireVtt('1\n00:00:00.000 --> 00:00:01.000\nsans en-tête')).toEqual([]);
  });
});

describe('Vidéos : adaptations du lecteur au contexte', () => {
  it('calme, Wi-Fi : rien ne change, les métadonnées se chargent', () => {
    expect(adaptationVideo(calme)).toEqual({
      muet: false,
      sousTitres: false,
      raisonMuet: null,
      avertissements: [],
      masquee: false,
      indisponible: null,
      prechargement: 'metadata',
    });
  });

  it('bruit ≥ 70 dB (ou inconnu, ou contexte incertain) : muet et sous-titres, avec la raison', () => {
    const a = adaptationVideo({ ...calme, interdictionSon: 'bruit trop fort (82 dB)' });
    expect(a).toMatchObject({ muet: true, sousTitres: true, masquee: false });
    expect(a.raisonMuet).toBe('Son coupé : bruit trop fort (82 dB). Sous-titres affichés.');
    expect(adaptationVideo({ ...calme, interdictionSon: 'bruit inconnu : pas d’audio par sécurité' }).muet).toBe(true);
  });

  it('mode économie : avertissement, vidéo masquée (et muette : l’économie coupe le son)', () => {
    const a = adaptationVideo({ ...calme, economie: true, interdictionSon: 'mode économie : audio masqué' });
    expect(a).toMatchObject({ masquee: true, muet: true });
    expect(a.avertissements).toEqual([
      'Mode économie : une vidéo sollicite l’écran et le processeur. Préférez les flashcards, ou regardez-la en muet.',
    ]);
  });

  it('réseau mobile : avertissement avec la taille, rien chargé avant la lecture ; téléchargée, plus d’avertissement', () => {
    const a = adaptationVideo({ ...calme, reseau: '4g' });
    expect(a.avertissements).toEqual(['Réseau mobile : cette vidéo pèse 2,1 Mo. Téléchargez-la en Wi-Fi pour la revoir sans réseau.']);
    expect(a.prechargement).toBe('none');
    expect(adaptationVideo({ ...calme, reseau: '4g', octets: null }).avertissements[0]).toContain('cette vidéo consomme vos données');
    expect(adaptationVideo({ ...calme, reseau: '4g', telechargee: true })).toMatchObject({ avertissements: [], prechargement: 'metadata' });
  });

  it('hors ligne : seule une vidéo téléchargée se lit', () => {
    expect(adaptationVideo({ ...calme, reseau: 'aucun', horsLigne: true }).indisponible).toContain('Indisponible sans réseau');
    expect(adaptationVideo({ ...calme, reseau: 'aucun', horsLigne: true, telechargee: true }).indisponible).toBeNull();
  });
});

describe('Vidéos : position de reprise dans la base locale', () => {
  let positions: PositionsVideo;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [fournirDepot(), { provide: NAVIGATEUR, useValue: new FauxNavigateur() }] });
    positions = TestBed.inject(PositionsVideo);
    await positions.charger();
  });

  it('enregistrée, relue après rechargement ; vue jusqu’au bout : reprise au début, « vue » gardé', async () => {
    await positions.enregistrer('ip-v1', 42.36, 62);
    expect(positions.positions()['ip-v1']).toEqual({ secondes: 42.4, dureeS: 62, vue: false, le: '2026-12-07T08:30:00' });
    expect(await TestBed.inject(Depot).parametres.lire('video:ip-v1')).toMatchObject({ valeur: { secondes: 42.4 } });
    expect(reprise(positions.positions()['ip-v1'])).toBe(42.4);

    await positions.enregistrer('ip-v1', 60.5, 62);
    expect(positions.positions()['ip-v1']).toMatchObject({ secondes: 0, vue: true });
    expect(reprise(positions.positions()['ip-v1'])).toBeNull();
    await positions.enregistrer('ip-v1', 12, 62);
    expect(positions.positions()['ip-v1']).toMatchObject({ secondes: 12, vue: true });

    await TestBed.inject(Depot).parametres.enregistrer({ id: 'video:abimee', valeur: { secondes: 'x' } });
    await positions.recharger();
    expect(Object.keys(positions.positions())).toEqual(['ip-v1']);
    expect([reprise({ secondes: 3, dureeS: 62, vue: false, le: '' }), reprise(null)]).toEqual([null, null]);
  });
});
