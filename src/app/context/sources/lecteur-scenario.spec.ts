import s1Json from '../../../../public/data/scenarios/scenario_s1_trajet.json';

import { scenarioCourt } from '../../../testing/fabriques';
import { Scenario } from '../../modele';
import { LecteurScenario } from './lecteur-scenario';
import { EvenementSource } from './source';

/** Résume les événements reçus : « reinit », le libellé de l'échantillon, et « h 08:31 » si `heures`. */
function enregistrer(lecteur: LecteurScenario, heures = false): string[] {
  const recus: string[] = [];
  lecteur.abonner((e: EvenementSource) => {
    if (e.type === 'reinitialisation') recus.push('reinit');
    else if (e.type === 'echantillon') recus.push(e.echantillon.libelle);
    else if (heures) recus.push(`h ${e.heure.slice(0, 5)}`);
  });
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

  it('affiche le premier état dès la lecture, puis un état toutes les 5 s ; la mesure cachée part quand l’horloge atteint son heure', () => {
    lecteur.lecture();
    expect(recus).toEqual(['reinit', 'A']);
    expect(lecteur.enLecture()).toBe(true);
    vi.advanceTimersByTime(2499);
    expect(recus).toEqual(['reinit', 'A']);
    vi.advanceTimersByTime(1);
    // 10:00:30, à mi-chemin entre A (10:00) et B (10:01)
    expect(recus).toEqual(['reinit', 'A', 'caché']);
    vi.advanceTimersByTime(2499);
    expect(lecteur.etat()).toBe(0);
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

  it('une seule horloge : elle défile en accéléré, annonce chaque minute pleine, s’arrête en pause et reprend au prorata', () => {
    const l = new LecteurScenario();
    const r = enregistrer(l, true);
    l.charger(s1Json as unknown as Scenario);
    l.lecture();
    expect(l.heure()).toBe('08:30:00');
    // 08:30 → 08:38 en 5 s
    expect(l.acceleration()).toBe(96);
    vi.advanceTimersByTime(2500);
    expect(l.heure()).toBe('08:34:00');
    expect(l.maintenant().getHours() * 60 + l.maintenant().getMinutes()).toBe(8 * 60 + 34);
    expect(r.filter((x) => x.startsWith('h '))).toEqual(['h 08:31', 'h 08:32', 'h 08:33', 'h 08:34']);

    l.pause();
    vi.advanceTimersByTime(10_000);
    expect(l.heure()).toBe('08:34:00');
    expect(l.acceleration()).toBeNull();

    // Il reste 4 min : 2,5 s à la même vitesse.
    l.lecture();
    vi.advanceTimersByTime(2499);
    expect(l.etat()).toBe(0);
    vi.advanceTimersByTime(1);
    expect(l.etat()).toBe(1);
    expect(l.heure()).toBe('08:38:00');
    expect(r.filter((x) => x.startsWith('h '))).toHaveLength(7);

    // 08:38 → 08:42 : 08:39, 08:40, 08:41, puis la mesure cachée de 08:41:30, puis l'état 08:42.
    const avant = r.length;
    vi.advanceTimersByTime(5000);
    expect(r.slice(avant)).toEqual(['h 08:39', 'h 08:40', 'h 08:41', s1Json.echantillons[2].libelle, s1Json.echantillons[3].libelle]);
  });

  it('avancer d’un état ou sauter n’envoie aucun relevé « heure seule » (le rejeu vérifié reste identique)', () => {
    const l = new LecteurScenario();
    const r = enregistrer(l, true);
    l.charger(s1Json as unknown as Scenario);
    l.allerA(7);
    expect(r.some((x) => x.startsWith('h '))).toBe(false);
    expect(l.heure()).toBe('08:58:00');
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
