import reglesJson from '../../../../public/data/rules.json';
import s1Json from '../../../../public/data/scenarios/scenario_s1_trajet.json';
import s2Json from '../../../../public/data/scenarios/scenario_s2_bibliotheque.json';
import s3Json from '../../../../public/data/scenarios/scenario_s3_soir.json';
import s4Json from '../../../../public/data/scenarios/scenario_s4_erreurs.json';

import { releve } from '../../../testing/fabriques';
import { ContexteInterprete, FichierRegles, Scenario, AttenduContexte, ContexteBrut } from '../../modele';
import { acquerir } from '../acquisition/acquisition';
import { PasRejeu, rejouerContexte } from '../rejeu';
import { GestionnaireContexte } from './gestionnaire-contexte';

const regles = reglesJson as unknown as FichierRegles;
const s1 = s1Json as unknown as Scenario;
const s4 = s4Json as unknown as Scenario;
const tous = [s1Json, s2Json, s3Json, s4Json] as unknown as Scenario[];
const mobile = { terminal: 'mobile' as const, largeur: 390, hauteur: 844 };

const a = (h: string, pas: PasRejeu[]) => {
  const trouve = pas.find((p) => p.echantillon.heure === h);
  if (!trouve) throw new Error(`Aucun échantillon à ${h}`);
  return trouve.contexte;
};

/** Compare le contexte produit à ce que le scénario attend. */
function verifierAttendu(ctx: ContexteInterprete, attendu: AttenduContexte): void {
  if (attendu.fiable !== undefined) expect(ctx.fiable).toBe(attendu.fiable);
  if (attendu.anomalies) {
    expect(ctx.anomalies.map((x) => `${x.variable}:${x.code}`).sort()).toEqual([...attendu.anomalies].sort());
  }
  const parStatut = (statut: string) =>
    Object.entries(ctx.details)
      .filter(([, d]) => d.statut === statut)
      .map(([v]) => v)
      .filter((v) => v !== 'minutesAvantCours');
  if (attendu.estimees) expect(parStatut('estimee')).toEqual(attendu.estimees);
  if (attendu.inconnues) expect(parStatut('inconnue')).toEqual(attendu.inconnues);
  if (attendu.questions) expect(ctx.securite.questions).toEqual(attendu.questions);
  if (attendu.audioInterdit !== undefined) expect(ctx.securite.audioInterdit).toBe(attendu.audioInterdit);
  for (const [v, val] of Object.entries(attendu.valeurs ?? {})) {
    expect(ctx.valeurs[v as keyof typeof ctx.valeurs], v).toBe(val);
  }
  for (const [v, conf] of Object.entries(attendu.confiances ?? {})) {
    expect(ctx.details[v as keyof typeof ctx.details].confiance, v).toBe(conf);
  }
}

describe('gestionnaire de contexte : tous les scénarios', () => {
  describe.each(tous)('$id', (scenario) => {
    const pas = rejouerContexte(scenario, regles);

    it('affiche l’écran sûr exactement aux instants prévus', () => {
      for (const { echantillon, contexte } of pas) {
        expect(contexte.securite.affichageSur, echantillon.heure).toBe(echantillon.attendu?.affichageSur ?? false);
        expect(contexte.fiable).toBe(!contexte.securite.affichageSur);
      }
    });

    it('fait entrer et sortir les règles à durée (R1) aux instants prévus', () => {
      const maintenues = new Set(Object.keys(pas[0].contexte.maintenus));
      for (const { echantillon, contexte } of pas) {
        const entrees = contexte.transitions.filter((t) => t.sens === 'entree').map((t) => t.regle);
        const sorties = contexte.transitions.filter((t) => t.sens === 'sortie').map((t) => t.regle);
        const attendu = echantillon.attendu!;
        expect(entrees, echantillon.heure).toEqual(attendu.declenchees.filter((r) => maintenues.has(r)));
        expect(sorties, echantillon.heure).toEqual((attendu.terminees ?? []).filter((r) => maintenues.has(r)));
      }
    });

    it('respecte les attentes de contexte écrites dans le scénario', () => {
      for (const { echantillon, contexte } of pas) {
        if (echantillon.attendu?.contexte) verifierAttendu(contexte, echantillon.attendu.contexte);
      }
    });
  });
});

