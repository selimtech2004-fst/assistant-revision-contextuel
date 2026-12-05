import { TestBed } from '@angular/core/testing';

import s1Json from '../../../../public/data/scenarios/scenario_s1_trajet.json';

import { donneesCatalogue, donneesRegles, releve } from '../../../testing/fabriques';
import { Scenario } from '../../modele';
import { LecteurScenario } from '../../context/sources/lecteur-scenario';
import { SourceManuelle } from '../../context/sources/source-manuelle';
import { AdaptationService } from './adaptation.service';

const s1 = s1Json as unknown as Scenario;
const PAUSE_R2 = 'Pause sur R2 : en attente de la réponse de l’étudiant (Activer ou Plus tard).';

describe('service d’adaptation (lecteur → contexte → moteur → écran)', () => {
  let service: AdaptationService;
  let lecteur: LecteurScenario;

  beforeEach(() => {
    vi.useFakeTimers();
    service = TestBed.inject(AdaptationService);
    service.configurer(donneesRegles(), donneesCatalogue());
    lecteur = new LecteurScenario();
    service.ecouter(lecteur);
    lecteur.charger(s1);
  });

  afterEach(() => {
    lecteur.pause();
    vi.useRealTimers();
  });

  it('en lecture automatique, la frise s’arrête sur R2 avec un message, puis reprend après « Activer »', () => {
    lecteur.lecture();
    vi.advanceTimersByTime(15_000);
    expect(lecteur.etats()[lecteur.etat()].heure).toBe('08:45:00');
    expect(lecteur.attente()).toBe(PAUSE_R2);
    expect(lecteur.enLecture()).toBe(false);
    expect(service.configuration()?.proposition?.type).toBe('economie');

    vi.advanceTimersByTime(30_000);
    expect(lecteur.etat()).toBe(3);

    service.repondre('economie', true);
    expect(lecteur.attente()).toBeNull();
    expect(lecteur.enLecture()).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(service.etape()?.contexte.heure).toBe('08:48:00');
    expect(service.configuration()).toMatchObject({ mode: 'transport', horsLigne: true, economie: true });
  });

  it('« Plus tard » relance aussi la lecture, sans économie', () => {
    lecteur.lecture();
    vi.advanceTimersByTime(15_000);
    service.repondre('economie', false);
    vi.advanceTimersByTime(20_000);
    expect(lecteur.termine()).toBe(true);
    expect(service.historique().some((e) => e.configuration.economie)).toBe(false);
    expect(service.configuration()?.proposition?.type).toBe('reprise');
  });

  it('un saut au-delà de R2 ne laisse pas la frise en attente', () => {
    lecteur.allerA(4);
    expect(lecteur.attente()).toBeNull();
    expect(service.configuration()).toMatchObject({ horsLigne: true, proposition: null, economie: false });
  });

  it('un saut sur l’état R2 affiche la question ; la réponse efface le message sans lancer la lecture', () => {
    lecteur.allerA(3);
    expect(lecteur.attente()).toBe(PAUSE_R2);
    service.repondre('economie', true);
    expect(lecteur.attente()).toBeNull();
    expect(lecteur.enLecture()).toBe(false);
    expect(service.configuration()?.economie).toBe(true);
  });

  it('applique la réponse « Campus » à 08:53 : fin de l’affichage sûr et sortie de R1', () => {
    lecteur.allerA(6);
    const avant = service.historique().length;
    expect(service.configuration()?.affichageSur).toBe(true);
    service.corriger({ lieu: 'campus' });
    expect(service.configuration()).toMatchObject({ affichageSur: false, mode: 'standard', proposition: null });
    expect(service.decision()?.terminees).toEqual(['R1']);
    expect(service.historique()).toHaveLength(avant);
  });

  it('transmet Annuler et les gestes de l’étudiant', () => {
    lecteur.allerA(2);
    service.annuler('R1');
    expect(service.configuration()?.mode).toBe('standard');
    service.signaler('appui-peu-de-temps');
    expect(service.decision()?.declenchees).toContain('R4');
    expect(service.configuration()?.seanceCourte).toBe(true);
  });

  it('fonctionne avec les curseurs manuels, qui ne savent pas se mettre en pause', () => {
    const manuelle = new SourceManuelle();
    service.ecouter(manuelle);
    manuelle.demarrer(releve('08:45:00'), s1.appareil, s1.preferences);
    manuelle.modifier('batterie', 19);
    expect(service.configuration()?.proposition?.type).toBe('economie');
    vi.advanceTimersByTime(3000);
    expect(service.etape()?.contexte.heure).toBe('08:45:03');
    expect(service.configuration()?.proposition?.type).toBe('economie');
    manuelle.arreter();
  });

  it('refuse un geste avant toute lecture', () => {
    const vierge = TestBed.runInInjectionContext(() => new AdaptationService());
    expect(() => vierge.annuler('R1')).toThrow('Aucune lecture en cours');
  });
});

describe('service d’adaptation : configuration manquante', () => {
  it('refuse de démarrer une lecture sans règles ni contenus', () => {
    const service = TestBed.inject(AdaptationService);
    const lecteur = new LecteurScenario();
    service.ecouter(lecteur);
    expect(() => lecteur.charger(s1)).toThrow('Règles non chargées');
  });
});
