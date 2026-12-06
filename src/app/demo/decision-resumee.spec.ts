import s1Json from '../../../public/data/scenarios/scenario_s1_trajet.json';
import s4Json from '../../../public/data/scenarios/scenario_s4_erreurs.json';

import { donneesCatalogue, donneesRegles } from '../../testing/fabriques';
import { Scenario } from '../modele';
import { rejouerScenario } from '../engine/verification';
import { resumerDecision } from './decision-resumee';

const s1 = s1Json as unknown as Scenario;
const s4 = s4Json as unknown as Scenario;
const regles = donneesRegles();
const pas = rejouerScenario(s1, regles, donneesCatalogue());
const a = (heure: string) => resumerDecision(pas.find((p) => p.echantillon.heure === heure)!.etape, regles);

describe('carte « Décision du moteur » et codes de la frise', () => {
  it('donne le code de chaque état visible de S1, comme la maquette', () => {
    const visibles = pas.filter((p) => !p.echantillon.cachee).map((p) => resumerDecision(p.etape, regles).code);
    expect(visibles).toEqual(['R5', '—', 'R1', 'R2', 'R3', 'HYS', 'CONF', 'R6']);
  });

  it('résume aussi les mesures cachées : R1b (bruit) aussitôt, hystérésis, sortie de R1 puis de R1b', () => {
    expect(['08:41:30', '08:49:20', '08:55:00'].map((h) => a(h).code)).toEqual(['R1b', 'HYS', 'R1↓']);
    // R1b n'a pas de durée : le bruit suffit ; R1 attend encore ses 30 s (journal : DUR).
    expect(a('08:41:30')).toMatchObject({ titre: 'Lieu bruyant', condition: 'bruit 80 ≥ 70 dB' });
    expect(a('08:55:00')).toMatchObject({ titre: 'Sortie du mode transport', nature: 'sortie', autres: ['R1b↓'] });
  });

  it('R1 : conditions avec leurs valeurs, durée, initiative, type et effet visible', () => {
    expect(a('08:42:00')).toEqual({
      code: 'R1',
      nature: 'regle',
      titre: 'En déplacement',
      condition: 'vitesse 25 > 15 km/h · stable 30 s',
      initiative: 'Système',
      type: 'Présentation + interaction',
      action: 'Une colonne, très gros boutons, activités courtes, sans annales à rédiger',
      autres: [],
    });
    expect(a('08:30:00').action).toBe('Annales recommandées en tête, badge J-3');
    expect(a('08:45:00')).toMatchObject({ initiative: 'Mixte', condition: 'batterie 19 < 20 % ∧ en charge = non' });
  });

  it('08:38 : aucune règle, les conditions de R1 restent fausses, l’écran reste stable', () => {
    expect(a('08:38:00')).toMatchObject({
      titre: 'Aucune règle déclenchée',
      condition: 'vitesse 5 ≤ 15 km/h · bruit 65 < 70 dB',
      action: "Variation non significative : l'écran reste stable",
    });
  });

  it('08:50 : l’hystérésis passe avant la fin de R3 (retour du réseau), signalée à part', () => {
    expect(a('08:50:00')).toMatchObject({
      titre: 'Hystérésis : pas de sortie',
      condition: 'sortie R1 si vitesse 3 < 5 km/h pendant 2 min · ici 40 s',
      autres: ['R3↓'],
    });
  });

  it('08:53 : contexte incertain, désaccord GPS / Wi-Fi et confiance sous le seuil', () => {
    expect(a('08:53:00')).toMatchObject({
      code: 'CONF',
      nature: 'alerte',
      condition: 'GPS « campus » ≠ Wi-Fi « maison » · confiance 0,42 < 0,60',
      action: "Pas d'adaptation risquée : affichage sûr et demande de confirmation",
    });
  });

  it('S4 : anomalies de capteurs (ACQ), contradiction (CONF), puis contexte confirmé (ETU)', () => {
    const p4 = rejouerScenario(s4, regles, donneesCatalogue());
    const r = p4.map((p) => resumerDecision(p.etape, regles));
    // 12:10 : cafétéria à 75 dB, R1b ; 12:12 : micro refusé, R1b s'arrête faute de mesure (l'anomalie passe devant).
    expect(r.map((x) => x.code)).toEqual(['R1b', 'ACQ', 'ACQ', 'CONF', 'ETU']);
    expect(r[2].autres).toEqual(['R1b↓']);
    expect(r[1]).toMatchObject({ titre: 'Valeur rejetée', action: "75 dB repris (dernier état fiable, confiance 0,81) : l'écran ne bouge pas" });
    expect(r[2].action).toBe("Valeur jamais estimée : pas d'audio par sécurité, question « Lieu bruyant ? »");
    expect(r[4].condition).toBe('lieu = cafétéria · bruit = 45 dB');
  });
});
