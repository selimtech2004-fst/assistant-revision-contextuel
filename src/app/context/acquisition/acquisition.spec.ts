import { ContexteBrut, Mesure } from '../../modele';
import { acquerir } from './acquisition';

/** Relevé de référence : cafétéria, tout fonctionne. */
function releve(): ContexteBrut {
  return {
    heure: '12:10:00',
    plateforme: {
      batterie: { valeur: 70, source: 'systeme', confiance: 1 },
      enCharge: { valeur: false, source: 'systeme', confiance: 1 },
      reseau: { valeur: 'wifi', source: 'systeme', confiance: 1 },
    },
    utilisateur: {
      tempsDisponibleMin: { valeur: 45, source: 'agenda', confiance: 1 },
      examenJours: { valeur: 5, source: 'agenda', confiance: 1 },
      prochainCours: { valeur: '14:00', source: 'agenda', confiance: 1 },
    },
    environnement: {
      lieu: { valeur: 'cafeteria', source: 'wifi', confiance: 0.95 },
      bruitDb: { valeur: 75, source: 'micro', confiance: 0.9 },
      vitesseKmh: { valeur: 0, source: 'gps', confiance: 0.9 },
    },
  };
}

describe('acquisition', () => {
  it('accepte un relevé correct sans anomalie', () => {
    const a = acquerir(releve());
    expect(a.anomalies).toEqual([]);
    expect(a.secondes).toBe(12 * 3600 + 10 * 60);
    expect(a.mesures.bruitDb).toEqual({ valeur: 75, source: 'micro', confiance: 0.9, statut: 'valide' });
    expect(a.mesures.lieu.valeur).toBe('cafeteria');
  });

  it.each([
    [140, '140 dB hors de la plage 30–110'],
    [20, '20 dB hors de la plage 30–110'],
  ])('rejette un bruit de %s dB (hors plage 30–110)', (bruit, detail) => {
    const r = releve();
    r.environnement.bruitDb.valeur = bruit;
    const a = acquerir(r);
    expect(a.mesures.bruitDb).toMatchObject({ valeur: null, confiance: 0, statut: 'hors-plage' });
    expect(a.anomalies).toEqual([
      { variable: 'bruitDb', code: 'hors-plage', detail: `${detail} : valeur rejetée` },
    ]);
  });

  it('accepte les bornes de la plage (30 et 110 dB)', () => {
    for (const bruit of [30, 110]) {
      const r = releve();
      r.environnement.bruitDb.valeur = bruit;
      expect(acquerir(r).mesures.bruitDb.statut).toBe('valide');
    }
  });

  it('rejette une vitesse négative, une batterie à 120 % et un réseau inconnu', () => {
    const r = releve();
    r.environnement.vitesseKmh.valeur = -3;
    r.plateforme.batterie.valeur = 120;
    (r.plateforme.reseau as Mesure<string>).valeur = '5g';
    const a = acquerir(r);
    expect(a.anomalies.map((x) => `${x.variable}:${x.code}`)).toEqual([
      'batterie:hors-plage',
      'reseau:hors-plage',
      'vitesseKmh:hors-plage',
    ]);
  });

  it('signale un GPS muet (vitesse et lieu null) sans inventer de valeur', () => {
    const r = releve();
    r.environnement.vitesseKmh = { valeur: null, source: 'gps', confiance: 0 };
    r.environnement.lieu = { valeur: null, source: 'gps', confiance: 0 };
    const a = acquerir(r);
    expect(a.mesures.vitesseKmh).toMatchObject({ valeur: null, statut: 'muette', confiance: 0 });
    expect(a.anomalies.map((x) => `${x.variable}:${x.code}`)).toEqual(['lieu:capteur-muet', 'vitesseKmh:capteur-muet']);
  });

  it('distingue un micro refusé d’un micro muet', () => {
    const r = releve();
    r.environnement.bruitDb = { valeur: null, source: 'micro', confiance: 0, refus: true };
    const a = acquerir(r);
    expect(a.mesures.bruitDb.statut).toBe('refusee');
    expect(a.anomalies).toEqual([
      { variable: 'bruitDb', code: 'refus', detail: 'permission refusée pour le micro' },
    ]);
  });

  it('accepte « pas de prochain cours » (null) sans anomalie', () => {
    const r = releve();
    r.utilisateur.prochainCours = { valeur: null, source: 'agenda', confiance: 1 };
    const a = acquerir(r);
    expect(a.mesures.prochainCours).toMatchObject({ valeur: null, statut: 'valide', confiance: 1 });
    expect(a.anomalies).toEqual([]);
  });

  it('applique la pénalité de conflit : GPS « campus » à 0,70 contredit par le Wi-Fi « maison » → 0,42', () => {
    const r = releve();
    r.environnement.lieu = { valeur: 'campus', source: 'gps', confiance: 0.7, conflit: { source: 'wifi', valeur: 'maison' } };
    const a = acquerir(r);
    expect(a.mesures.lieu).toMatchObject({ valeur: 'campus', confiance: 0.42, statut: 'valide' });
    expect(a.mesures.lieu.conflit).toEqual({ variable: 'lieu', source: 'wifi', valeur: 'maison' });
    expect(a.anomalies[0]).toMatchObject({ variable: 'lieu', code: 'contradiction' });
  });

  it('ramène une confiance hors de 0–1 dans les bornes', () => {
    const r = releve();
    r.environnement.bruitDb.confiance = 1.4;
    r.environnement.vitesseKmh.confiance = -0.2;
    const a = acquerir(r);
    expect(a.mesures.bruitDb.confiance).toBe(1);
    expect(a.mesures.vitesseKmh.confiance).toBe(0);
  });

  it('signale une mesure absente du relevé', () => {
    const r = releve() as unknown as { environnement: Record<string, unknown> };
    delete r.environnement['vitesseKmh'];
    const a = acquerir(r as unknown as ContexteBrut);
    expect(a.mesures.vitesseKmh.statut).toBe('muette');
    expect(a.anomalies[0]).toMatchObject({ variable: 'vitesseKmh', code: 'capteur-muet' });
  });

  it('refuse un relevé dont l’heure est mal écrite', () => {
    const r = releve();
    r.heure = '25:00';
    expect(() => acquerir(r)).toThrow('Heure invalide');
  });
});
