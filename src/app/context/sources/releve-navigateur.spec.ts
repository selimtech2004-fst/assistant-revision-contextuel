import { Profil } from '../../modele';
import {
  CAPTEURS_PAR_DEFAUT,
  LectureNavigateur,
  appareilDe,
  heureLocale,
  joursJusqua,
  releveNavigateur,
  reseauDe,
  validerCapteurs,
} from './releve-navigateur';

const lundi = (h: number, m: number, s = 0) => new Date(2026, 11, 7, h, m, s);
const profil = (modifs: Partial<Profil> = {}): Profil => ({ prochainCours: null, dateExamen: null, style: 'visuel', ...modifs });
const lecture = (maintenant: Date, modifs: Partial<LectureNavigateur> = {}): LectureNavigateur => ({
  maintenant,
  reseau: { valeur: 'wifi', confiance: 1 },
  batterie: { niveau: 64, enCharge: true },
  ...modifs,
});

describe('relevé de la source « navigateur »', () => {
  it('donne l’heure locale à la seconde', () => {
    expect(heureLocale(lundi(8, 5, 9))).toBe('08:05:09');
    expect(heureLocale(lundi(23, 59, 59))).toBe('23:59:59');
  });

  it('choisit le terminal : tactile ou étroit → mobile, sinon PC', () => {
    expect(appareilDe({ largeur: 390, hauteur: 844, tactile: true })).toEqual({ terminal: 'mobile', largeur: 390, hauteur: 844 });
    expect(appareilDe({ largeur: 1024, hauteur: 768, tactile: true }).terminal).toBe('mobile');
    expect(appareilDe({ largeur: 700, hauteur: 900, tactile: false }).terminal).toBe('mobile');
    expect(appareilDe({ largeur: 1440, hauteur: 900, tactile: false }).terminal).toBe('pc');
  });

  it.each([
    [false, 'wifi', null, 'aucun', 1],
    [true, 'none', null, 'aucun', 1],
    [true, 'wifi', false, 'aucun', 1],
    [true, 'cellular', null, '4g', 1],
    [true, 'ethernet', null, 'wifi', 1],
    [true, 'wifi', true, 'wifi', 1],
    [true, null, null, 'wifi', 0.8],
  ] as const)('réseau : en ligne %s, type %s, serveur joint %s → %s (confiance %s)', (enLigne, type, serveur, valeur, confiance) => {
    expect(reseauDe(enLigne, type, serveur)).toEqual({ valeur, confiance });
  });

  it('compte les jours jusqu’à l’examen ; null si la date est passée ou à plus d’un an', () => {
    expect(joursJusqua('2026-12-10', lundi(23, 0))).toBe(3);
    expect(joursJusqua('2026-12-07', lundi(8, 0))).toBe(0);
    expect(joursJusqua('2027-01-02', lundi(8, 0))).toBe(26);
    expect(joursJusqua('2026-12-06', lundi(8, 0))).toBeNull();
    expect(joursJusqua('2028-01-01', lundi(8, 0))).toBeNull();
  });

  it('P vient du navigateur, E des capteurs simulés, U du profil', () => {
    const e = releveNavigateur(
      lecture(lundi(8, 30)),
      { lieu: 'bus', bruitDb: 82, vitesseKmh: 25 },
      profil({ prochainCours: '09:00', dateExamen: '2026-12-10' }),
    );
    expect(e.heure).toBe('08:30:00');
    expect(e.cachee).toBeUndefined();
    expect(e.plateforme).toEqual({
      batterie: { valeur: 64, source: 'systeme', confiance: 1 },
      enCharge: { valeur: true, source: 'systeme', confiance: 1 },
      reseau: { valeur: 'wifi', source: 'systeme', confiance: 1 },
    });
    expect(e.utilisateur).toEqual({
      tempsDisponibleMin: { valeur: 30, source: 'agenda', confiance: 1 },
      examenJours: { valeur: 3, source: 'agenda', confiance: 1 },
      prochainCours: { valeur: '09:00', source: 'agenda', confiance: 1 },
    });
    expect(e.environnement).toEqual({
      lieu: { valeur: 'bus', source: 'gps', confiance: 0.9 },
      bruitDb: { valeur: 82, source: 'micro', confiance: 0.9 },
      vitesseKmh: { valeur: 25, source: 'gps', confiance: 0.9 },
    });
  });

  it('un cours passé est oublié : temps disponible jusqu’à minuit, pas de prochain cours', () => {
    const e = releveNavigateur(lecture(lundi(21, 30)), CAPTEURS_PAR_DEFAUT, profil({ prochainCours: '09:00' }));
    expect(e.utilisateur.prochainCours.valeur).toBeNull();
    expect(e.utilisateur.tempsDisponibleMin.valeur).toBe(150);
  });

  it('sans batterie lisible (Firefox, Safari) ni date d’examen, les valeurs restent inconnues', () => {
    const e = releveNavigateur(lecture(lundi(8, 30), { batterie: null }), CAPTEURS_PAR_DEFAUT, profil());
    expect(e.plateforme.batterie).toEqual({ valeur: null, source: 'systeme', confiance: 0 });
    expect(e.plateforme.enCharge.valeur).toBeNull();
    expect(e.utilisateur.examenJours.valeur).toBeNull();
  });

  it('remplace un réglage abîmé du panneau par les valeurs par défaut', () => {
    expect(validerCapteurs(null)).toEqual(CAPTEURS_PAR_DEFAUT);
    expect(validerCapteurs({ lieu: 'lune', bruitDb: 140, vitesseKmh: -3 })).toEqual(CAPTEURS_PAR_DEFAUT);
    expect(validerCapteurs({ lieu: 'bibliotheque', bruitDb: 40, vitesseKmh: 0 })).toEqual({
      lieu: 'bibliotheque',
      bruitDb: 40,
      vitesseKmh: 0,
    });
  });
});
