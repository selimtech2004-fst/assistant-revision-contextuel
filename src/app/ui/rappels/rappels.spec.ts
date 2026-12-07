import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { FaussesAlertes, fournirAlertes } from '../../../testing/alertes';
import { fournirDepot } from '../../../testing/depot';
import { FauxNavigateur } from '../../../testing/faux-navigateur';
import { NAVIGATEUR } from '../../context/sources/navigateur';
import { STOCKAGE, stockageMemoire } from '../../context/sources/stockage';
import { Depot } from '../../donnees/depot';
import { MoteurMemoire } from '../../donnees/moteur';
import { AdaptationService } from '../../engine/adaptation/adaptation.service';
import { EtapeAssistant } from '../../modele';
import {
  PARAMETRE_RAPPELS,
  Rappel,
  Reprise,
  heureDuRappel,
  optionsDeRappel,
  positionFlashcards,
  texteQuand,
  validerRappels,
} from './rappels';
import { Rappels } from './rappels.service';

const a = (heure: string, jour = 7) => new Date(2026, 11, jour, ...(heure.split(':').map(Number) as [number, number]));
const quand = (h: ReturnType<typeof heureDuRappel>, maintenant: Date) => (h ? `${texteQuand(h.date, maintenant)}${h.reporte ? ' (repos)' : ''}` : null);

describe('rappels : quand sonner', () => {
  it('après le cours : début + 1 h 30 ; un cours déjà fini : celui de demain', () => {
    expect(quand(heureDuRappel('apres-cours', a('08:58'), '09:00'), a('08:58'))).toBe('aujourd’hui à 10:30');
    expect(quand(heureDuRappel('apres-cours', a('10:45'), '09:00'), a('10:45'))).toBe('demain à 10:30');
    expect(heureDuRappel('apres-cours', a('08:58'), null)).toBeNull();
  });

  it('avant le prochain cours : 15 min avant ; trop proche : demain', () => {
    expect(quand(heureDuRappel('avant-cours', a('08:30'), '09:00'), a('08:30'))).toBe('aujourd’hui à 08:45');
    expect(quand(heureDuRappel('avant-cours', a('08:50'), '09:00'), a('08:50'))).toBe('demain à 08:45');
  });

  it('23:00 : une heure de nuit passe à demain 08:00 (plage de repos), « Demain 08:00 » proposé en premier', () => {
    const onze = a('23:00');
    expect(quand(heureDuRappel('heure', onze, '09:00', '23:30'), onze)).toBe('demain à 08:00 (repos)');
    expect(quand(heureDuRappel('heure', onze, '09:00', '01:00'), onze)).toBe('demain à 08:00 (repos)');
    expect(quand(heureDuRappel('apres-cours', a('20:00'), '21:00'), a('20:00'))).toBe('demain à 08:00 (repos)');
    const options = optionsDeRappel(onze, '09:00');
    expect(options.map((o) => `${o.libelle} · ${o.detail}`)).toEqual([
      'Demain 08:00 · demain à 08:00',
      'Après le cours · demain à 10:30',
      'Avant mon prochain cours · demain à 08:45',
      'À une heure choisie · l’heure de votre choix',
    ]);
    // Après minuit, « demain 08:00 » est ce matin.
    expect(quand(heureDuRappel('demain-matin', a('01:20', 8), null), a('01:20', 8))).toBe('aujourd’hui à 08:00');
  });

  it('sans cours connu : seules l’heure choisie (et la nuit, demain 08:00) restent possibles', () => {
    const options = optionsDeRappel(a('14:00'), null);
    expect(options.filter((o) => o.disponible).map((o) => o.choix)).toEqual(['heure']);
    expect(options[0].detail).toBe('aucun cours prévu');
  });

  it('position de reprise et relecture de la base', () => {
    expect(positionFlashcards(10, 10, 5)).toBe('séance terminée · 5 à revoir');
    expect(positionFlashcards(3, 10, 2)).toBe('reprise à la carte 4 · 2 à revoir');
    expect(positionFlashcards(0, 10, 0)).toBe('reprise à la carte 1');
    expect(validerRappels([{ id: 'x' }, null, 'rappel'])).toEqual([]);
    expect(validerRappels(42)).toEqual([]);
  });
});

