import { TestBed } from '@angular/core/testing';

import s1Json from '../../../public/data/scenarios/scenario_s1_trajet.json';

import { donneesCatalogue, donneesRegles } from '../../testing/fabriques';
import { LecteurScenario } from '../context/sources/lecteur-scenario';
import { AdaptationService } from '../engine/adaptation/adaptation.service';
import { Scenario } from '../modele';
import { adaptationsDuTrajet } from './trajet';

describe('frise « Votre trajet en N adaptations » (fin de session)', () => {
  let service: AdaptationService;
  let lecteur: LecteurScenario;

  /** Avance de l'état courant jusqu'au dernier (08:58), en gardant les réponses données. */
  const jusquAuCours = () => {
    while (lecteur.suivant());
  };
  const trajet = () => adaptationsDuTrajet(service.deroulement()).map((a) => `${a.heure} ${a.texte}`);

  beforeEach(() => {
    service = TestBed.inject(AdaptationService);
    service.configurer(donneesRegles(), donneesCatalogue());
    lecteur = TestBed.inject(LecteurScenario);
    service.ecouter(lecteur);
    lecteur.charger(s1Json as unknown as Scenario);
    lecteur.allerA(3);
  });

  it('S1 avec « Activer » : les 4 adaptations de la maquette, retour au standard à la mesure cachée de 08:55', () => {
    service.repondre('economie', true);
    jusquAuCours();
    expect(trajet()).toEqual(['08:42 TRANSPORT', '08:45 ÉCONOMIE', '08:48 HORS LIGNE', '08:55 STANDARD']);
    expect(adaptationsDuTrajet(service.deroulement()).map((a) => a.ton)).toEqual([
      'transport',
      'economie',
      'hors-ligne',
      'standard',
    ]);
  });

  it('« Plus tard » : pas d’économie dans la frise', () => {
    service.repondre('economie', false);
    jusquAuCours();
    expect(trajet()).toEqual(['08:42 TRANSPORT', '08:48 HORS LIGNE', '08:55 STANDARD']);
  });

  it('« Campus » confirmé à 08:53 : le retour au standard compte à 08:53', () => {
    service.repondre('economie', true);
    while (lecteur.etat() < 6) lecteur.suivant();
    service.corriger({ lieu: 'campus' });
    jusquAuCours();
    expect(trajet().at(-1)).toBe('08:53 STANDARD');
  });

  it('« J’ai peu de temps » et Annuler apparaissent aussi', () => {
    lecteur.allerA(2);
    service.signaler('appui-peu-de-temps');
    service.annuler('R1');
    expect(trajet()).toEqual(['08:42 TRANSPORT', '08:42 SÉANCE COURTE', '08:42 STANDARD']);
  });

  it('rien avant le premier état fiable, rien si l’écran n’a pas changé', () => {
    lecteur.allerA(0);
    expect(trajet()).toEqual([]);
  });
});
