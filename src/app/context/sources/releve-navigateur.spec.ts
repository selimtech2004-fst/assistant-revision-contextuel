import { acquerir } from '../acquisition/acquisition';
import {
  AgendaEtudiant,
  LectureNavigateur,
  REGLAGES_PAR_DEFAUT,
  ReglagesCapteurs,
  ValeursSimulees,
  appareilDe,
  appareilRegle,
  dbDepuisAmplitude,
  heureLocale,
  joursJusqua,
  releveNavigateur,
  reseauDe,
  validerReglages,
} from './releve-navigateur';

const lundi = (h: number, m: number, s = 0) => new Date(2026, 11, 7, h, m, s);
/** Agenda tiré de « Mon profil » : prochain cours et examen de la matière en cours. */
const agenda = (modifs: Partial<AgendaEtudiant> = {}): AgendaEtudiant => ({ prochainCours: null, dateExamen: null, ...modifs });
/** Réglages par défaut, avec quelques valeurs simulées, capteurs mis sur « simulé » et pannes. */
const reglages = (
  valeurs: Partial<ValeursSimulees> = {},
  simules: (keyof ReglagesCapteurs['reels'])[] = [],
  pannes: ReglagesCapteurs['pannes'] = {},
): ReglagesCapteurs => ({
  reels: { ...REGLAGES_PAR_DEFAUT.reels, ...Object.fromEntries(simules.map((c) => [c, false])) },
  valeurs: { ...REGLAGES_PAR_DEFAUT.valeurs, ...valeurs },
  pannes,
});
const CAPTEURS_PAR_DEFAUT = reglages();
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

  it('choisit le terminal : tactile → téléphone ou tablette (petit côté ≥ 600 px), sinon étroit → téléphone, large → PC', () => {
    expect(appareilDe({ largeur: 390, hauteur: 844, tactile: true })).toEqual({ terminal: 'mobile', largeur: 390, hauteur: 844 });
    expect(appareilDe({ largeur: 844, hauteur: 390, tactile: true }).terminal).toBe('mobile');
    expect(appareilDe({ largeur: 1024, hauteur: 768, tactile: true }).terminal).toBe('tablette');
    expect(appareilDe({ largeur: 700, hauteur: 900, tactile: false }).terminal).toBe('mobile');
    expect(appareilDe({ largeur: 1440, hauteur: 900, tactile: false }).terminal).toBe('pc');
  });

  it('terminal simulé : l’écran du terminal choisi, quelle que soit la fenêtre', () => {
    const ecran = { largeur: 1440, hauteur: 900, tactile: false };
    expect(appareilRegle(reglages({ terminal: 'tablette' }, ['terminal']), ecran)).toEqual({ terminal: 'tablette', largeur: 820, hauteur: 1180 });
    expect(appareilRegle(reglages({ terminal: 'mobile' }, ['terminal']), ecran)).toEqual({ terminal: 'mobile', largeur: 390, hauteur: 844 });
    expect(appareilRegle(reglages({ terminal: 'mobile' }), ecran).terminal).toBe('pc');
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
      reglages({ lieu: 'bus', bruitDb: 82, vitesseKmh: 25 }),
      agenda({ prochainCours: '09:00', dateExamen: '2026-12-10' }),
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
    const e = releveNavigateur(lecture(lundi(21, 30)), CAPTEURS_PAR_DEFAUT, agenda({ prochainCours: '09:00' }));
    expect(e.utilisateur.prochainCours.valeur).toBeNull();
    expect(e.utilisateur.tempsDisponibleMin.valeur).toBe(150);
  });

  it('sans batterie lisible (Firefox, Safari) ni date d’examen, les valeurs restent inconnues', () => {
    const e = releveNavigateur(lecture(lundi(8, 30), { batterie: null }), CAPTEURS_PAR_DEFAUT, agenda());
    expect(e.plateforme.batterie).toEqual({ valeur: null, source: 'systeme', confiance: 0 });
    expect(e.plateforme.enCharge.valeur).toBeNull();
    expect(e.utilisateur.examenJours.valeur).toBeNull();
  });

  it('remplace un réglage abîmé par sa valeur par défaut ; lit l’ancien format ; ne reprend jamais les pannes', () => {
    expect(validerReglages(null)).toEqual(REGLAGES_PAR_DEFAUT);
    expect(validerReglages({ lieu: 'lune', bruitDb: 140, vitesseKmh: -3 })).toEqual(REGLAGES_PAR_DEFAUT);
    expect(validerReglages({ lieu: 'bibliotheque', bruitDb: 40, vitesseKmh: 0 }).valeurs).toMatchObject({
      lieu: 'bibliotheque',
      bruitDb: 40,
      vitesseKmh: 0,
    });
    const enregistres = validerReglages({
      reels: { bruit: true, terminal: false, lieu: 'oui' },
      valeurs: { terminal: 'tablette', reseau: '5g', prochainCours: '10:00', dateExamen: '2026-12-10' },
      pannes: { bruit: 'refus' },
    });
    expect(enregistres.reels).toMatchObject({ bruit: true, terminal: false, lieu: true });
    expect(enregistres.valeurs).toMatchObject({ terminal: 'tablette', reseau: 'wifi', prochainCours: '10:00', dateExamen: '2026-12-10' });
    expect(enregistres.pannes).toEqual({});
  });
});

