import { TestBed } from '@angular/core/testing';

import { fournirDepot } from '../../../testing/depot';
import { FauxNavigateur } from '../../../testing/faux-navigateur';
import { NAVIGATEUR } from '../../context/sources/navigateur';
import { STOCKAGE, stockageMemoire } from '../../context/sources/stockage';
import { Depot } from '../../donnees/depot';
import { MoteurMemoire } from '../../donnees/moteur';
import { PARAMETRE_PREVU, Prevu, PrevuMatin, estNuit, prevuVisible, soireeDe } from './prevu-matin';

const le = (date: string, heure: string): Prevu => ({ activite: 'qcm-ch11', titre: 'QCM rapide', dureeMin: 5, le: `${date}T${heure}:00` });
const a = (date: string, heure: string) => new Date(`${date}T${heure}:00`);

describe('« Prévu hier soir » : quand la carte s’affiche', () => {
  it('la nuit va de 22:00 à 06:00 ; 01:00 appartient à la soirée de la veille', () => {
    expect([estNuit('21:59'), estNuit('22:00'), estNuit('05:59'), estNuit('06:00')]).toEqual([false, true, true, false]);
    expect(soireeDe('2026-12-08', '01:00')).toBe('2026-12-07');
    expect(soireeDe('2026-12-07', '22:30')).toBe('2026-12-07');
  });

  it('prévue à 22:30 : de jour, le jour même (démonstration) et le lendemain ; jamais la nuit ni le surlendemain', () => {
    const p = le('2026-12-07', '22:30');
    expect(prevuVisible(p, a('2026-12-07', '23:00'))).toBe(false);
    expect(prevuVisible(p, a('2026-12-08', '05:59'))).toBe(false);
    expect(prevuVisible(p, a('2026-12-08', '06:00'))).toBe(true);
    expect(prevuVisible(p, a('2026-12-07', '08:30'))).toBe(true);
    expect(prevuVisible(p, a('2026-12-09', '08:00'))).toBe(false);
  });

  it('prévue à 01:00 (« ce matin ») : seulement ce matin-là', () => {
    const p = le('2026-12-08', '01:00');
    expect(prevuVisible(p, a('2026-12-08', '07:00'))).toBe(true);
    expect(prevuVisible(p, a('2026-12-09', '07:00'))).toBe(false);
  });
});

describe('PrevuMatin : gardée dans la base locale', () => {
  let navigateur: FauxNavigateur;
  const creer = (moteur = new MoteurMemoire()) => {
    TestBed.resetTestingModule();
    navigateur = new FauxNavigateur();
    TestBed.configureTestingModule({
      providers: [fournirDepot(moteur), { provide: STOCKAGE, useValue: stockageMemoire() }, { provide: NAVIGATEUR, useValue: navigateur }],
    });
    return { service: TestBed.inject(PrevuMatin), depot: TestBed.inject(Depot) };
  };

  it('enregistrée le soir, relue au lancement suivant, retirée après Commencer ou Ignorer', async () => {
    const moteur = new MoteurMemoire();
    const { service, depot } = creer(moteur);
    await service.prevoir('qcm-ch11', 'QCM rapide', 5);
    const enBase = (await depot.parametres.lire(PARAMETRE_PREVU))?.valeur as Prevu;
    expect(enBase).toMatchObject({ activite: 'qcm-ch11', titre: 'QCM rapide', dureeMin: 5 });

    const relu = creer(moteur).service;
    await relu.charger();
    expect(relu.prevu()).toEqual(enBase);
    await relu.retirer();
    expect(relu.prevu()).toBeNull();
    expect(await TestBed.inject(Depot).parametres.lire(PARAMETRE_PREVU)).toBeNull();
  });

  it('la même proposition, la même nuit, n’est pas réécrite (l’heure reste celle du soir)', async () => {
    const { service } = creer();
    await service.prevoir('qcm-ch11', 'QCM rapide', 5);
    const premiere = service.prevu()!.le;
    navigateur.avancer(600);
    await service.prevoir('qcm-ch11', 'QCM rapide', 5);
    expect(service.prevu()!.le).toBe(premiere);
  });
});
