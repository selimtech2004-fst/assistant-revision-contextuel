import { POSITION_CAMPUS, POSITION_MAISON } from '../../../testing/faux-navigateur';
import {
  LieuEnregistre,
  MesLieux,
  PositionGps,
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
