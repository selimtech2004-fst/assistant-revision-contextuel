/** Contenus des 5 matières (public/data/contenus, chemins de matieres.json) : complets, cohérents, sans doublon. */

import matieresJson from '../../../public/data/contenus/matieres.json';
import vttContexte from '../../../public/data/videos/pervasive/contexte-upe.vtt';
import vttHysteresis from '../../../public/data/videos/pervasive/hysteresis-confiance.vtt';
import vttRegles from '../../../public/data/videos/pervasive/regles-eca.vtt';
import { FICHIERS_CONTENUS } from '../../testing/contenus';
import { cheminContenu } from '../context/sources/chargeur-donnees';
import { VIDEO_MAX_OCTETS, cheminVideo } from '../donnees/telechargements';
import { lireVtt } from '../ui/video/videos';
import {
  CatalogueActivites,
  CatalogueVideos,
  FichierAnnales,
  ListeMatieres,
  PaquetFlashcards,
  PaquetQcm,
  Resume,
  TYPES_ACTIVITE,
} from './index';

interface Contenus {
  activites: CatalogueActivites;
  flashcards: PaquetFlashcards;
  qcm: PaquetQcm;
  resumes: Resume[];
  videos: CatalogueVideos;
}

const FICHIERS = FICHIERS_CONTENUS;

const liste = (matieresJson as ListeMatieres).matieres;
const contenus = (id: string): Contenus => {
  const f = liste.find((m) => m.id === id)!.fichiers;
  return {
    activites: FICHIERS[f.activites] as CatalogueActivites,
    flashcards: FICHIERS[f.flashcards] as PaquetFlashcards,
    qcm: FICHIERS[f.qcm] as PaquetQcm,
    resumes: FICHIERS[f.resumes] as Resume[],
    videos: FICHIERS[f.videos!] as CatalogueVideos,
  };
};

