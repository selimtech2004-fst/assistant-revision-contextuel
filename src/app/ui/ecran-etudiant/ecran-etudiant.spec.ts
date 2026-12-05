import { ComponentFixture, TestBed } from '@angular/core/testing';

import s1Json from '../../../../public/data/scenarios/scenario_s1_trajet.json';
import s4Json from '../../../../public/data/scenarios/scenario_s4_erreurs.json';

import { donneesCatalogue, donneesRegles } from '../../../testing/fabriques';
import { Scenario } from '../../modele';
import { LecteurScenario } from '../../context/sources/lecteur-scenario';
import { AdaptationService } from '../../engine/adaptation/adaptation.service';
import { EcranEtudiant } from './ecran-etudiant';

describe('écran de l’étudiant (provisoire)', () => {
  let fixture: ComponentFixture<EcranEtudiant>;
  let service: AdaptationService;
  let lecteur: LecteurScenario;
  let ecran: HTMLElement;

  const racine = () => ecran.querySelector<HTMLElement>('.ecran')!;
  const texte = (s: string) => ecran.querySelector(s)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const bouton = (libelle: string) =>
    [...ecran.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === libelle);
  const cliquer = async (libelle: string) => {
    bouton(libelle)!.click();
    await fixture.whenStable();
  };
  const ouvrir = async (scenario: unknown, etat: number) => {
    lecteur.charger(scenario as Scenario);
    lecteur.allerA(etat);
    await fixture.whenStable();
  };

  beforeEach(async () => {
    service = TestBed.inject(AdaptationService);
    service.configurer(donneesRegles(), donneesCatalogue());
    lecteur = TestBed.inject(LecteurScenario);
    service.ecouter(lecteur);
    fixture = TestBed.createComponent(EcranEtudiant);
    ecran = fixture.nativeElement;
    await fixture.whenStable();
  });

  it('attend un relevé avant d’afficher quoi que ce soit', () => {
    expect(texte('.vide')).toBe('Chargement du scénario…');
  });

  it('08:30 : standard sur cahier Seyès, badge J-3, annales en tête', async () => {
    await ouvrir(s1Json, 0);
    expect(racine().dataset['mode']).toBe('standard');
    expect(racine().classList).toContain('seyes');
    expect(texte('.badge')).toBe('J-3');
    expect(texte('.recommandee h1')).toBe('Annales 2025 — partie 1');
  });

  it('08:42 : mode transport, une grande action, Annuler revient au standard', async () => {
    await ouvrir(s1Json, 2);
    expect(racine().dataset['mode']).toBe('transport');
    expect(racine().hasAttribute('data-transport')).toBe(true);
    expect(texte('.recommandee h1')).toBe('Flashcards · adaptation dynamique');
    await cliquer('Annuler le mode transport');
    expect(racine().dataset['mode']).toBe('standard');
    expect(bouton('Annuler le mode transport')).toBeUndefined();
  });

  it('« J’ai peu de temps » déclenche R4 (séance courte) ; « Pourquoi ? » ouvre l’explication', async () => {
    await ouvrir(s1Json, 2);
    await cliquer("J'ai peu de temps");
    expect(service.configuration()?.seanceCourte).toBe(true);
    expect(bouton("J'ai peu de temps")).toBeUndefined();
    await cliquer('Pourquoi ?');
    expect(bouton('Pourquoi ?')!.getAttribute('aria-expanded')).toBe('true');
    expect(texte('.pourquoi h2')).toBe('R1 · Mode transport');
    expect(texte('.pourquoi')).toContain('Si vitesse > 15 km/h et bruit ≥ 70 dB pendant 30 s');
  });

  it('08:48 : hors ligne signalé', async () => {
    await ouvrir(s1Json, 4);
    expect(racine().hasAttribute('data-hors-ligne')).toBe(true);
    expect(texte('.etat')).toContain('Hors ligne');
  });

  it('S4, micro refusé : bandeau « Lieu bruyant ? », « Calme » rend l’audio', async () => {
    await ouvrir(s4Json, 2);
    expect(texte('.bandeau h2')).toBe('Lieu bruyant ?');
    expect(texte('.liste')).toContain("bruit inconnu : pas d'audio par sécurité");
    await cliquer('Calme');
    expect(ecran.querySelector('.bandeau')).toBeNull();
    expect(service.configuration()?.son).toBe(true);
  });

  it('08:58 : fin de session en plein écran, la réponse ferme la proposition', async () => {
    await ouvrir(s1Json, 7);
    expect(texte('.question h1')).toBe('Votre cours commence dans 2 min');
    await cliquer('Me le rappeler plus tard');
    expect(ecran.querySelector('.question')).toBeNull();
  });
});