describe('simulateur de capteurs : valeurs simulées', () => {
  it('P, U et E simulés remplacent le navigateur et le profil', () => {
    const e = releveNavigateur(
      lecture(lundi(8, 30)),
      reglages(
        { batterie: 15, enCharge: false, reseau: '4g', tempsDisponibleMin: 12, prochainCours: '10:00', dateExamen: '2026-12-09' },
        ['batterie', 'reseau', 'temps', 'cours', 'examen'],
      ),
      agenda({ prochainCours: '09:00', dateExamen: '2026-12-20' }),
    );
    expect(e.plateforme.batterie.valeur).toBe(15);
    expect(e.plateforme.enCharge.valeur).toBe(false);
    expect(e.plateforme.reseau).toEqual({ valeur: '4g', source: 'systeme', confiance: 1 });
    expect(e.utilisateur).toEqual({
      tempsDisponibleMin: { valeur: 12, source: 'agenda', confiance: 1 },
      examenJours: { valeur: 2, source: 'agenda', confiance: 1 },
      prochainCours: { valeur: '10:00', source: 'agenda', confiance: 1 },
    });
  });

  it('temps disponible réel : jusqu’au cours simulé', () => {
    const e = releveNavigateur(lecture(lundi(8, 30)), reglages({ prochainCours: '10:00' }, ['cours']), agenda({ prochainCours: '09:00' }));
    expect(e.utilisateur.tempsDisponibleMin.valeur).toBe(90);
  });

  it('bruit réel : niveau du micro (confiance 0,7), en attente sans valeur, permission refusée', () => {
    const bruit = (l: Partial<LectureNavigateur>) =>
      releveNavigateur(lecture(lundi(8, 30), l), reglages({}, []), agenda()).environnement.bruitDb;
    const reel = (l: Partial<LectureNavigateur>) =>
      releveNavigateur(lecture(lundi(8, 30), l), { ...reglages(), reels: { ...reglages().reels, bruit: true } }, agenda()).environnement
        .bruitDb;
    expect(bruit({ micro: { etat: 'mesure', db: 62 } })).toEqual({ valeur: 45, source: 'micro', confiance: 0.9 });
    expect(reel({ micro: { etat: 'mesure', db: 62 } })).toEqual({ valeur: 62, source: 'micro', confiance: 0.7 });
    expect(reel({ micro: { etat: 'attente' } })).toEqual({ valeur: null, source: 'micro', confiance: 0 });
    expect(reel({ micro: { etat: 'erreur', erreur: 'refusee' } })).toEqual({ valeur: null, source: 'micro', confiance: 0, refus: true });
  });

  it('vitesse réelle : celle du GPS (confiance 0,8) ; sans vitesse GPS (ordinateur), capteur muet', () => {
    const r = { ...reglages(), reels: { ...reglages().reels, vitesse: true } };
    expect(releveNavigateur(lecture(lundi(8, 30), { vitesseGps: 25 }), r, agenda()).environnement.vitesseKmh).toEqual({
      valeur: 25,
      source: 'gps',
      confiance: 0.8,
    });
    expect(releveNavigateur(lecture(lundi(8, 30), { vitesseGps: null }), r, agenda()).environnement.vitesseKmh.valeur).toBeNull();
  });

  it('niveau du micro : −80 dBFS → 30 dB, −40 dBFS → 70 dB, borné à 30–110 dB', () => {
    expect(dbDepuisAmplitude(1e-4)).toBe(30);
    expect(dbDepuisAmplitude(0.01)).toBe(70);
    expect(dbDepuisAmplitude(0)).toBe(30);
    expect(dbDepuisAmplitude(1)).toBe(110);
  });
});

