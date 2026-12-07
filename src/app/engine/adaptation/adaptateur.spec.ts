import { donneesCatalogue, donneesRegles, etat, Modifs } from '../../../testing/fabriques';
import { Appareil, Echantillon, FichierRegles, Preferences } from '../../modele';
import { acquerir } from '../../context/acquisition/acquisition';
import { GestionnaireContexte } from '../../context/context-manager/gestionnaire-contexte';
import { Adaptateur } from './adaptateur';

const mobile: Appareil = { terminal: 'mobile', largeur: 390, hauteur: 844 };
const tout: Preferences = { audio: true, animations: true };

function chaine(appareil: Appareil = mobile, regles: FichierRegles = donneesRegles()) {
  const gestionnaire = new GestionnaireContexte(regles, appareil);
  const adaptateur = new Adaptateur(regles, donneesCatalogue(), tout);
  const traiter = (e: Echantillon) => {
    if (e.correction) gestionnaire.corriger(e.correction, e.heure);
    return adaptateur.traiter(gestionnaire.traiter(acquerir(e)), e);
  };
  return { gestionnaire, adaptateur, traiter };
}

/** État de la frise (avec t) ou relevé des curseurs (sans t). */
const frise = (heure: string, modifs: Modifs = {}, options: Partial<Echantillon> = {}) =>
  etat(heure, { lieu: 'campus', bruitDb: 40, ...modifs }, { t: 0, ...options });
const curseurs = (heure: string, modifs: Modifs = {}) => etat(heure, { lieu: 'campus', bruitDb: 40, ...modifs });

const bus: Modifs = { lieu: { valeur: 'bus', source: 'gps' }, vitesseKmh: 25, bruitDb: 82 };
const desaccord: Modifs = {
  lieu: { valeur: 'campus', source: 'gps', confiance: 0.7, conflit: { source: 'wifi', valeur: 'maison' } },
};

describe('adaptation : configuration d’écran', () => {
  it('mode transport : une colonne, son coupé, Annuler possible', () => {
    const { traiter } = chaine();
    traiter(frise('08:41:30', bus));
    const { configuration: c } = traiter(frise('08:42:00', bus));
    expect(c).toMatchObject({
      mode: 'transport',
      son: false,
      miseEnPage: 'une-colonne',
      affichageSur: false,
      annulables: ['R1', 'R1b'],
      activiteRecommandee: 'flashcards-ch11',
    });
    expect(c.pourquoi).toMatchObject({ regle: 'R1', titre: 'En déplacement', alors: 'mode transport', initiative: 'systeme' });
  });

  it('mode soir, badge d’examen, séance courte', () => {
    const { traiter, adaptateur } = chaine();
    expect(traiter(frise('22:30:00', { lieu: 'maison', prochainCours: null })).configuration.mode).toBe('soir');
    const j3 = chaine();
    expect(j3.traiter(frise('08:30:00', { examenJours: 3 })).configuration.badgeExamen).toBe('J-3');
    const c = chaine();
    c.traiter(frise('12:10:00', { tempsDisponibleMin: 15 }));
    expect(c.adaptateur.signaler('appui-peu-de-temps').configuration).toMatchObject({ seanceCourte: true, annulables: ['R4'] });
    expect(adaptateur.etape?.configuration.mode).toBe('soir');
  });

  it('terminal PC : deux colonnes, sans règle', () => {
    const pc = chaine({ terminal: 'pc', largeur: 1440, hauteur: 900 });
    const { configuration: c } = pc.traiter(frise('14:00:00', { tempsDisponibleMin: 120, prochainCours: '16:00' }));
    expect(c.miseEnPage).toBe('deux-colonnes');
    expect(c.terminal).toBe('pc');
    expect(c.pourquoi).toMatchObject({ regle: null, titre: 'Classement par défaut' });
  });

  it('ordinateur dans le train : mode transport (mêmes règles, annales exclues) en deux colonnes', () => {
    const pc = chaine({ terminal: 'pc', largeur: 1440, hauteur: 900 });
    pc.traiter(frise('08:41:30', bus));
    const { configuration: c, decision } = pc.traiter(frise('08:42:00', bus));
    expect(c).toMatchObject({ mode: 'transport', son: false, miseEnPage: 'deux-colonnes', terminal: 'pc' });
    expect(c.pourquoi).toMatchObject({ regle: 'R1', alors: 'mode transport' });
    expect(decision.classement.find((a) => a.activiteId === 'annales-2025')!.exclue).toBe(true);
    expect(decision.recommandee).toBe('flashcards-ch11');
  });

  it('hors ligne : contrainte gardée même en affichage sûr', () => {
    const { traiter } = chaine();
    traiter(frise('08:47:00'));
    traiter(frise('08:48:00', { reseau: 'aucun' }));
    const { configuration: c } = traiter(frise('08:49:00', { reseau: 'aucun', ...desaccord }));
    expect(c).toMatchObject({ affichageSur: true, horsLigne: true, mode: 'standard', son: false });
  });
});