describe('gestionnaire de contexte : S1 « Trajet du matin »', () => {
  const pas = rejouerContexte(s1, regles);

  it('08:30 : contexte fiable (0,95), à l’arrêt, calme, examen proche', () => {
    const ctx = a('08:30:00', pas);
    expect(ctx.confianceGlobale).toBe(0.95);
    expect(ctx.etiquettes).toEqual(["À l'arrêt", 'Calme', 'Examen proche']);
    expect(ctx.anomalies).toEqual([]);
  });

  it('08:41:30 : conditions de R1 vraies depuis 0 s, pas encore de mode transport', () => {
    const r1 = a('08:41:30', pas).maintenus['R1'];
    expect(r1).toMatchObject({ actif: false, dureeEntreeS: 0 });
  });

  it('08:42 : conditions de R1 vraies depuis 30 s (horloge simulée), R1 entre', () => {
    const ctx = a('08:42:00', pas);
    expect(ctx.maintenus['R1']).toMatchObject({ actif: true, depuis: '08:42:00', dureeEntreeS: 30 });
    expect(ctx.transitions).toEqual([{ regle: 'R1', sens: 'entree', heure: '08:42:00' }]);
    expect(ctx.etiquettes).toContain('En déplacement');
  });

  it('08:48 (tunnel) : GPS muet, lieu et vitesse repris du dernier état fiable (08:45) avec une confiance réduite', () => {
    const ctx = a('08:48:00', pas);
    expect(ctx.details.lieu).toMatchObject({ valeur: 'bus', statut: 'estimee', confiance: 0.63, mesureeA: '08:45:00' });
    expect(ctx.details.vitesseKmh).toMatchObject({ valeur: 27, statut: 'estimee', confiance: 0.64 });
    expect(ctx.fiable).toBe(true);
    expect(ctx.maintenus['R1'].actif).toBe(true);
    expect(ctx.etiquettes).toEqual(
      expect.arrayContaining(['En déplacement', 'Position perdue', 'Hors ligne', 'Énergie faible']),
    );
    expect(ctx.anomalies.map((x) => `${x.variable}:${x.code}`)).toEqual(['lieu:capteur-muet', 'vitesseKmh:capteur-muet']);
  });

  it('08:50 (feu rouge) : hystérésis, moins de 5 km/h depuis 40 s seulement, le mode transport reste', () => {
    const ctx = a('08:50:00', pas);
    expect(ctx.maintenus['R1']).toMatchObject({ actif: true, dureeEntreeS: null, dureeSortieS: 40 });
    expect(ctx.transitions).toEqual([]);
    expect(ctx.etiquettes).toContain('Arrêt court');
  });

  it('08:53 : GPS « campus » contre Wi-Fi « maison », confiance 0,42, affichage sûr et question sur le lieu', () => {
    const ctx = a('08:53:00', pas);
    expect(ctx.confianceGlobale).toBe(0.42);
    expect(ctx.securite).toMatchObject({ affichageSur: true, audioInterdit: true, questions: ['lieu'] });
    expect(ctx.conflits[0].lectures.map((l) => `${l.source}=${l.valeur}`)).toEqual(['gps=campus', 'wifi=maison']);
    expect(ctx.etiquettes).toEqual(expect.arrayContaining(['Lieu contradictoire', 'Confiance faible']));
    expect(ctx.dernierFiable).toBe('08:50:00');
  });

  it('08:53 : la sortie de R1 est permise (220 s > 2 min) mais bloquée tant que le contexte n’est pas fiable', () => {
    const r1 = a('08:53:00', pas).maintenus['R1'];
    expect(r1).toMatchObject({ actif: true, dureeSortieS: 220 });
  });

  it('08:55 : contexte de nouveau fiable, moins de 5 km/h depuis 340 s, R1 sort', () => {
    const ctx = a('08:55:00', pas);
    expect(ctx.maintenus['R1']).toMatchObject({ actif: false, dureeSortieS: 340 });
    expect(ctx.transitions).toEqual([{ regle: 'R1', sens: 'sortie', heure: '08:55:00' }]);
  });

  it('08:58 : cours dans 2 min', () => {
    const ctx = a('08:58:00', pas);
    expect(ctx.valeurs.minutesAvantCours).toBe(2);
    expect(ctx.etiquettes).toContain('Cours imminent');
  });

  it('heure réelle (/app) : les minutes avant le cours sont entières, arrondies au-dessus', () => {
    const g = new GestionnaireContexte(regles, s1.appareil);
    const minutes = (heure: string) => g.traiter(acquerir(releve(heure, (r) => (r.utilisateur.prochainCours.valeur = '09:00')))).valeurs.minutesAvantCours;
    expect(minutes('08:57:03')).toBe(3);
    expect(minutes('08:57:59')).toBe(3);
    expect(minutes('08:59:30')).toBe(1);
    expect(minutes('09:00:00')).toBe(0);
  });
});

