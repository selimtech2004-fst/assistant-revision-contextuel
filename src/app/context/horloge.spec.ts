import { arrondir, enSecondes, estHeure, versHeure } from './horloge';

describe('horloge simulée', () => {
  it('convertit « HH:MM » et « HH:MM:SS » en secondes depuis minuit', () => {
    expect(enSecondes('08:42')).toBe(8 * 3600 + 42 * 60);
    expect(enSecondes('08:41:30')).toBe(8 * 3600 + 41 * 60 + 30);
    expect(enSecondes('00:00:00')).toBe(0);
  });

  it('refuse une heure mal écrite', () => {
    for (const h of ['8:42', '24:00', '08:60', '08:42:61', 'midi', '']) {
      expect(enSecondes(h)).toBeNaN();
      expect(estHeure(h)).toBe(false);
    }
    expect(estHeure(42)).toBe(false);
  });

  it('écrit les secondes en « HH:MM:SS » et repart à zéro après minuit', () => {
    expect(versHeure(8 * 3600 + 41 * 60 + 30)).toBe('08:41:30');
    expect(versHeure(86400 + 5)).toBe('00:00:05');
  });

  it('arrondit les confiances à deux décimales', () => {
    expect(arrondir(0.7 * 0.6)).toBe(0.42);
    expect(arrondir(0.92 * 0.7)).toBe(0.64);
  });
});
