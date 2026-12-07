import { TestBed } from '@angular/core/testing';

import s1Json from '../../../public/data/scenarios/scenario_s1_trajet.json';

import { donneesCatalogue, donneesRegles } from '../../testing/fabriques';
import { Scenario } from '../modele';
import { LecteurScenario } from '../context/sources/lecteur-scenario';
import { AdaptationService } from '../engine/adaptation/adaptation.service';
import { rejouerScenario } from '../engine/verification';
import { construireJournal } from './journal-eca';

const s1 = s1Json as unknown as Scenario;
const regles = donneesRegles();

describe('journal des règles ECA', () => {
  const journal = construireJournal(
    rejouerScenario(s1, regles, donneesCatalogue()).map((p) => ({ ...p, geste: null })),
    regles,
  );
  const chrono = [...journal].reverse();

  it('raconte S1 dans l’ordre, mesures cachées comprises (le plus récent en premier à l’écran)', () => {
    expect(chrono.map((e) => `${e.heure} ${e.code}`)).toEqual([
      '08:30 R5',
      '08:38 —',
      '08:41:30 R1b',
      '08:41:30 DUR',
      '08:42 R1',
      '08:45 R2',
      '08:48 ACQ',
      '08:48 R3',
      '08:49:20 HYS',
      '08:50 R3↓',
      '08:50 HYS',
      '08:53 ACQ',
      '08:53 CONF',
      '08:55 CONF',
      '08:55 R1↓',
      '08:55 R1b↓',
      '08:58 R6',
    ]);
    expect(journal[0].code).toBe('R6');
  });

  it('écrit événement → condition → action', () => {
    const e = (heure: string, code: string) => chrono.find((x) => x.heure === heure && x.code === code)!;
    expect(e('08:42', 'R1')).toEqual({
      heure: '08:42',
      code: 'R1',
      nature: 'regle',
      titre: 'En déplacement',
      detail: 'vitesse mise à jour : vitesse 25 > 15 km/h pendant 30 s → mode transport',
    });
    expect(e('08:41:30', 'R1b')).toMatchObject({ titre: 'Lieu bruyant', detail: 'bruit mis à jour : bruit 80 ≥ 70 dB → son coupé, activités visuelles' });
    expect(e('08:30', 'R5').detail).toContain('→ annales en tête, badge J-3');
    expect(e('08:45', 'R2').titre).toBe('Mode économie proposé');
    expect(e('08:48', 'ACQ')).toMatchObject({ titre: 'GPS perdu', detail: 'lieu, vitesse = null → dernier état fiable conservé' });
    expect(e('08:50', 'HYS').detail).toBe('vitesse 3 < 5 km/h depuis 40 s < 2 min requises');
    expect(e('08:53', 'CONF').detail).toBe('GPS « campus » ≠ Wi-Fi « maison » · confiance 0,42 < 0,60 → confirmation');
    expect(e('08:55', 'R1↓').titre).toBe('Sortie du mode transport');
  });

  it('n’écrit « — » que pour un état visible où rien ne se passe', () => {
    expect(chrono.filter((e) => e.code === '—')).toEqual([
      { heure: '08:38', code: '—', nature: 'aucune', titre: 'Aucune règle', detail: 'vitesse 5 ≤ 15 km/h · bruit 65 < 70 dB' },
    ]);
  });
});

describe('journal : gestes de l’étudiant', () => {
  let service: AdaptationService;
  let lecteur: LecteurScenario;
  const journalCourant = () => construireJournal(service.deroulement(), regles);
  const dernieres = (n: number) => journalCourant().slice(0, n);

  beforeEach(() => {
    service = TestBed.inject(AdaptationService);
    service.configurer(donneesRegles(), donneesCatalogue());
    lecteur = TestBed.inject(LecteurScenario);
    service.ecouter(lecteur);
    lecteur.charger(s1);
  });

  it('« Activer » sur la proposition R2', () => {
    lecteur.allerA(3);
    service.repondre('economie', true);
    expect(dernieres(2).map((e) => `${e.code} ${e.titre}`)).toEqual(['ETU Mode économie activé', 'R2 Mode économie proposé']);
  });

  it('« Campus » à 08:53 : la réponse, le retour de la confiance puis la sortie de R1 et de R1b (58 dB)', () => {
    lecteur.allerA(6);
    service.corriger({ lieu: 'campus' });
    expect(dernieres(5).map((e) => `${e.code} ${e.titre}`)).toEqual([
      'R1b↓ Fin de « Lieu bruyant »',
      'R1↓ Sortie du mode transport',
      'CONF Contexte fiable',
      "ETU Réponse de l'étudiant",
      'CONF Contexte incertain',
    ]);
    expect(dernieres(4)[3].detail).toBe('lieu = campus → confiance 1, fixé 10 min (jusqu’à 09:03), appliqué tout de suite');
  });

  it('« Campus, calme » dans le bus : sortie de R1 sans hystérésis, puis capteurs ignorés tant que le contexte est fixé', () => {
    lecteur.allerA(2);
    service.corriger({ lieu: 'campus', ambiance: 'calme' });
    expect(dernieres(4).map((e) => `${e.code} ${e.titre} · ${e.detail}`)).toEqual([
      "R1↓ Sortie du mode transport · contexte corrigé par l'étudiant (lieu = en transport : non) : sortie immédiate, sans hystérésis",
      'R1b↓ Fin de « Lieu bruyant » · bruit 45 < 70 dB',
      "ETU Capteur ignoré · valeur capteur ignorée : contexte fixé par l'utilisateur (GPS : en transport ; lieu gardé : campus · micro : 82 dB ; bruit gardé : 45 dB)",
      "ETU Réponse de l'étudiant · lieu = campus · ambiance = calme → confiance 1, fixé 10 min (jusqu’à 08:52), appliqué tout de suite",
    ]);
    // 08:45 : le GPS dit toujours « bus » (déjà noté) ; le micro mesure 80 dB, ignoré aussi. R2 se déclenche quand même.
    lecteur.suivant();
    expect(journalCourant().filter((e) => e.heure === '08:45').map((e) => `${e.code} ${e.detail}`)).toEqual([
      expect.stringMatching(/^R2 /),
      "ETU valeur capteur ignorée : contexte fixé par l'utilisateur (micro : 80 dB ; bruit gardé : 45 dB)",
    ]);
    service.deverrouiller();
    // Déverrouiller : les capteurs reprennent la main, R1 (25 km/h depuis plus de 30 s) et R1b (80 dB) reviennent.
    expect(dernieres(3).map((e) => `${e.code} ${e.titre}`)).toEqual(['R1b Lieu bruyant', 'R1 En déplacement', 'ETU Contexte déverrouillé']);
  });

  it('« Combien de temps avez-vous ? » 10 min puis Annuler : seule la nouvelle règle R4 apparaît, pas un second R1', () => {
    lecteur.allerA(2);
    service.declarerTemps(10);
    service.annuler('R1');
    expect(dernieres(4).map((e) => `${e.code} ${e.titre}`)).toEqual([
      'ETU Annuler : En déplacement',
      'R4 Séance courte',
      'ETU Temps disponible : 10 min',
      'R1 En déplacement',
    ]);
  });
});
