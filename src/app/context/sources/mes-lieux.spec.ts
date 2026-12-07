import { POSITION_CAMPUS, POSITION_MAISON } from '../../../testing/faux-navigateur';
import {
  LieuEnregistre,
  adresseCourte,
  MesLieux,
  PositionGps,
  bornerRayon,
  confiancePosition,
  distanceM,
  parDistance,
  reconnaitreLieu,
  texteDistance,
  validerLieux,
} from './mes-lieux';

const le = '2026-12-07T08:30';
const enregistre = (p: PositionGps): LieuEnregistre => ({ ...p, le });
/** Position à `metres` au nord de `p` (1° de latitude ≈ 111,2 km). */
const auNord = (p: PositionGps, metres: number, precisionM = p.precisionM): PositionGps => ({
  ...p,
  latitude: p.latitude + metres / 111_195,
  precisionM,
});

describe('Mes lieux : distance, confiance et reconnaissance (fonctions pures)', () => {
  it('distance à vol d’oiseau : 0,001° de latitude ≈ 111 m ; maison → campus ≈ 4,2 km', () => {
    expect(Math.round(distanceM(POSITION_MAISON, { ...POSITION_MAISON, latitude: 36.801 }))).toBe(111);
    expect(texteDistance(distanceM(POSITION_MAISON, POSITION_CAMPUS))).toBe('4,2 km');
    expect(texteDistance(42.4)).toBe('42 m');
  });

  it('confiance = 1 − précision / 300 m, au plus 0,95 ; 0 au-delà de ± 300 m', () => {
    expect([15, 30, 90, 120, 150, 300, 1000].map(confiancePosition)).toEqual([0.95, 0.9, 0.7, 0.6, 0.5, 0, 0]);
  });

  it('dans le rayon de 150 m : lieu reconnu ; au-delà, ou position trop imprécise : rien (lieu manuel)', () => {
    const lieux: MesLieux = { maison: enregistre(POSITION_MAISON), campus: enregistre(POSITION_CAMPUS) };
    expect(reconnaitreLieu(POSITION_MAISON, lieux)).toEqual({ lieu: 'maison', distanceM: 0, precisionM: 15, confiance: 0.95, ambigu: null });
    expect(reconnaitreLieu(auNord(POSITION_MAISON, 140, 90), lieux)).toMatchObject({ lieu: 'maison', distanceM: 140, confiance: 0.7 });
    expect(reconnaitreLieu(auNord(POSITION_MAISON, 160), lieux)).toBeNull();
    expect(reconnaitreLieu({ ...POSITION_CAMPUS, precisionM: 450 }, lieux)).toBeNull();
    expect(parDistance(auNord(POSITION_MAISON, 160), lieux)).toEqual([
      { lieu: 'maison', distanceM: 160 },
      { lieu: 'campus', distanceM: 4065 },
    ]);
  });

  it('bibliothèque à 100 m du campus : au centre du campus, pas de doute ; entre les deux, le plus proche à confiance × 0,6', () => {
    const lieux: MesLieux = { campus: enregistre(POSITION_CAMPUS), bibliotheque: enregistre(auNord(POSITION_CAMPUS, 100)) };
    expect(reconnaitreLieu(POSITION_CAMPUS, lieux)).toMatchObject({ lieu: 'campus', confiance: 0.95, ambigu: null });
    expect(reconnaitreLieu(auNord(POSITION_CAMPUS, 56), lieux)).toEqual({
      lieu: 'bibliotheque',
      distanceM: 44,
      precisionM: 15,
      confiance: 0.57,
      ambigu: 'campus',
    });
  });

  it('rayon réglé par lieu (50 à 500 m) : la maison à 200 m n’est reconnue qu’avec un rayon de 250 m ; la confiance ne change pas', () => {
    const loin = auNord(POSITION_MAISON, 200, 30);
    expect(reconnaitreLieu(loin, { maison: enregistre(POSITION_MAISON) })).toBeNull();
    expect(reconnaitreLieu(loin, { maison: { ...enregistre(POSITION_MAISON), rayonM: 250 } })).toEqual({
      lieu: 'maison',
      distanceM: 200,
      precisionM: 30,
      confiance: 0.9,
      ambigu: null,
    });
    // À 45 m du campus et 55 m de la bibliothèque : doute avec 150 m ; bibliothèque réduite à 50 m, plus de doute.
    const lieux: MesLieux = { campus: enregistre(POSITION_CAMPUS), bibliotheque: enregistre(auNord(POSITION_CAMPUS, 100)) };
    const entreLesDeux = auNord(POSITION_CAMPUS, 45);
    expect(reconnaitreLieu(entreLesDeux, lieux)).toMatchObject({ lieu: 'campus', confiance: 0.57, ambigu: 'bibliotheque' });
    lieux.bibliotheque = { ...lieux.bibliotheque!, rayonM: 50 };
    expect(reconnaitreLieu(entreLesDeux, lieux)).toMatchObject({ lieu: 'campus', confiance: 0.95, ambigu: null });
    expect([10, 50, 137, 163, 1000, Number.NaN].map(bornerRayon)).toEqual([50, 50, 125, 175, 500, 150]);
  });

  it('stockage : rayon, origine et adresse gardés s’ils sont valides ; sinon retirés, le lieu reste', () => {
    const carte = { ...enregistre(POSITION_MAISON), precisionM: 0, rayonM: 200, origine: 'carte' as const };
    const adresse = { ...enregistre(POSITION_CAMPUS), origine: 'adresse' as const, adresse: '  Campus universitaire, Tunis  ' };
    expect(validerLieux({ maison: carte, campus: adresse })).toEqual({
      maison: carte,
      campus: { ...adresse, adresse: 'Campus universitaire, Tunis' },
    });
    expect(validerLieux({ maison: { ...carte, rayonM: 9000, origine: 'satellite', adresse: 42 } })).toEqual({
      maison: { ...enregistre(POSITION_MAISON), precisionM: 0 },
    });
  });

  it('adresse courte : les deux premières parties de l’adresse de Nominatim', () => {
    expect(adresseCourte('Faculté des Sciences de Tunis, Rue Bechir Salem Belkheria, El Manar, Tunis, 2092, Tunisie')).toBe(
      'Faculté des Sciences de Tunis, Rue Bechir Salem Belkheria',
    );
    expect(adresseCourte('Tunis')).toBe('Tunis');
  });

  it('stockage : seuls les lieux valides sont gardés', () => {
    expect(
      validerLieux({
        maison: enregistre(POSITION_MAISON),
        campus: { latitude: 120, longitude: 10, precisionM: 15, le },
        bibliotheque: { latitude: 36.8, longitude: 10.18, precisionM: -1, le },
        bus: enregistre(POSITION_CAMPUS),
      }),
    ).toEqual({ maison: enregistre(POSITION_MAISON) });
    expect(validerLieux('abîmé')).toEqual({});
  });
});
