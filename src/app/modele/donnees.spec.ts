/**
 * Cohérence des fichiers JSON de public/data avec le modèle.
 * TypeScript type les JSON « à plat » (string au lieu des listes fermées) : ce test vérifie
 * à l'exécution ce que le typage ne peut pas garantir.
 */

import reglesJson from '../../../public/data/rules.json';
import indexJson from '../../../public/data/scenarios/index.json';
import s1Json from '../../../public/data/scenarios/scenario_s1_trajet.json';
import s2Json from '../../../public/data/scenarios/scenario_s2_bibliotheque.json';
import s3Json from '../../../public/data/scenarios/scenario_s3_soir.json';
import s4Json from '../../../public/data/scenarios/scenario_s4_erreurs.json';
import activitesJson from '../../../public/data/contenus/activites.json';
import flashcardsJson from '../../../public/data/contenus/flashcards.json';
import annalesJson from '../../../public/data/contenus/annales.json';
import resumesJson from '../../../public/data/contenus/resumes.json';
import qcmJson from '../../../public/data/contenus/qcm.json';
import matieresJson from '../../../public/data/contenus/matieres.json';

import {
  ACTIONS,
  CatalogueActivites,
  EVENEMENTS,
  Echantillon,
  FichierRegles,
  INITIATIVES,
  LIEUX,
  MATIERE_PAR_DEFAUT,
  MODES_VISUELS,
  Mesure,
  OPERATEURS,
  PLAGES,
  PaquetFlashcards,
  PaquetQcm,
  STYLES_APPRENTISSAGE,
  RESEAUX,
  ReferenceScenario,
  Resume,
  SOURCES,
  Scenario,
  SujetAnnales,
  TERMINAUX,
  TYPES_ACTIVITE,
  TYPES_ADAPTATION,
  TYPES_PROPOSITION,
  VARIABLES,
} from './index';

const regles = reglesJson as unknown as FichierRegles;
const index = indexJson as unknown as ReferenceScenario[];
const scenarios = [s1Json, s2Json, s3Json, s4Json] as unknown as Scenario[];
const s1 = s1Json as unknown as Scenario;
const s4 = s4Json as unknown as Scenario;
const catalogue = activitesJson as unknown as CatalogueActivites;
const paquet = flashcardsJson as unknown as PaquetFlashcards;
const annales = annalesJson as unknown as SujetAnnales;
const resumes = resumesJson as unknown as Resume[];
const qcm = qcmJson as unknown as PaquetQcm;

const secondes = (heure: string): number => {
  const [h, m, s = 0] = heure.split(':').map(Number);
  return h * 3600 + m * 60 + s;
};

const mesures = (e: Echantillon): [string, Mesure<unknown>][] => [
  ...Object.entries(e.plateforme),
  ...Object.entries(e.utilisateur),
  ...Object.entries(e.environnement),
];

const idsRegles = regles.regles.map((r) => r.id);
const typesCatalogue = new Set(catalogue.activites.map((a) => a.type));

