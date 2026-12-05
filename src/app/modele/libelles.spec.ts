import { nombre, texteCondition, texteDuree, texteValeur } from './libelles';

describe('libellés lisibles', () => {
  it('écrit les valeurs avec leur unité, à la française', () => {
    expect(texteValeur('vitesseKmh', 25)).toBe('25 km/h');
    expect(texteValeur('batterie', 19)).toBe('19 %');
    expect(texteValeur('enCharge', false)).toBe('non');
    expect(texteValeur('reseau', 'wifi')).toBe('Wi-Fi');
    expect(texteValeur('lieu', 'bibliotheque')).toBe('bibliothèque');
    expect(texteValeur('heure', '08:42:30')).toBe('08:42');
    expect(texteValeur('bruitDb', null)).toBe('inconnu');
    expect(nombre(0.42)).toBe('0,42');
  });

  it('écrit les conditions des règles comme dans l’écran « Pourquoi ? »', () => {
    expect(texteCondition({ variable: 'vitesseKmh', operateur: '>', valeur: 15 })).toBe('vitesse > 15 km/h');
    expect(texteCondition({ variable: 'bruitDb', operateur: '>=', valeur: 70 })).toBe('bruit ≥ 70 dB');
    expect(texteCondition({ variable: 'heure', operateur: '>=', valeur: '22:00' })).toBe('heure ≥ 22:00');
    expect(texteCondition({ variable: 'lieu', operateur: '!=', valeur: 'maison' })).toBe('lieu ≠ maison');
  });

  it('écrit les durées', () => {
    expect(texteDuree(30)).toBe('30 s');
    expect(texteDuree(120)).toBe('2 min');
    expect(texteDuree(90)).toBe('1 min 30 s');
  });
});