describe('adaptation : proposition R2 (initiative mixte)', () => {
  it('demande une pause avec un message, puis la reprise après « Activer »', () => {
    const { traiter, adaptateur } = chaine();
    const propose = traiter(frise('08:45:00', { batterie: 19 }));
    expect(propose.pause).toBe('Pause sur R2 : en attente de la réponse de l’étudiant (Activer ou Plus tard).');
    expect(propose.configuration.proposition).toMatchObject({
      type: 'economie',
      titre: 'Activer le mode économie ?',
      message: "Votre téléphone n'est pas en charge et il vous reste environ 45 minutes.",
      accepter: 'Activer',
      refuser: 'Plus tard',
    });
    const active = adaptateur.repondre('economie', true);
    expect(active.reprendre).toBe(true);
    expect(active.pause).toBeNull();
    expect(active.configuration).toMatchObject({ economie: true, son: false, proposition: null });
  });

  it('« Plus tard » : pas d’économie, et pas de nouvelle question tant que R2 reste active', () => {
    const { traiter, adaptateur } = chaine();
    traiter(frise('08:45:00', { batterie: 19 }));
    expect(adaptateur.repondre('economie', false).configuration.economie).toBe(false);
    const ensuite = traiter(frise('08:46:00', { batterie: 18 }));
    expect(ensuite.configuration.proposition).toBeNull();
    expect(ensuite.pause).toBeNull();
    expect(ensuite.configuration.pourquoi.regle).toBeNull();
  });

  it('l’économie s’arrête avec R2 (téléphone branché) ; une nouvelle baisse repose la question', () => {
    const { traiter, adaptateur } = chaine();
    traiter(frise('08:45:00', { batterie: 19 }));
    adaptateur.repondre('economie', true);
    expect(traiter(frise('08:46:00', { batterie: 19, enCharge: true })).configuration.economie).toBe(false);
    expect(traiter(frise('08:50:00', { batterie: 19 })).configuration.proposition?.type).toBe('economie');
  });

  it('sans réponse, la question expire à l’état suivant de la frise, pas sur un relevé des curseurs', () => {
    const viaCurseurs = chaine();
    viaCurseurs.traiter(curseurs('08:45:00', { batterie: 19 }));
    const toujours = viaCurseurs.traiter(curseurs('08:45:01', { batterie: 19 }));
    expect(toujours.configuration.proposition?.type).toBe('economie');
    expect(toujours.pause).toBeNull();

    const viaFrise = chaine();
    viaFrise.traiter(frise('08:45:00', { batterie: 19 }));
    const expire = viaFrise.traiter(frise('08:48:00', { batterie: 19 }));
    expect(expire.configuration.proposition).toBeNull();
    expect(expire.reprendre).toBe(true);
  });

  it('applique la réponse écrite dans le scénario au même instant (pas de pause)', () => {
    const { traiter } = chaine();
    const e = traiter(
      frise('08:45:00', { batterie: 19 }, { actions: [{ type: 'repondre', proposition: 'economie', accepte: true }] }),
    );
    expect(e.pause).toBeNull();
    expect(e.reprendre).toBe(false);
    expect(e.configuration.economie).toBe(true);
  });

  it('refuse une réponse à une proposition absente', () => {
    const { traiter, adaptateur } = chaine();
    traiter(frise('12:10:00'));
    expect(() => adaptateur.repondre('economie', true)).toThrow('Aucune proposition « economie » en attente.');
    expect(() => adaptateur.repondre('confirmation-lieu', false)).toThrow('Aucune proposition « confirmation-lieu » affichée.');
  });
});