describe('simulateur de capteurs : pannes, traitées par l’acquisition comme de vraies pannes', () => {
  const acquis = (pannes: ReglagesCapteurs['pannes'], valeurs: Partial<ValeursSimulees> = {}) =>
    acquerir(releveNavigateur(lecture(lundi(8, 30)), reglages(valeurs, [], pannes), agenda({ dateExamen: '2026-12-10' })));

  it('permission refusée : valeur inconnue, jamais estimée', () => {
    const a = acquis({ bruit: 'refus', lieu: 'refus', temps: 'refus' });
    expect(a.mesures.bruitDb.statut).toBe('refusee');
    expect(a.mesures.lieu.statut).toBe('refusee');
    expect(a.mesures.tempsDisponibleMin.statut).toBe('refusee');
    expect(a.anomalies.map((x) => x.detail)).toContain('permission refusée pour le micro');
  });

  it('capteur muet : pas de valeur (la batterie entraîne la charge)', () => {
    const a = acquis({ batterie: 'muet', vitesse: 'muet', examen: 'muet' });
    expect(a.mesures.batterie.statut).toBe('muette');
    expect(a.mesures.enCharge.statut).toBe('muette');
    expect(a.mesures.vitesseKmh.statut).toBe('muette');
    expect(a.mesures.examenJours.statut).toBe('muette');
  });

  it('valeur hors plage : rejetée avec la raison', () => {
    const a = acquis({ bruit: 'hors-plage', batterie: 'hors-plage', lieu: 'hors-plage', cours: 'hors-plage' });
    const details = a.anomalies.map((x) => x.detail);
    expect(details).toContain('140 dB hors de la plage 30–110 : valeur rejetée');
    expect(details).toContain('130 % hors de la plage 0–100 : valeur rejetée');
    expect(details).toContain('lieu « gare » inconnu : valeur rejetée');
    expect(details).toContain('heure « 25:00 » mal écrite : valeur rejetée');
    expect(a.mesures.enCharge.statut).toBe('valide');
  });

  it('contradiction : une deuxième source dit autre chose, confiance × 0,6 (GPS bibliothèque, Wi-Fi maison : 0,54)', () => {
    const a = acquis({ lieu: 'contradiction', vitesse: 'contradiction' }, { lieu: 'bibliotheque', vitesseKmh: 25 });
    expect(a.mesures.lieu).toMatchObject({ valeur: 'bibliotheque', confiance: 0.54, conflit: { source: 'wifi', valeur: 'maison' } });
    expect(a.mesures.vitesseKmh).toMatchObject({ valeur: 25, confiance: 0.54, conflit: { valeur: 0 } });
    expect(a.anomalies.map((x) => x.detail)).toContain('le GPS indique « bibliotheque », le Wi-Fi « maison »');
  });

  it('une panne qui n’a pas de sens pour ce capteur est ignorée (pas de contradiction pour le bruit)', () => {
    const a = acquis({ bruit: 'contradiction' } as ReglagesCapteurs['pannes']);
    expect(a.mesures.bruitDb).toMatchObject({ statut: 'valide', confiance: 0.9 });
    expect(a.anomalies).toEqual([]);
  });
});