describe('gestionnaire de contexte : S4 « Capteurs défaillants »', () => {
  const pas = rejouerContexte(s4, regles);
  const etat = (n: number) => pas[n - 1].contexte;

  it('état 1 (12:10) : tout fonctionne, cafétéria à 75 dB en Wi-Fi, contexte fiable', () => {
    const ctx = etat(1);
    expect(ctx.fiable).toBe(true);
    expect(ctx.confianceGlobale).toBe(0.9);
    expect(ctx.anomalies).toEqual([]);
    expect(ctx.valeurs).toMatchObject({ lieu: 'cafeteria', bruitDb: 75, reseau: 'wifi' });
    expect(ctx.etiquettes).toContain('Bruyant');
    expect(ctx.securite).toEqual({ affichageSur: false, audioInterdit: false, questions: [], raisons: [] });
  });

  it('état 2 (12:11) : 140 dB hors plage, valeur rejetée, dernier bruit valide (75 dB) conservé', () => {
    const ctx = etat(2);
    expect(ctx.anomalies).toEqual([
      { variable: 'bruitDb', code: 'hors-plage', detail: '140 dB hors de la plage 30–110 : valeur rejetée' },
    ]);
    expect(ctx.details.bruitDb).toEqual({
      valeur: 75,
      source: 'micro',
      confiance: 0.81,
      statut: 'estimee',
      mesureeA: '12:10:00',
    });
    expect(ctx.fiable).toBe(true);
  });

  it('état 3 (12:12) : micro refusé, bruit inconnu (pas d’estimation), pas d’audio, question « Lieu bruyant ? »', () => {
    const ctx = etat(3);
    expect(ctx.details.bruitDb).toMatchObject({ valeur: null, statut: 'inconnue' });
    expect(ctx.securite).toEqual({
      affichageSur: false,
      audioInterdit: true,
      questions: ['ambiance'],
      raisons: ["bruit inconnu : pas d'audio par sécurité"],
    });
    expect(ctx.fiable).toBe(true);
    expect(ctx.etiquettes).toContain('Bruit inconnu');
  });

  it('état 4 (12:13) : GPS « bus » avec une vitesse nulle, contradiction, affichage sûr', () => {
    const ctx = etat(4);
    expect(ctx.details.lieu).toMatchObject({ valeur: 'bus', confiance: 0.54 });
    expect(ctx.conflits).toHaveLength(1);
    expect(ctx.conflits[0].lectures.map((l) => `${l.variable}=${l.valeur}`)).toEqual(['lieu=bus', 'vitesseKmh=0']);
    expect(ctx.fiable).toBe(false);
    expect(ctx.securite.affichageSur).toBe(true);
    expect(ctx.securite.questions).toEqual(['lieu', 'ambiance']);
    expect(ctx.dernierFiable).toBe('12:12:00');
  });

  it('état 5 (12:14) : l’étudiant répond « Calme, cafétéria », confiance 1 sur ces valeurs, adaptation normale', () => {
    const ctx = etat(5);
    expect(ctx.details.lieu).toMatchObject({ valeur: 'cafeteria', source: 'etudiant', confiance: 1, statut: 'corrigee' });
    expect(ctx.details.bruitDb).toMatchObject({ valeur: 45, source: 'etudiant', confiance: 1, statut: 'corrigee' });
    expect(ctx.conflits).toEqual([]);
    expect(ctx.fiable).toBe(true);
    expect(ctx.securite).toMatchObject({ affichageSur: false, audioInterdit: false, questions: [] });
    expect(ctx.etiquettes).toEqual(expect.arrayContaining(['Calme', "Confirmé par l'étudiant"]));
  });
});

