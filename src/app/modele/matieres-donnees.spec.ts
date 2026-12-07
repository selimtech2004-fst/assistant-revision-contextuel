/** Contenus des 5 matières (public/data/contenus, chemins de matieres.json) : complets, cohérents, sans doublon. */

import matieresJson from '../../../public/data/contenus/matieres.json';
import { FICHIERS_CONTENUS } from '../../testing/contenus';
import { cheminContenu } from '../context/sources/chargeur-donnees';
import { CatalogueActivites, ListeMatieres, PaquetFlashcards, PaquetQcm, Resume, TYPES_ACTIVITE } from './index';

interface Contenus {
  activites: CatalogueActivites;
  flashcards: PaquetFlashcards;
  qcm: PaquetQcm;
  resumes: Resume[];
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
  };
};

describe('contenus des matières', () => {
  it('chaque matière désigne des fichiers qui existent, sous data/contenus/', () => {
    for (const m of liste) {
      for (const [nature, fichier] of Object.entries(m.fichiers)) {
        if (fichier === null) {
          expect(nature).toBe('annales');
          continue;
        }
        expect(() => cheminContenu(fichier)).not.toThrow();
        if (nature !== 'annales') expect(FICHIERS[fichier], `${m.id} : ${fichier}`).toBeDefined();
      }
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
    });
  }

  it('aucun identifiant de carte, de question ni d’activité n’est partagé entre deux matières', () => {
    const cartes = liste.flatMap((m) => contenus(m.id).flashcards.cartes.map((c) => c.id));
    const questions = liste.flatMap((m) => contenus(m.id).qcm.questions.map((q) => q.id));
    const activites = liste.flatMap((m) => contenus(m.id).activites.activites.map((a) => a.id));
    expect(new Set(cartes).size).toBe(cartes.length);
    expect(new Set(questions).size).toBe(questions.length);
    expect(new Set(activites).size).toBe(activites.length);
  });
});
