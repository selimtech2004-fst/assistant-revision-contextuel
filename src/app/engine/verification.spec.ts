import s1Json from '../../../public/data/scenarios/scenario_s1_trajet.json';
import s2Json from '../../../public/data/scenarios/scenario_s2_bibliotheque.json';
import s3Json from '../../../public/data/scenarios/scenario_s3_soir.json';
import s4Json from '../../../public/data/scenarios/scenario_s4_erreurs.json';

import { donneesCatalogue, donneesRegles } from '../../testing/fabriques';
import { Scenario } from '../modele';
import { PasAssistant, rejouerScenario, verifierEtape, verifierScenario } from './verification';

const s1 = s1Json as unknown as Scenario;
const s4 = s4Json as unknown as Scenario;
const regles = donneesRegles();
const catalogue = donneesCatalogue();

const a = (heure: string, pas: PasAssistant[]) => {
  const trouve = pas.find((p) => p.echantillon.heure === heure);
  if (!trouve) throw new Error(`Aucun état à ${heure}`);
  return trouve.etape;
};

describe('rejeu complet de S1 « Trajet du matin »', () => {
  it('8 / 8 états conformes, mesures cachées comprises', () => {
    const bilan = verifierScenario(s1, regles, catalogue);
    expect(bilan.resultats.filter((r) => !r.conforme)).toEqual([]);
    expect(bilan.resume).toBe('8 / 8 états conformes');
    expect(bilan.cacheesNonConformes).toBe(0);
  });

  const pas = rejouerScenario(s1, regles, catalogue);

  it('suit la frise du brief : mode et règle de chaque état visible', () => {
    const visibles = pas.filter((p) => !p.echantillon.cachee);
    expect(visibles.map((p) => [p.echantillon.heure.slice(0, 5), p.etape.decision.declenchees.join(), p.etape.configuration.mode])).toEqual([
      ['08:30', 'R5', 'standard'],
      ['08:38', '', 'standard'],
      ['08:42', 'R1', 'transport'],
      ['08:45', 'R2', 'transport'],
      ['08:48', 'R3', 'transport'],
      ['08:50', '', 'transport'],
      ['08:53', '', 'standard'],
      ['08:58', 'R6', 'standard'],
    ]);
  });

  it('08:38 : variation non significative, l’écran ne change pas (annales partie 1 en 20 min sur 22 libres)', () => {
    const ecran = (heure: string) => {
      const c = a(heure, pas).configuration;
      return [c.mode, c.badgeExamen, c.activiteRecommandee, c.alternative, c.proposition, c.affichageSur, c.son];
    };
    expect(ecran('08:38:00')).toEqual(ecran('08:30:00'));
    const annales = a('08:38:00', pas).decision.classement.find((s) => s.activiteId === 'annales-2025')!;
    expect(annales).toMatchObject({ version: 'courte', dureeMin: 20, exclue: false });
  });

  it('08:42 : le classement de l’écran Pourquoi (flashcards 80, QCM rapide 30, annales et audio exclus)', () => {
    const { configuration: c, decision: d } = a('08:42:00', pas);
    expect(c.pourquoi.regle).toBe('R1');
    expect(c.pourquoi.si).toEqual(['vitesse > 15 km/h']);
    expect(c.pourquoi.pendant).toBe('30 s');
    expect(c.pourquoi.depuis).toBe('08:42:00');
    expect(c.pourquoi.initiative).toBe('systeme');
    expect(c.pourquoi.valeurs.map((v) => `${v.libelle} ${v.texte} ${v.source} ${v.confiance}`)).toEqual([
      'Vitesse 25 km/h gps 0.92',
      'Temps libre 18 min agenda 1',
    ]);
    const ligne = (id: string) => d.classement.find((s) => s.activiteId === id)!;
    expect(ligne('flashcards-ch11').details.map((x) => `${x.origine} +${x.points}`)).toEqual(['R1 +40', 'R1b +20', 'mobile +20']);
    expect(ligne('qcm-points-faibles')).toMatchObject({ titre: 'QCM rapide', version: 'courte', dureeMin: 5, score: 30 });
    expect(ligne('annales-2025').raisonsExclusion).toEqual(['20 min > 18 min', 'R1 : en déplacement']);
    expect(ligne('audio-ch8').raisonsExclusion).toEqual(['bruit trop fort (82 dB)']);
    expect(c.son).toBe(false);
    expect(c.annulables).toEqual(['R1', 'R1b', 'R5']);
  });

  it('08:45 : R2 arrête la frise avec un message, sans imposer l’économie', () => {
    const etape = a('08:45:00', pas);
    expect(etape.pause).toBe('Pause sur R2 : en attente de la réponse de l’étudiant (Activer ou Plus tard).');
    expect(etape.configuration.proposition).toMatchObject({ type: 'economie', regle: 'R2', bloquante: true });
    expect(etape.configuration.economie).toBe(false);
  });

  it('sans réponse (saut dans la frise), la proposition vaut « Plus tard » à l’état suivant et la frise reprend', () => {
    const etape = a('08:48:00', pas);
    expect(etape.reprendre).toBe(true);
    expect(etape.configuration.proposition).toBeNull();
    expect(pas.every((p) => !p.etape.configuration.economie)).toBe(true);
  });

  it('avec « Activer », les états suivants sont en mode économie jusqu’au bout (R2 reste active)', () => {
    const bilan = verifierScenario(s1, regles, catalogue, { reponses: { economie: true } });
    expect(bilan.resume).toBe('8 / 8 états conformes');
    const avec = rejouerScenario(s1, regles, catalogue, { reponses: { economie: true } });
    expect(avec.map((p) => p.etape.configuration.economie)).toEqual([
      false, false, false, false, false, true, true, true, true, true, true,
    ]);
    expect(a('08:48:00', avec).configuration.son).toBe(false);
  });

  it('08:53 : affichage sûr, « Où êtes-vous ? », explication du désaccord GPS / Wi-Fi', () => {
    const { configuration: c, decision: d } = a('08:53:00', pas);
    expect(d.bloquee).toBe(true);
    expect(c.badgeExamen).toBeNull();
    expect(c.annulables).toEqual([]);
    expect(c.proposition).toMatchObject({ type: 'confirmation-lieu', titre: 'Où êtes-vous ?', questions: ['lieu'] });
    expect(c.pourquoi.titre).toBe('Contexte incertain');
    expect(c.pourquoi.phrase).toContain("Le GPS et le Wi-Fi ne sont pas d'accord");
    expect(c.pourquoi.valeurs.map((v) => `${v.variable} ${v.confiance}`)).toEqual(['lieu 0.42']);
    expect(d.traces.find((t) => t.regle === 'R1')).toMatchObject({ verdict: 'active', motif: 'contexte incertain : état gelé' });
  });

  it('08:58 : fin de session, rien ne tient dans 2 min, Pourquoi explique R6', () => {
    const { configuration: c } = a('08:58:00', pas);
    expect(c.activiteRecommandee).toBeNull();
    expect(c.proposition).toMatchObject({ type: 'reprise', titre: 'Votre cours commence dans 2 min' });
    expect(c.pourquoi.regle).toBe('R6');
  });

  it('« Tester sur S1 » repère une règle cassée : R1 décochée, plus que 4 / 8 états conformes', () => {
    const casse = donneesRegles();
    casse.regles.find((r) => r.id === 'R1')!.active = false;
    const bilan = verifierScenario(s1, casse, catalogue);
    expect(bilan.resume).toBe('4 / 8 états conformes');
    expect(bilan.resultats.find((r) => r.heure === '08:42:00')!.ecarts).toContainEqual({
      champ: 'declenchees',
      attendu: ['R1'],
      obtenu: [],
    });
  });
});