describe('adaptation : R6 et confirmations', () => {
  it('R6 propose la reprise ; la réponse ferme la proposition', () => {
    const { traiter, adaptateur } = chaine();
    const e = traiter(frise('08:58:00', { prochainCours: '09:00' }));
    expect(e.configuration.proposition).toMatchObject({
      type: 'reprise',
      accepter: 'Me le rappeler plus tard',
      refuser: 'Continuer encore 2 min',
      bloquante: false,
    });
    expect(e.pause).toBeNull();
    expect(adaptateur.repondre('reprise', false).configuration.proposition).toBeNull();
  });

  it('« Où êtes-vous ? » nomme les deux sources en désaccord', () => {
    const { traiter } = chaine();
    expect(traiter(frise('08:53:00', desaccord)).configuration.proposition?.message).toBe(
      'Le GPS indique le campus, mais le Wi-Fi indique la maison. Plutôt que de deviner, on vous demande.',
    );
  });

  it('« Ignorer et garder l’affichage sûr » masque la question tant que le contexte reste incertain', () => {
    const { traiter, adaptateur } = chaine();
    expect(traiter(frise('08:53:00', desaccord)).configuration.proposition?.type).toBe('confirmation-lieu');
    expect(() => adaptateur.repondre('confirmation-lieu', true)).toThrow('Pour confirmer');
    const ignoree = adaptateur.repondre('confirmation-lieu', false);
    expect(ignoree.configuration).toMatchObject({ proposition: null, affichageSur: true });
    expect(traiter(frise('08:54:00', desaccord)).configuration.proposition).toBeNull();
    traiter(frise('08:55:00'));
    expect(traiter(frise('08:56:00', desaccord)).configuration.proposition?.type).toBe('confirmation-lieu');
  });

  it('la correction de l’étudiant, au même instant, lève l’affichage sûr sans rejouer les gestes', () => {
    const { traiter, adaptateur, gestionnaire } = chaine();
    const e = frise('08:53:00', { ...desaccord, examenJours: 3 });
    traiter(e);
    gestionnaire.corriger({ lieu: 'campus' }, e.heure);
    const corrige = adaptateur.retraiter(gestionnaire.traiter(acquerir(e)));
    expect(corrige.configuration).toMatchObject({ affichageSur: false, proposition: null, badgeExamen: 'J-3' });
    expect(corrige.decision.declenchees).toEqual(['R5']);
  });
});

describe('adaptation : Annuler', () => {
  it('Annuler le mode transport revient au standard jusqu’à la fin de R1', () => {
    const { traiter, adaptateur } = chaine();
    traiter(frise('08:41:30', bus));
    traiter(frise('08:42:00', bus));
    const annule = adaptateur.annuler('R1');
    // Le son reste coupé : R1b (bruit) est une autre règle.
    expect(annule.configuration).toMatchObject({ mode: 'standard', son: false, annulables: ['R1b'] });
    expect(annule.decision.annulees).toEqual(['R1']);
    expect(traiter(frise('08:45:00', bus)).configuration.mode).toBe('standard');
    traiter(frise('08:46:00', { ...bus, vitesseKmh: 2 }));
    expect(traiter(frise('08:48:00', { ...bus, vitesseKmh: 2 })).decision.terminees).toEqual(['R1']);
    traiter(frise('09:10:00', bus));
    expect(traiter(frise('09:10:30', bus)).configuration.mode).toBe('transport');
  });

  it('refuse d’annuler une adaptation qui ne s’annule pas (hors ligne) ou absente', () => {
    const { traiter, adaptateur } = chaine();
    traiter(frise('08:47:00'));
    traiter(frise('08:48:00', { reseau: 'aucun' }));
    expect(() => adaptateur.annuler('R3')).toThrow('Rien à annuler');
    expect(() => adaptateur.annuler('R1')).toThrow('Rien à annuler');
  });

  it('« Pourquoi ? » ne montre pas R2 refusée : il explique l’adaptation visible', () => {
    const { traiter, adaptateur } = chaine();
    traiter(frise('08:30:00', { examenJours: 3 }));
    traiter(frise('08:45:00', { examenJours: 3, batterie: 19 }));
    expect(adaptateur.etape?.configuration.pourquoi.regle).toBe('R2');
    expect(adaptateur.repondre('economie', false).configuration.pourquoi.regle).toBe('R5');
  });
});
