import { releve } from '../../../testing/fabriques';
import { Echantillon } from '../../modele';
import { SourceManuelle } from './source-manuelle';
import { EvenementSource } from './source';

const mobile = { terminal: 'mobile' as const, largeur: 390, hauteur: 844 };
const preferences = { audio: true, animations: true };

describe('source manuelle (curseurs de la console)', () => {
  let source: SourceManuelle;
  let recus: EvenementSource[];
  const echantillons = () =>
    recus.filter((e): e is { type: 'echantillon'; echantillon: Echantillon } => e.type === 'echantillon').map((e) => e.echantillon);

  beforeEach(() => {
    vi.useFakeTimers();
    source = new SourceManuelle();
    recus = [];
    source.abonner((e) => recus.push(e));
    source.demarrer(releve('12:10:00'), mobile, preferences);
  });

  afterEach(() => {
    source.arreter();
    vi.useRealTimers();
  });

  it('se réinitialise puis envoie le relevé de départ', () => {
    expect(recus[0]).toEqual({ type: 'reinitialisation', appareil: mobile, preferences });
    expect(echantillons()).toHaveLength(1);
    expect(echantillons()[0]).toMatchObject({ heure: '12:10:00', libelle: 'Réglage manuel' });
    expect(source.actif()).toBe(true);
  });

  it('envoie un relevé dès qu’un curseur bouge, en gardant la source et la confiance', () => {
    source.modifier('bruitDb', 82);
    const dernier = echantillons().at(-1)!;
    expect(dernier.environnement.bruitDb).toEqual({ valeur: 82, source: 'micro', confiance: 0.9 });
    expect(dernier.environnement.vitesseKmh.valeur).toBe(0);
  });

  it('permet de régler la confiance et de simuler un refus', () => {
    source.modifier('lieu', 'bus', { confiance: 0.4 });
    source.modifier('bruitDb', null, { refus: true });
    const dernier = echantillons().at(-1)!;
    expect(dernier.environnement.lieu).toEqual({ valeur: 'bus', source: 'wifi', confiance: 0.4 });
    expect(dernier.environnement.bruitDb).toEqual({ valeur: null, source: 'micro', confiance: 0.9, refus: true });
  });

  it('ne modifie pas le relevé de départ fourni', () => {
    const base = releve('12:10:00');
    source.demarrer(base, mobile, preferences);
    source.modifier('bruitDb', 99);
    expect(base.environnement.bruitDb.valeur).toBe(75);
  });

  it('fait avancer l’horloge simulée d’une seconde par seconde réelle', () => {
    vi.advanceTimersByTime(3000);
    expect(echantillons().map((e) => e.heure)).toEqual(['12:10:00', '12:10:01', '12:10:02', '12:10:03']);
  });

  it('accélère l’horloge (× 10)', () => {
    source.acceleration.set(10);
    vi.advanceTimersByTime(3000);
    expect(source.courant()?.heure).toBe('12:10:30');
  });

  it('règle l’heure à la main et refuse une heure mal écrite', () => {
    source.reglerHeure('22:30');
    expect(source.courant()?.heure).toBe('22:30:00');
    expect(() => source.reglerHeure('25h')).toThrow('Heure invalide');
  });

  it('s’arrête : plus aucun relevé', () => {
    source.arreter();
    const avant = recus.length;
    vi.advanceTimersByTime(5000);
    expect(recus.length).toBe(avant);
    expect(source.actif()).toBe(false);
  });

  it('refuse un réglage avant le démarrage', () => {
    expect(() => new SourceManuelle().modifier('bruitDb', 50)).toThrow('pas démarrée');
  });
});