describe('Rappels : programmés, gardés dans la base, signalés à l’heure dite', () => {
  let navigateur: FauxNavigateur;
  let alertes: FaussesAlertes;
  let rappels: Rappels;
  const lieu = signal<string>('maison');
  const reprise: Reprise = {
    vue: 'flashcards',
    activite: null,
    titre: 'Flashcards',
    position: 'reprise à la carte 4 · 2 à revoir',
    seance: { cartes: ['a', 'b', 'c', 'd'], index: 3, reponses: [true, false, false] },
  };

  const creer = (moteur = new MoteurMemoire()) => {
    TestBed.resetTestingModule();
    navigateur = new FauxNavigateur();
    alertes = new FaussesAlertes();
    // L'étape courante : seuls le lieu et le prochain cours servent aux rappels.
    const etape = () => ({ contexte: { valeurs: { lieu: lieu(), prochainCours: '09:00' } } }) as unknown as EtapeAssistant;
    TestBed.configureTestingModule({
      providers: [
        fournirDepot(moteur),
        fournirAlertes(alertes),
        { provide: STOCKAGE, useValue: stockageMemoire() },
        { provide: NAVIGATEUR, useValue: navigateur },
        { provide: AdaptationService, useValue: { etape } },
      ],
    });
    rappels = TestBed.inject(Rappels);
    return rappels;
  };
  const regler = (heure: string, jour = 7) => (navigateur.date = a(heure, jour));

  beforeEach(() => lieu.set('maison'));

  it('« après le cours » à 08:58 (cours 09:00) : 10:30, gardé dans la base, il sonne à 10:30 avec un son', async () => {
    const moteur = new MoteurMemoire();
    creer(moteur);
    regler('08:58');
    const rappel = (await rappels.programmer('apres-cours', reprise))!;
    expect(rappel).toMatchObject({ le: '2026-12-07T10:30:00', choix: 'apres-cours', reporte: false, etat: 'prevu' });
    expect((await TestBed.inject(Depot).parametres.lire(PARAMETRE_RAPPELS))?.valeur).toEqual([rappel]);

    // Relancement de l'application : relu de la base.
    creer(moteur);
    await rappels.charger();
    expect(rappels.prevus().map((r) => r.id)).toEqual([rappel.id]);
    regler('10:29');
    await rappels.verifier();
    expect(alertes.notifications).toEqual([]);
    regler('10:30');
    await rappels.verifier();
    expect(alertes.notifications).toEqual([
      { id: rappel.id, titre: 'On reprend ? Flashcards', corps: 'reprise à la carte 4 · 2 à revoir. Touchez pour reprendre là où vous étiez.', silencieuse: false },
    ]);
    expect(alertes.sons).toBe(1);
    expect(rappels.prevus()).toEqual([]);
    expect(rappels.dernierSignal()).toEqual({ id: rappel.id, notification: true, son: true, silencieuse: false });
    // Une seule fois.
    await rappels.verifier();
    expect(alertes.notifications.length).toBe(1);

    // Application fermée sans reprendre : au lancement suivant, le bandeau le redit.
    creer(moteur);
    await rappels.charger();
    expect(rappels.bandeau()?.id).toBe(rappel.id);

    // Clic sur la notification : l'écran de reprise.
    alertes.cliquer(rappel.id);
    await vi.waitFor(() => expect(rappels.aReprendre()?.id).toBe(rappel.id));
    await rappels.terminer(rappel.id);
    expect(rappels.aReprendre()).toBeNull();
    expect(rappels.liste()).toEqual([]);
  });

  it('demandé à 23:00 pour 23:30 : demain 08:00 (plage de repos)', async () => {
    creer();
    regler('23:00');
    const rappel = (await rappels.programmer('heure', reprise, '23:30'))!;
    expect(rappel).toMatchObject({ le: '2026-12-08T08:00:00', reporte: true });
    regler('23:59');
    await rappels.verifier();
    regler('07:59', 8);
    await rappels.verifier();
    expect(alertes.notifications).toEqual([]);
    regler('08:00', 8);
    await rappels.verifier();
    expect(alertes.notifications.map((n) => n.id)).toEqual([rappel.id]);
  });

  it('en bibliothèque (et en salle de cours) : notification silencieuse, pas de son', async () => {
    creer();
    regler('14:00');
    await rappels.programmer('heure', reprise, '14:30');
    lieu.set('bibliotheque');
    regler('14:30');
    await rappels.verifier();
    expect(alertes.notifications[0].silencieuse).toBe(true);
    expect(alertes.sons).toBe(0);
    expect(rappels.dernierSignal()).toMatchObject({ notification: true, son: false, silencieuse: true });
  });

  it('notification refusée : bandeau dans l’application et son ; « Reprendre » ouvre la reprise', async () => {
    creer();
    alertes.etat = 'refusee';
    regler('14:00');
    const rappel = (await rappels.programmer('heure', reprise, '14:05'))!;
    regler('14:05');
    await rappels.verifier();
    expect(rappels.bandeau()?.id).toBe(rappel.id);
    expect(alertes.sons).toBe(1);
    await rappels.ouvrir(rappel.id);
    expect(rappels.bandeau()).toBeNull();
    expect(rappels.aReprendre()?.reprise.position).toBe('reprise à la carte 4 · 2 à revoir');
  });

  it('premier rappel : la permission est demandée au navigateur ; annuler retire le rappel de la base', async () => {
    creer();
    alertes.etat = 'a-demander';
    await rappels.verifier();
    expect(rappels.permission()).toBe('a-demander');
    alertes.reponse = 'refusee';
    expect(await rappels.demanderPermission()).toBe('refusee');
    expect(alertes.demandes).toBe(1);
    regler('14:00');
    const rappel = (await rappels.programmer('avant-cours', reprise))!;
    expect(rappel.le).toBe('2026-12-08T08:45:00');
    await rappels.annuler(rappel.id);
    expect(rappels.prevus()).toEqual([]);
    expect((await TestBed.inject(Depot).parametres.lire(PARAMETRE_RAPPELS))?.valeur).toEqual([]);
  });

  it('ouverture par la notification (« app?rappel=… ») : écran de reprise', async () => {
    creer();
    regler('14:00');
    const rappel = (await rappels.programmer('heure', reprise, '15:00')) as Rappel;
    await rappels.depuisAdresse(`?rappel=${rappel.id}`);
    expect(rappels.aReprendre()?.id).toBe(rappel.id);
  });
});