describe('rejeu complet de S4 « Capteurs défaillants »', () => {
  const pas = rejouerScenario(s4, regles, catalogue);
  const audio = (i: number) => pas[i].etape.decision.classement.find((s) => s.activiteId === 'audio-ch8')!;

  it('5 / 5 états conformes', () => {
    const bilan = verifierScenario(s4, regles, catalogue);
    expect(bilan.resultats.filter((r) => !r.conforme)).toEqual([]);
    expect(bilan.resume).toBe('5 / 5 états conformes');
  });

  it('état 3 (micro refusé) : l’audio est retiré par sécurité et l’écran demande « Lieu bruyant ? »', () => {
    const { configuration: c } = pas[2].etape;
    expect(audio(2)).toMatchObject({ exclue: true, raisonsExclusion: ["bruit inconnu : pas d'audio par sécurité"] });
    expect(c.son).toBe(false);
    expect(c.affichageSur).toBe(false);
    expect(c.proposition).toMatchObject({ type: 'confirmation-ambiance', titre: 'Lieu bruyant ?', questions: ['ambiance'] });
  });

  it('l’audio n’est exclu que pour une bonne raison, et revient après la correction « Calme »', () => {
    expect(pas.map((_, i) => audio(i).raisonsExclusion.join())).toEqual([
      'bruit trop fort (75 dB)',
      'bruit trop fort (75 dB)',
      "bruit inconnu : pas d'audio par sécurité",
      "bruit inconnu : pas d'audio par sécurité",
      '',
    ]);
    expect(pas[4].etape.configuration.son).toBe(true);
  });

  it('état 4 : affichage sûr, les deux questions dans « Où êtes-vous ? »', () => {
    expect(pas[3].etape.configuration.proposition).toMatchObject({
      type: 'confirmation-lieu',
      questions: ['lieu', 'ambiance'],
    });
    expect(pas[3].etape.configuration.pourquoi.phrase).toContain('GPS indique « en transport » alors que la vitesse est nulle');
  });
});

