import s1Json from '../../../../public/data/scenarios/scenario_s1_trajet.json';

import { scenarioCourt } from '../../../testing/fabriques';
import { Scenario } from '../../modele';
import { LecteurScenario } from './lecteur-scenario';
import { EvenementSource } from './source';

/** Résume les événements reçus : « reinit » ou le libellé de l'échantillon. */
function enregistrer(lecteur: LecteurScenario): string[] {
  const recus: string[] = [];
  lecteur.abonner((e: EvenementSource) => recus.push(e.type === 'reinitialisation' ? 'reinit' : e.echantillon.libelle));
  return recus;
}

describe('lecteur de scénario', () => {
  let lecteur: LecteurScenario;
  let recus: string[];

  beforeEach(() => {
    vi.useFakeTimers();
    lecteur = new LecteurScenario();
    recus = enregistrer(lecteur);
    lecteur.charger(scenarioCourt());
  });

  afterEach(() => vi.useRealTimers());

  it('se réinitialise au chargement, sans encore envoyer d’état', () => {
    expect(recus).toEqual(['reinit']);
    expect(lecteur.etat()).toBe(-1);
    expect(lecteur.etats().map((e) => e.libelle)).toEqual(['A', 'B', 'C']);
  });

  it('affiche le premier état dès la lecture, puis un état toutes les 5 s, mesure cachée comprise', () => {
    lecteur.lecture();
    expect(recus).toEqual(['reinit', 'A']);
    expect(lecteur.enLecture()).toBe(true);
    vi.advanceTimersByTime(4999);
    expect(recus).toEqual(['reinit', 'A']);
    vi.advanceTimersByTime(1);
    expect(recus).toEqual(['reinit', 'A', 'caché', 'B']);
    expect(lecteur.etat()).toBe(1);
  });

  it('s’arrête seul au dernier état', () => {
    lecteur.lecture();
    vi.advanceTimersByTime(10_000);
    expect(lecteur.etat()).toBe(2);
    expect(lecteur.termine()).toBe(true);
    expect(lecteur.enLecture()).toBe(false);
    vi.advanceTimersByTime(20_000);
    expect(recus).toEqual(['reinit', 'A', 'caché', 'B', 'C']);
  });

  it('se met en pause et reprend là où il s’était arrêté', () => {
    lecteur.lecture();
    lecteur.pause();
    vi.advanceTimersByTime(20_000);
    expect(recus).toEqual(['reinit', 'A']);
    lecteur.lecture();
    vi.advanceTimersByTime(5000);
    expect(recus).toEqual(['reinit', 'A', 'caché', 'B']);
  });

  it('saute à un état en rejouant tout depuis le début, et se met en pause', () => {
    lecteur.lecture();
    lecteur.allerA(2);
    expect(recus).toEqual(['reinit', 'A', 'reinit', 'A', 'caché', 'B', 'C']);
    expect(lecteur.etat()).toBe(2);
    expect(lecteur.enLecture()).toBe(false);
  });

  it('borne le saut aux états existants', () => {
    lecteur.allerA(99);
    expect(lecteur.etat()).toBe(2);
    lecteur.allerA(-4);
    expect(lecteur.etat()).toBe(0);
  });

  it('recommence au début si on relance la lecture à la fin', () => {
    lecteur.allerA(2);
    recus.length = 0;
    lecteur.lecture();
    expect(recus).toEqual(['reinit', 'A']);
    expect(lecteur.enLecture()).toBe(true);
  });

  it('attend la réponse de l’étudiant avec un message, puis reprend la lecture', () => {
    lecteur.lecture();
    lecteur.mettreEnAttente('En attente de la réponse de l’étudiant (R2)');
    expect(lecteur.attente()).toBe('En attente de la réponse de l’étudiant (R2)');
    expect(lecteur.enLecture()).toBe(false);
    vi.advanceTimersByTime(20_000);
    expect(recus).toEqual(['reinit', 'A']);
    lecteur.lecture();
    expect(lecteur.enLecture()).toBe(false);

    lecteur.reprendre();
    expect(lecteur.attente()).toBeNull();
    expect(lecteur.enLecture()).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(recus).toEqual(['reinit', 'A', 'caché', 'B']);
  });

  it('reste en pause après la réponse si la lecture n’était pas lancée', () => {
    lecteur.allerA(0);
    lecteur.mettreEnAttente('En attente');
    lecteur.reprendre();
    expect(lecteur.enLecture()).toBe(false);
  });

  it('efface l’attente quand on saute à un autre état', () => {
    lecteur.lecture();
    lecteur.mettreEnAttente('En attente');
    lecteur.allerA(1);
    expect(lecteur.attente()).toBeNull();
    lecteur.reprendre();
    expect(lecteur.enLecture()).toBe(false);
  });

  it('refuse de lire sans scénario', () => {
    expect(() => new LecteurScenario().lecture()).toThrow('Aucun scénario chargé.');
  });

  it('rejoue S1 : 8 états visibles et 11 relevés en 35 s', () => {
    const l = new LecteurScenario();
    const r = enregistrer(l);
    l.charger(s1Json as unknown as Scenario);
    l.lecture();
    vi.advanceTimersByTime(35_000);
    expect(r.filter((x) => x !== 'reinit')).toHaveLength(11);
    expect(l.etat()).toBe(7);
    expect(l.termine()).toBe(true);
  });
});