describe('gestionnaire de contexte : règles de fonctionnement', () => {
  const traiter = (g: GestionnaireContexte, r: ContexteBrut) => g.traiter(acquerir(r));

  it('oublie une correction après 10 minutes d’horloge simulée', () => {
    const g = new GestionnaireContexte(regles, mobile);
    g.corriger({ lieu: 'bibliotheque' }, '12:10:00');
    expect(traiter(g, releve('12:10:00')).valeurs.lieu).toBe('bibliotheque');
    expect(traiter(g, releve('12:20:00')).valeurs.lieu).toBe('bibliotheque');
    expect(traiter(g, releve('12:20:01')).valeurs.lieu).toBe('cafeteria');
  });

  it('verrouille le lieu 10 min : les mesures du capteur sont ignorées (et notées), puis il reprend la main', () => {
    const lieu = (l: string) => (r: ContexteBrut) => (r.environnement.lieu = { valeur: l as never, source: 'gps', confiance: 0.9 });
    const g = new GestionnaireContexte(regles, mobile);
    g.corriger({ lieu: 'bibliotheque' }, '22:05:00');
    let ctx = traiter(g, releve('22:05:00'));
    expect(ctx.details.lieu).toMatchObject({ valeur: 'bibliotheque', statut: 'corrigee', confiance: 1 });
    expect(ctx.verrou).toEqual({ variables: ['lieu'], depuis: '22:05:00', jusqua: '22:15' });
    expect(ctx.ignorees).toEqual([{ variable: 'lieu', valeur: 'cafeteria', source: 'wifi', gardee: 'bibliotheque' }]);
    // Le capteur se range à la réponse : rien d'ignoré.
    expect(traiter(g, releve('22:05:02', lieu('bibliotheque'))).ignorees).toBeUndefined();
    // Il change d'avis (le GPS indique la maison) : la réponse de l'étudiant tient quand même.
    ctx = traiter(g, releve('22:05:03', lieu('maison')));
    expect(ctx.details.lieu).toMatchObject({ valeur: 'bibliotheque', statut: 'corrigee' });
    expect(ctx.ignorees).toEqual([{ variable: 'lieu', valeur: 'maison', source: 'gps', gardee: 'bibliotheque' }]);
    // Au bout des 10 min, le capteur reprend la main.
    ctx = traiter(g, releve('22:15:01', lieu('maison')));
    expect(ctx.details.lieu).toMatchObject({ valeur: 'maison', statut: 'mesuree', confiance: 0.9 });
    expect(ctx.verrou).toBeUndefined();
  });

  it('« Jusqu’à ce que je change » : pas de limite de temps, jusqu’à « Déverrouiller »', () => {
    const g = new GestionnaireContexte(regles, mobile);
    g.corriger({ lieu: 'campus', ambiance: 'calme', verrou: 'jusqu-a-changement' }, '12:10:00');
    expect(traiter(g, releve('12:10:00')).verrou).toEqual({ variables: ['lieu', 'bruitDb'], depuis: '12:10:00', jusqua: null });
    const ctx = traiter(g, releve('14:30:00'));
    expect(ctx.valeurs).toMatchObject({ lieu: 'campus', bruitDb: 45 });
    expect(ctx.ignorees?.map((m) => `${m.variable}:${m.valeur}`)).toEqual(['lieu:cafeteria', 'bruitDb:75']);
    g.deverrouiller();
    const libre = traiter(g, releve('14:30:01'));
    expect(libre.valeurs).toMatchObject({ lieu: 'cafeteria', bruitDb: 75 });
    expect(libre.verrou).toBeUndefined();
    expect(libre.ignorees).toBeUndefined();
  });

  it('pendant le verrouillage, batterie, réseau et heure suivent leurs capteurs', () => {
    const g = new GestionnaireContexte(regles, mobile);
    g.corriger({ lieu: 'campus', ambiance: 'calme', verrou: 'jusqu-a-changement' }, '12:10:00');
    traiter(g, releve('12:10:00'));
    const ctx = traiter(
      g,
      releve('12:20:00', (r) => {
        r.plateforme.batterie.valeur = 19;
        r.plateforme.reseau.valeur = 'aucun';
      }),
    );
    expect(ctx.details.batterie).toMatchObject({ valeur: 19, statut: 'mesuree' });
    expect(ctx.details.reseau).toMatchObject({ valeur: 'aucun', statut: 'mesuree' });
    expect(ctx.heure).toBe('12:20:00');
    expect(ctx.valeurs).toMatchObject({ lieu: 'campus', bruitDb: 45 });
  });

  it('correction sans hystérésis : « Campus, calme » dans le bus fait sortir de R1 tout de suite ; R1 attend la fin du verrouillage', () => {
    const g = new GestionnaireContexte(regles, mobile);
    const bus = (h: string) =>
      releve(h, (r) => {
        r.environnement.lieu = { valeur: 'bus', source: 'gps', confiance: 0.9 };
        r.environnement.vitesseKmh.valeur = 25;
        r.environnement.bruitDb.valeur = 82;
      });
    traiter(g, bus('08:41:30'));
    expect(traiter(g, bus('08:42:00')).maintenus['R1'].actif).toBe(true);
    // Le bus roule encore (25 km/h) : l'hystérésis (2 min sous 5 km/h) ne concerne que les capteurs.
    g.corriger({ lieu: 'campus', ambiance: 'calme' }, '08:43:00');
    let ctx = traiter(g, bus('08:43:00'));
    expect(ctx.transitions).toEqual([{ regle: 'R1', sens: 'sortie', heure: '08:43:00', parEtudiant: true }]);
    expect(ctx.maintenus['R1']).toMatchObject({ actif: false, parEtudiant: true });
    expect(ctx.fiable).toBe(true);
    // Le GPS dit toujours « bus » à 25 km/h : R1 ne revient pas tant que le lieu est fixé…
    ctx = traiter(g, bus('08:50:00'));
    expect(ctx.maintenus['R1'].actif).toBe(false);
    expect(ctx.transitions).toEqual([]);
    // … et revient dès la fin du verrouillage (vitesse > 15 km/h depuis plus de 30 s).
    ctx = traiter(g, bus('08:53:01'));
    expect(ctx.transitions).toEqual([{ regle: 'R1', sens: 'entree', heure: '08:53:01' }]);
    expect(ctx.maintenus['R1'].parEtudiant).toBeUndefined();
  });

  it('abandonne une valeur estimée quand sa confiance est tombée à 0 (capteur muet trop longtemps)', () => {
    const g = new GestionnaireContexte(regles, mobile);
    traiter(g, releve('12:00:00'));
    const muet = (h: string) => releve(h, (r) => (r.environnement.vitesseKmh = { valeur: null, source: 'gps', confiance: 0 }));
    expect(traiter(g, muet('12:05:00')).details.vitesseKmh).toMatchObject({ statut: 'estimee', confiance: 0.45 });
    expect(traiter(g, muet('12:10:00')).details.vitesseKmh).toMatchObject({ statut: 'inconnue', valeur: null });
  });

  it('n’estime jamais une valeur sans dernier état fiable', () => {
    const g = new GestionnaireContexte(regles, mobile);
    const ctx = traiter(g, releve('12:00:00', (r) => (r.environnement.bruitDb.valeur = 140)));
    expect(ctx.details.bruitDb.statut).toBe('inconnue');
    expect(ctx.securite.questions).toEqual(['ambiance']);
  });

  it('repart de zéro si l’horloge recule (nouveau réglage manuel)', () => {
    const g = new GestionnaireContexte(regles, mobile);
    const bus = (h: string) =>
      releve(h, (r) => {
        r.environnement.lieu.valeur = 'bus';
        r.environnement.vitesseKmh.valeur = 25;
        r.environnement.bruitDb.valeur = 82;
      });
    traiter(g, bus('08:41:30'));
    expect(traiter(g, bus('08:42:00')).maintenus['R1'].actif).toBe(true);
    const ctx = traiter(g, bus('08:00:00'));
    expect(ctx.maintenus['R1']).toMatchObject({ actif: false, dureeEntreeS: 0 });
  });

  it('retraite le même instant sans le compter deux fois dans l’historique', () => {
    const g = new GestionnaireContexte(regles, mobile);
    traiter(g, releve('12:00:00'));
    traiter(g, releve('12:00:30'));
    traiter(g, releve('12:00:30'));
    expect(g.dureeVraie([{ variable: 'vitesseKmh', operateur: '=', valeur: 0 }])).toBe(30);
  });

  it('ne suit pas une règle désactivée', () => {
    const sansR1: FichierRegles = {
      ...regles,
      regles: regles.regles.map((r) => (r.id === 'R1' ? { ...r, active: false } : r)),
    };
    const ctx = new GestionnaireContexte(sansR1, mobile).traiter(acquerir(releve()));
    expect(ctx.maintenus).toEqual({});
  });

  it('fait sortir une règle à durée sans hystérésis dès que sa condition devient fausse', () => {
    const avecDuree: FichierRegles = {
      ...regles,
      regles: [
        {
          ...regles.regles[0],
          id: 'T1',
          conditions: [{ variable: 'bruitDb', operateur: '>=', valeur: 70 }],
          pendantS: 60,
          sortie: undefined,
        },
      ],
    };
    const g = new GestionnaireContexte(avecDuree, mobile);
    const bruit = (h: string, db: number) => releve(h, (r) => (r.environnement.bruitDb.valeur = db));
    expect(traiter(g, bruit('12:00:00', 80)).maintenus['T1'].actif).toBe(false);
    expect(traiter(g, bruit('12:01:00', 80)).transitions).toEqual([{ regle: 'T1', sens: 'entree', heure: '12:01:00' }]);
    expect(traiter(g, bruit('12:01:10', 50)).transitions).toEqual([{ regle: 'T1', sens: 'sortie', heure: '12:01:10' }]);
  });

  it('donne le terminal du scénario et la confiance globale minimale des valeurs connues', () => {
    const g = new GestionnaireContexte(regles, { terminal: 'pc', largeur: 1440, hauteur: 900 });
    const ctx = traiter(g, releve('12:00:00', (r) => (r.environnement.bruitDb.confiance = 0.7)));
    expect(ctx.terminal).toBe('pc');
    expect(ctx.confianceGlobale).toBe(0.7);
  });
});
