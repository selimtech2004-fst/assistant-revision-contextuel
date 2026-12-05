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

  it('résume aussi les mesures cachées : durée de R1 en cours, hystérésis, sortie de R1', () => {
    expect(['08:41:30', '08:49:20', '08:55:00'].map((h) => a(h).code)).toEqual(['DUR', 'HYS', 'R1↓']);
    expect(a('08:41:30').condition).toBe('vitesse 24 > 15 km/h ∧ bruit 80 ≥ 70 dB · depuis 0 s sur 30 s');
    expect(a('08:55:00')).toMatchObject({ titre: 'Sortie du mode transport', nature: 'sortie' });
  });

  it('R1 : conditions avec leurs valeurs, durée, initiative, type et effet visible', () => {
    expect(a('08:42:00')).toEqual({
      code: 'R1',
      nature: 'regle',
      titre: 'Mode transport',
      condition: 'vitesse 25 > 15 km/h ∧ bruit 82 ≥ 70 dB · stable 30 s',
      initiative: 'Système',
      type: 'Présentation + interaction',
      action: 'Une colonne, très gros boutons, flashcards texte, son coupé',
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
    expect(r.map((x) => x.code)).toEqual(['—', 'ACQ', 'ACQ', 'CONF', 'ETU']);
    expect(r[1]).toMatchObject({ titre: 'Valeur rejetée', action: "75 dB repris (dernier état fiable, confiance 0,81) : l'écran ne bouge pas" });
    expect(r[2].action).toBe("Valeur jamais estimée : pas d'audio par sécurité, question « Lieu bruyant ? »");
    expect(r[4].condition).toBe('lieu = cafétéria · bruit = 45 dB');
  });
});
