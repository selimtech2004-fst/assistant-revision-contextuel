import reglesJson from '../../../public/data/rules.json';
import s1Json from '../../../public/data/scenarios/scenario_s1_trajet.json';
import s4Json from '../../../public/data/scenarios/scenario_s4_erreurs.json';

import { releve } from '../../testing/fabriques';
import { FichierRegles, Scenario } from '../modele';
import { ContexteService } from './contexte.service';
import { LecteurScenario } from './sources/lecteur-scenario';
import { SourceManuelle } from './sources/source-manuelle';

const regles = reglesJson as unknown as FichierRegles;
const s1 = s1Json as unknown as Scenario;
const s4 = s4Json as unknown as Scenario;

describe('service de contexte (source → acquisition → gestionnaire)', () => {
  let service: ContexteService;
  let lecteur: LecteurScenario;

  beforeEach(() => {
    vi.useFakeTimers();
    service = new ContexteService();
    service.configurer(regles);
    lecteur = new LecteurScenario();
    service.ecouter(lecteur);
  });

  afterEach(() => vi.useRealTimers());

  it('suit le lecteur : à 08:42 (S1), le mode transport est actif', () => {
    lecteur.charger(s1);
    lecteur.allerA(2);
    expect(service.courant()?.heure).toBe('08:42:00');
    expect(service.courant()?.maintenus['R1'].actif).toBe(true);
    expect(service.historique()).toHaveLength(4);
    expect(service.preferences()).toEqual(s1.preferences);
  });

  it('repart de zéro à chaque saut : l’historique ne garde que le rejeu', () => {
    lecteur.charger(s1);
    lecteur.allerA(7);
    lecteur.allerA(1);
    expect(service.historique().map((c) => c.heure)).toEqual(['08:30:00', '08:38:00']);
    expect(service.courant()?.maintenus['R1'].actif).toBe(false);
  });

  it('applique la correction prévue par le scénario (S4, état 5)', () => {
    lecteur.charger(s4);
    lecteur.allerA(4);
    expect(service.courant()?.details.lieu).toMatchObject({ valeur: 'cafeteria', statut: 'corrigee' });
    expect(service.courant()?.fiable).toBe(true);
  });

  it('applique tout de suite la réponse de l’étudiant : S1 à 08:53, « Campus » rend le contexte fiable', () => {
    lecteur.charger(s1);
    lecteur.allerA(6);
    expect(service.courant()?.securite.affichageSur).toBe(true);
    const avant = service.historique().length;

    service.corriger({ lieu: 'campus' });

    const ctx = service.courant()!;
    expect(ctx.securite.affichageSur).toBe(false);
    expect(ctx.details.lieu).toMatchObject({ valeur: 'campus', confiance: 1 });
    expect(service.historique()).toHaveLength(avant);
    expect(ctx.transitions).toEqual([{ regle: 'R1', sens: 'sortie', heure: '08:53:00' }]);
  });

  it('change de source : les curseurs manuels prennent le relais', () => {
    lecteur.charger(s1);
    lecteur.allerA(0);
    const manuelle = new SourceManuelle();
    service.ecouter(manuelle);
    manuelle.demarrer(releve('12:00:00'), s1.appareil, s1.preferences);
    manuelle.modifier('bruitDb', 140);
    expect(service.courant()?.anomalies.map((a) => a.code)).toEqual(['hors-plage']);

    lecteur.allerA(3);
    expect(service.courant()?.heure).toBe('12:00:00');
    manuelle.arreter();
  });

  it('refuse un relevé avant toute réinitialisation, et une lecture sans règles', () => {
    expect(() => service.recevoir({ type: 'echantillon', echantillon: { ...releve(), libelle: 'x' } })).toThrow(
      'Aucune réinitialisation',
    );
    const sansRegles = new ContexteService();
    expect(() =>
      sansRegles.recevoir({ type: 'reinitialisation', appareil: s1.appareil, preferences: s1.preferences }),
    ).toThrow('Règles non chargées');
    expect(() => service.corriger({ lieu: 'campus' })).toThrow('Aucun contexte à corriger');
  });
});