describe('rejeu complet de S2 et S3', () => {
  it.each([s2Json, s3Json] as unknown as Scenario[])('$id : tous les états conformes', (scenario) => {
    const bilan = verifierScenario(scenario, regles, catalogue);
    expect(bilan.resultats.filter((r) => !r.conforme)).toEqual([]);
    expect(bilan.conformes).toBe(bilan.total);
  });
});

describe('comparaison d’un état à ses attentes', () => {
  const etape = rejouerScenario(s1, regles, catalogue)[0].etape;

  it('vérifie toujours les règles, la fin des règles, l’affichage sûr et la proposition', () => {
    expect(verifierEtape({ declenchees: ['R5'] }, etape)).toEqual([]);
    expect(verifierEtape({ declenchees: ['R5'], affichageSur: true, proposition: 'economie' }, etape)).toEqual([
      { champ: 'affichageSur', attendu: true, obtenu: false },
      { champ: 'proposition', attendu: 'economie', obtenu: null },
    ]);
  });

  it('signale une raison d’exclusion ou un score différents', () => {
    expect(
      verifierEtape({ declenchees: ['R5'], raisons: { 'audio-ch8': 'bruit' }, scores: { 'annales-2025': 99 } }, etape),
    ).toEqual([
      { champ: 'raison audio-ch8', attendu: 'bruit', obtenu: '' },
      { champ: 'score annales-2025', attendu: 99, obtenu: 30 },
    ]);
  });

  it('vérifie aussi les attentes de contexte', () => {
    expect(verifierEtape({ declenchees: ['R5'], contexte: { fiable: false, valeurs: { lieu: 'bus' } } }, etape)).toEqual([
      { champ: 'contexte.fiable', attendu: false, obtenu: true },
      { champ: 'contexte.valeurs.lieu', attendu: 'bus', obtenu: 'maison' },
    ]);
  });
});