describe('rules.json', () => {
  it('contient R1, R1b et R2 à R7, avec des identifiants uniques', () => {
    expect(idsRegles).toEqual(['R1', 'R1b', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7']);
  });

  it('fixe le seuil de confiance à 0,60', () => {
    expect(regles.seuilConfiance).toBe(0.6);
  });

  it.each(regles.regles)('$id n’utilise que des valeurs connues', (r) => {
    expect(EVENEMENTS).toContain(r.evenement);
    expect(ACTIONS).toContain(r.action);
    expect(INITIATIVES).toContain(r.initiative);
    expect(r.conditions.length).toBeGreaterThan(0);
    for (const c of [...r.conditions, ...(r.sortie?.conditions ?? [])]) {
      expect(VARIABLES).toContain(c.variable);
      expect(OPERATEURS).toContain(c.operateur);
    }
    for (const t of r.typesAdaptation) expect(TYPES_ADAPTATION).toContain(t);
    for (const p of r.poids) expect(typesCatalogue.has(p.type)).toBe(true);
    for (const t of r.exclut ?? []) expect(typesCatalogue.has(t)).toBe(true);
    expect(r.explication.length).toBeGreaterThan(10);
  });

  it('a des bonus de terminal qui visent des activités du catalogue', () => {
    for (const b of regles.bonusTerminal) {
      expect(TERMINAUX).toContain(b.terminal);
      expect(typesCatalogue.has(b.type)).toBe(true);
    }
  });

  it('a des bonus de préférence (visuel, texte) qui visent des activités du catalogue', () => {
    expect(regles.bonusPreference?.map((b) => b.style)).toEqual(['visuel', 'texte']);
    for (const b of regles.bonusPreference ?? []) {
      expect(STYLES_APPRENTISSAGE).toContain(b.style);
      expect(typesCatalogue.has(b.type)).toBe(true);
    }
  });

  it('donne à R1 une hystérésis : entrée > 15 km/h pendant 30 s, sortie < 5 km/h pendant 2 min', () => {
    const r1 = regles.regles.find((r) => r.id === 'R1')!;
    expect(r1.pendantS).toBe(30);
    expect(r1.conditions).toContainEqual({ variable: 'vitesseKmh', operateur: '>', valeur: 15 });
    expect(r1.sortie).toEqual({
      conditions: [{ variable: 'vitesseKmh', operateur: '<', valeur: 5 }],
      pendantS: 120,
    });
  });

  it('donne à R5 +30 aux annales et au QCM', () => {
    const r5 = regles.regles.find((r) => r.id === 'R5')!;
    expect(r5.poids).toEqual([
      { type: 'annales', points: 30 },
      { type: 'qcm', points: 30 },
    ]);
  });
});

describe('scénarios', () => {
  it('index.json référence S1, S2, S3 et S4', () => {
    expect(index.map((r) => r.id)).toEqual(scenarios.map((s) => s.id));
  });

  describe.each(scenarios)('$id', (s) => {
    it('a un terminal connu et des échantillons triés par heure', () => {
      expect(TERMINAUX).toContain(s.appareil.terminal);
      const heures = s.echantillons.map((e) => secondes(e.heure));
      for (let i = 1; i < heures.length; i++) expect(heures[i]).toBeGreaterThan(heures[i - 1]);
    });

    it('numérote les états visibles toutes les intervalleS secondes, sans t pour les mesures cachées', () => {
      const visibles = s.echantillons.filter((e) => !e.cachee);
      expect(visibles.map((e) => e.t)).toEqual(visibles.map((_, i) => i * s.intervalleS));
      for (const e of s.echantillons.filter((x) => x.cachee)) {
        expect(e.t).toBeUndefined();
        expect(e.note).toBeTruthy();
      }
    });

    it('n’a que des valeurs dans les plages et les listes connues, sauf les erreurs annoncées', () => {
      for (const e of s.echantillons) {
        for (const [, m] of mesures(e)) {
          expect(SOURCES).toContain(m.source);
          expect(m.confiance).toBeGreaterThanOrEqual(0);
          expect(m.confiance).toBeLessThanOrEqual(1);
        }
        const annoncees = e.attendu?.contexte?.anomalies ?? [];
        const { bruitDb, vitesseKmh, lieu } = e.environnement;
        const { batterie, reseau } = e.plateforme;
        for (const [nom, m] of [
          ['bruitDb', bruitDb],
          ['vitesseKmh', vitesseKmh],
          ['batterie', batterie],
        ] as const) {
          if (m.valeur !== null && !annoncees.includes(`${nom}:hors-plage`)) {
            expect(m.valeur).toBeGreaterThanOrEqual(PLAGES[nom].min);
            expect(m.valeur).toBeLessThanOrEqual(PLAGES[nom].max);
          }
        }
        expect(RESEAUX).toContain(reseau.valeur);
        if (lieu.valeur !== null) expect(LIEUX).toContain(lieu.valeur);
      }
    });

    it('n’attend que des règles, modes et propositions connus', () => {
      for (const e of s.echantillons) {
        expect(e.attendu).toBeDefined();
        const a = e.attendu!;
        for (const id of [...a.declenchees, ...(a.terminees ?? [])]) expect(idsRegles).toContain(id);
        if (a.mode) expect(MODES_VISUELS).toContain(a.mode);
        if (a.proposition) expect(TYPES_PROPOSITION).toContain(a.proposition);
      }
    });
  });
});

describe('S1 « Trajet du matin »', () => {
  const visibles = s1.echantillons.filter((e) => !e.cachee);
  const cachees = s1.echantillons.filter((e) => e.cachee);

  it('a 8 états visibles et au plus 3 mesures cachées', () => {
    expect(visibles.length).toBe(8);
    expect(cachees.length).toBeLessThanOrEqual(3);
  });

  it('suit le tableau du brief (heure et règle de chaque état)', () => {
    expect(visibles.map((e) => e.heure.slice(0, 5))).toEqual([
      '08:30', '08:38', '08:42', '08:45', '08:48', '08:50', '08:53', '08:58',
    ]);
    expect(visibles.map((e) => e.attendu?.declenchees)).toEqual([
      ['R5'], [], ['R1'], ['R2'], ['R3'], [], [], ['R6'],
    ]);
  });

  it('remplit les conditions de R1 depuis 30 s à 08:42', () => {
    const avant = s1.echantillons.find((e) => e.heure === '08:41:30')!;
    expect(avant.environnement.vitesseKmh.valeur).toBeGreaterThan(15);
    expect(avant.environnement.bruitDb.valeur).toBeGreaterThanOrEqual(70);
  });

  it('n’a qu’un désaccord entre capteurs : à 08:53, GPS « campus » (0,70) contre Wi-Fi « maison »', () => {
    const conflits = s1.echantillons.flatMap((e) =>
      mesures(e)
        .filter(([, m]) => m.conflit)
        .map(([nom, m]) => `${e.heure} ${nom} ${m.confiance}`),
    );
    expect(conflits).toEqual(['08:53:00 lieu 0.7']);
    const lieu = s1.echantillons.find((e) => e.heure === '08:53:00')!.environnement.lieu;
    expect(lieu.conflit).toEqual({ source: 'wifi', valeur: 'maison' });
  });
});

describe('S4 « Capteurs défaillants »', () => {
  it('a 5 états visibles, sans mesure cachée, chacun avec ses attentes de contexte', () => {
    expect(s4.echantillons.length).toBe(5);
    expect(s4.echantillons.every((e) => !e.cachee && e.attendu?.contexte)).toBe(true);
  });

  it('enchaîne les pannes prévues : hors plage, micro refusé, GPS contradictoire, puis correction', () => {
    const [e1, e2, e3, e4, e5] = s4.echantillons;
    expect(e1.environnement.bruitDb.valeur).toBe(75);
    expect(e1.plateforme.reseau.valeur).toBe('wifi');
    expect(e2.environnement.bruitDb.valeur).toBe(140);
    expect(e3.environnement.bruitDb.refus).toBe(true);
    expect(e4.environnement.lieu.valeur).toBe('bus');
    expect(e4.environnement.vitesseKmh.valeur).toBe(0);
    expect(e5.correction).toEqual({ lieu: 'cafeteria', ambiance: 'calme' });
    expect(s4.echantillons.filter((e) => e.correction).length).toBe(1);
  });
});

describe('matieres.json', () => {
  it('liste 5 matières aux identifiants uniques (minuscules, chiffres, tirets), Informatique pervasive en premier', () => {
    const ids = matieresJson.matieres.map((m) => m.id);
    expect(ids).toEqual(['pervasive', 'graphes', 'probabilites', 'reseaux', 'test-logiciel']);
    expect(ids[0]).toBe(MATIERE_PAR_DEFAUT);
    for (const m of matieresJson.matieres) {
      expect(m.id).toMatch(/^[a-z0-9-]{1,40}$/);
      expect(m.code).toMatch(/^[A-Z]{2}$/);
      expect(m.nom.length).toBeGreaterThan(0);
      expect(m.description.length).toBeGreaterThan(0);
    }
    expect(new Set(matieresJson.matieres.map((m) => m.code)).size).toBe(5);
  });
});

describe('contenus', () => {
  it('a des activités aux identifiants uniques et aux types connus', () => {
    const ids = catalogue.activites.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const a of catalogue.activites) {
      expect(TYPES_ACTIVITE).toContain(a.type);
      if (a.versionCourte) expect(a.versionCourte.dureeMin).toBeLessThan(a.dureeMin);
      if (a.chapitre !== null) {
        expect(catalogue.chapitres.map((c) => c.numero)).toContain(a.chapitre);
      }
    }
  });

  it('a 10 flashcards uniques rattachées à des chapitres connus', () => {
    const chapitres = catalogue.chapitres.map((c) => c.numero);
    expect(catalogue.activites.map((a) => a.id)).toContain(paquet.activite);
    expect(paquet.cartes.length).toBe(10);
    expect(new Set(paquet.cartes.map((c) => c.id)).size).toBe(10);
    for (const c of paquet.cartes) expect(chapitres).toContain(c.chapitre);
  });

  it('a un sujet d’annales de 20 points en 90 min, dont la partie 1 (Q1 et Q2) dure 20 min', () => {
    const activite = catalogue.activites.find((a) => a.id === annales.activite)!;
    expect(annales.questions.reduce((t, q) => t + q.points, 0)).toBe(20);
    expect(annales.questions.reduce((t, q) => t + q.dureeMin, 0)).toBe(activite.dureeMin);
    const partie1 = annales.questions.filter((q) => q.numero <= 2);
    expect(partie1.reduce((t, q) => t + q.dureeMin, 0)).toBe(activite.versionCourte?.dureeMin);
    expect(activite.versionCourte?.dureeMin).toBe(20);
  });

  it('a une page de résumé par chapitre (3 idées, des paragraphes), ouverte par le résumé express et le résumé audio', () => {
    expect(resumes.map((r) => r.chapitre)).toEqual(catalogue.chapitres.map((c) => c.numero));
    for (const r of resumes) {
      expect(r.idees.length).toBe(3);
      expect(r.paragraphes.length).toBeGreaterThan(0);
    }
    for (const a of catalogue.activites.filter((x) => x.type === 'resume' || x.type === 'audio')) {
      expect(resumes.find((r) => r.activite === a.id)?.chapitre).toBe(a.chapitre);
    }
  });

  it('a un QCM de 10 questions à 4 réponses, une bonne réponse et une explication chacune ; QCM rapide = 5', () => {
    const chapitres = catalogue.chapitres.map((c) => c.numero);
    const activite = catalogue.activites.find((a) => a.id === qcm.activite)!;
    expect(activite.type).toBe('qcm');
    expect(qcm.questions.length).toBe(10);
    expect(activite.detail).toBe('10 questions');
    expect(qcm.versionCourte).toBe(5);
    expect(activite.versionCourte?.detail).toBe('5 questions');
    expect(new Set(qcm.questions.map((q) => q.id)).size).toBe(10);
    for (const q of qcm.questions) {
      expect(q.choix.length).toBe(4);
      expect(new Set(q.choix).size).toBe(4);
      expect(q.bonne).toBeGreaterThanOrEqual(0);
      expect(q.bonne).toBeLessThan(4);
      expect(q.explication.length).toBeGreaterThan(20);
      expect(chapitres).toContain(q.chapitre);
    }
  });
});

describe('textes', () => {
  it('ne contiennent aucun émoji', () => {
    const tout = JSON.stringify([regles, index, scenarios, catalogue, paquet, annales, resumes, qcm]);
    expect(tout).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});