describe('contenus des matières', () => {
  it('chaque matière désigne des fichiers qui existent, sous data/contenus/ (annales comprises)', () => {
    for (const m of liste) {
      for (const [nature, fichier] of Object.entries(m.fichiers)) {
        expect(fichier, `${m.id} : ${nature}`).not.toBeNull();
        expect(() => cheminContenu(fichier!)).not.toThrow();
        expect(FICHIERS[fichier!], `${m.id} : ${fichier}`).toBeDefined();
      }
      // L'activité « annales » du catalogue est celle du fichier de sujets.
      const annales = FICHIERS[m.fichiers.annales!] as FichierAnnales;
      const activite = (FICHIERS[m.fichiers.activites] as CatalogueActivites).activites.find((a) => a.type === 'annales');
      expect(activite?.id, m.id).toBe(annales.activite);
      expect(activite?.dureeMin, m.id).toBe(annales.sujets[0].dureeMin);
      expect(activite?.versionCourte?.dureeMin, m.id).toBe(20);
    }
    expect(() => cheminContenu('../rules.json')).toThrow('Fichier de contenu invalide');
  });

  for (const m of liste) {
    describe(m.nom, () => {
      const c = contenus(m.id);
      const chapitres = c.activites.chapitres.map((x) => x.numero);
      const activites = c.activites.activites.map((a) => a.id);

      it('a un catalogue avec QCM, flashcards, résumé audio et résumé express', () => {
        expect(new Set(activites).size).toBe(activites.length);
        for (const type of ['qcm', 'flashcards', 'audio', 'resume'] as const) {
          expect(c.activites.activites.some((a) => a.type === type)).toBe(true);
        }
        for (const a of c.activites.activites) {
          expect(TYPES_ACTIVITE).toContain(a.type);
          if (a.chapitre !== null) expect(chapitres).toContain(a.chapitre);
          if (a.versionCourte) expect(a.versionCourte.dureeMin).toBeLessThan(a.dureeMin);
          expect(a.audio).toBe(a.type === 'audio');
        }
      });

      it('a 10 flashcards et 10 questions de QCM rattachées à ses chapitres', () => {
        expect(activites).toContain(c.flashcards.activite);
        expect(activites).toContain(c.qcm.activite);
        expect(c.flashcards.cartes).toHaveLength(10);
        expect(c.qcm.questions).toHaveLength(10);
        expect(c.qcm.versionCourte).toBe(5);
        for (const carte of c.flashcards.cartes) {
          expect(chapitres).toContain(carte.chapitre);
          expect(carte.question.trim().length).toBeGreaterThan(0);
          expect(carte.reponse.trim().length).toBeGreaterThan(0);
        }
        for (const q of c.qcm.questions) {
          expect(chapitres).toContain(q.chapitre);
          expect(q.choix).toHaveLength(4);
          expect(new Set(q.choix).size).toBe(4);
          expect(q.bonne).toBeGreaterThanOrEqual(0);
          expect(q.bonne).toBeLessThan(4);
          expect(q.explication.length).toBeGreaterThan(0);
        }
      });

      it('a un résumé : une page par chapitre, 3 idées ; le résumé audio et le résumé express ouvrent une page', () => {
        expect(c.resumes.map((r) => r.chapitre).sort((a, b) => a - b)).toEqual(chapitres);
        for (const r of c.resumes) {
          expect(r.idees.length).toBeGreaterThanOrEqual(3);
          expect(r.paragraphes.length).toBeGreaterThanOrEqual(3);
        }
        for (const a of c.activites.activites.filter((x) => x.type === 'audio' || x.type === 'resume')) {
          const page = c.resumes.find((r) => r.activite === a.id);
          expect(page, a.id).toBeDefined();
          expect(page!.chapitre).toBe(a.chapitre);
        }
      });

      it('a des vidéos rattachées à ses chapitres ; un fichier, des sous-titres et une affiche sous data/videos/, ou « Vidéo à ajouter »', () => {
        expect(c.videos.videos.length).toBeGreaterThan(0);
        for (const v of c.videos.videos) {
          expect(chapitres, v.id).toContain(v.chapitre);
          expect(v.titre.trim().length).toBeGreaterThan(0);
          expect(v.dureeS).toBeGreaterThan(0);
          if (v.fichier === null) {
            expect([v.sousTitres, v.affiche, v.octets]).toEqual([null, null, null]);
            continue;
          }
          expect(v.fichier).toMatch(/\.(mp4|webm)$/);
          expect(v.sousTitres).toMatch(/\.vtt$/);
          for (const f of [v.fichier, v.sousTitres!, v.affiche!]) expect(() => cheminVideo(f)).not.toThrow();
          expect(v.octets).toBeGreaterThan(0);
          expect(v.octets).toBeLessThanOrEqual(VIDEO_MAX_OCTETS);
        }
      });
    });
  }

  it('Informatique pervasive : trois vidéos d’environ une minute, moins de 10 Mo, sous-titres calés sur leur durée', () => {
    const videos = contenus('pervasive').videos.videos;
    expect(videos.map((v) => v.titre)).toEqual(['Le contexte U/P/E', 'Les règles ECA', 'Hystérésis et confiance']);
    const vtt: Record<string, string> = { 'ip-v1': vttContexte, 'ip-v2': vttRegles, 'ip-v3': vttHysteresis };
    for (const v of videos) {
      expect(v.dureeS, v.id).toBeGreaterThanOrEqual(50);
      expect(v.dureeS, v.id).toBeLessThanOrEqual(80);
      expect(v.octets!, v.id).toBeLessThan(10_000_000);
      const repliques = lireVtt(vtt[v.id]);
      expect(repliques.length, v.id).toBeGreaterThan(10);
      expect(repliques[0].debut).toBeLessThan(1);
      expect(repliques.at(-1)!.fin).toBeLessThanOrEqual(v.dureeS + 1);
      for (const r of repliques) {
        expect(r.texte.split('\n').length).toBeLessThanOrEqual(2);
        expect(r.fin).toBeGreaterThan(r.debut);
      }
    }
  });

  it('aucun identifiant de carte, de question, d’activité ni de vidéo n’est partagé entre deux matières', () => {
    const cartes = liste.flatMap((m) => contenus(m.id).flashcards.cartes.map((c) => c.id));
    const questions = liste.flatMap((m) => contenus(m.id).qcm.questions.map((q) => q.id));
    const activites = liste.flatMap((m) => contenus(m.id).activites.activites.map((a) => a.id));
    const videos = liste.flatMap((m) => contenus(m.id).videos.videos.map((v) => v.id));
    expect(new Set(videos).size).toBe(videos.length);
    expect(new Set(cartes).size).toBe(cartes.length);
    expect(new Set(questions).size).toBe(questions.length);
    expect(new Set(activites).size).toBe(activites.length);
  });
});
