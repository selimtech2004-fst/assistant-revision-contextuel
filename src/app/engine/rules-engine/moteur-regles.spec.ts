import { donneesCatalogue, donneesRegles, etat, Modifs } from '../../../testing/fabriques';
import { Appareil, ContexteInterprete, Echantillon, FichierRegles } from '../../modele';
import { acquerir } from '../../context/acquisition/acquisition';
import { GestionnaireContexte } from '../../context/context-manager/gestionnaire-contexte';
import { MoteurRegles } from './moteur-regles';
import { deduireEvenements } from './evenements';

const mobile: Appareil = { terminal: 'mobile', largeur: 390, hauteur: 844 };

/** Gestionnaire de contexte + moteur, alimentés relevé par relevé. */
function chaine(regles: FichierRegles = donneesRegles(), appareil: Appareil = mobile) {
  const gestionnaire = new GestionnaireContexte(regles, appareil);
  const moteur = new MoteurRegles(regles, donneesCatalogue());
  const contexte = (e: Echantillon): ContexteInterprete => {
    if (e.correction) gestionnaire.corriger(e.correction, e.heure);
    return gestionnaire.traiter(acquerir(e));
  };
  return { moteur, contexte, evaluer: (e: Echantillon) => moteur.evaluer(contexte(e)) };
}

const calme = (heure: string, modifs: Modifs = {}) => etat(heure, { lieu: 'campus', bruitDb: 40, ...modifs });
const bus: Modifs = { lieu: { valeur: 'bus', source: 'gps' }, vitesseKmh: 25, bruitDb: 82 };

describe('moteur de règles : déclenchement', () => {
  it('ne déclenche une règle qu’une fois (front montant), puis la garde active tant que ses conditions tiennent', () => {
    const { evaluer } = chaine();
    expect(evaluer(calme('08:45:00', { batterie: 19 })).declenchees).toEqual(['R2']);
    const ensuite = evaluer(calme('08:46:00', { batterie: 18 }));
    expect(ensuite.declenchees).toEqual([]);
    expect(ensuite.actives).toEqual(['R2']);
    expect(ensuite.traces.find((t) => t.regle === 'R2')).toMatchObject({ verdict: 'active', depuis: '08:45:00' });
    const fin = evaluer(calme('08:47:00', { batterie: 18, enCharge: true }));
    expect(fin.terminees).toEqual(['R2']);
    expect(fin.actives).toEqual([]);
  });

  it('exige l’événement de la règle : R4 attend la réponse à « Combien de temps avez-vous ? »', () => {
    const { moteur, contexte } = chaine();
    const ctx = contexte(calme('12:10:00', { tempsDisponibleMin: 15 }));
    const sans = moteur.evaluer(ctx);
    expect(sans.declenchees).toEqual([]);
    expect(sans.traces.find((t) => t.regle === 'R4')).toMatchObject({
      verdict: 'sans-evenement',
      motif: "conditions vraies, en attente de l'événement : réponse à « Combien de temps avez-vous ? »",
    });
    const avec = moteur.evaluer(ctx, { evenements: ['appui-peu-de-temps'] });
    expect(avec.declenchees).toEqual(['R4']);
    expect(avec.evenements).toContain('appui-peu-de-temps');
  });

  it('R5 ne se déclenche qu’à l’ouverture de l’accueil, pas quand l’examen se rapproche en cours de route', () => {
    const { evaluer } = chaine();
    expect(evaluer(calme('08:30:00', { examenJours: 4 })).evenements).toContain('ouverture-accueil');
    const plusTard = evaluer(calme('08:31:00', { examenJours: 3 }));
    expect(plusTard.evenements).not.toContain('ouverture-accueil');
    expect(plusTard.declenchees).toEqual([]);
  });

  it('ouvre l’accueil au premier contexte fiable si l’application démarre dans un contexte incertain', () => {
    const { evaluer } = chaine();
    const desaccord: Modifs = {
      examenJours: 3,
      lieu: { valeur: 'campus', source: 'gps', confiance: 0.7, conflit: { source: 'wifi', valeur: 'maison' } },
    };
    const incertain = evaluer(calme('08:53:00', desaccord));
    expect(incertain.bloquee).toBe(true);
    expect(incertain.evenements).not.toContain('ouverture-accueil');
    expect(incertain.traces.find((t) => t.regle === 'R5')!.verdict).toBe('gelee');
    const corrige = evaluer({ ...calme('08:54:00', desaccord), correction: { lieu: 'campus' } });
    expect(corrige.declenchees).toEqual(['R5']);
  });

  it('déduit « réseau modifié » d’un changement de réseau seulement', () => {
    const { contexte } = chaine();
    const a = contexte(calme('08:47:00'));
    const b = contexte(calme('08:48:00'));
    const c = contexte(calme('08:49:00', { reseau: 'aucun' }));
    expect(deduireEvenements(null, a)).toContain('reseau-modifie');
    expect(deduireEvenements(a, b)).not.toContain('reseau-modifie');
    expect(deduireEvenements(b, c)).toContain('reseau-modifie');
  });

  it('ne compte pas une valeur estimée comme une mise à jour du capteur', () => {
    const { contexte } = chaine();
    const avant = contexte(calme('08:47:00', bus));
    const tunnel = contexte(calme('08:48:00', { ...bus, vitesseKmh: { valeur: null, confiance: 0 } }));
    expect(tunnel.details.vitesseKmh.statut).toBe('estimee');
    expect(deduireEvenements(avant, tunnel)).not.toContain('vitesse-mise-a-jour');
  });

  it('suit l’état de R1 donné par le gestionnaire de contexte (durée de 30 s)', () => {
    const { evaluer } = chaine();
    const debut = evaluer(calme('08:41:30', bus));
    expect(debut.traces.find((t) => t.regle === 'R1')).toMatchObject({
      verdict: 'en-attente',
      motif: 'conditions vraies depuis 0 s sur 30 s',
    });
    const entree = evaluer(calme('08:42:00', bus));
    expect(entree.declenchees).toEqual(['R1']);
    expect(entree.traces.find((t) => t.regle === 'R1')!.motif).toBe('conditions vraies depuis 30 s');
    const feu = evaluer(calme('08:42:40', { ...bus, vitesseKmh: 3 }));
    expect(feu.traces.find((t) => t.regle === 'R1')!.motif).toBe(
      'maintenue : sortie si vitesse < 5 km/h pendant 2 min (depuis 0 s)',
    );
  });

  it('gèle tout sous le seuil de confiance : ni déclenchement, ni fin, ni poids appliqués', () => {
    const { evaluer } = chaine();
    evaluer(calme('08:45:00', { batterie: 19, examenJours: 3 }));
    const gele = evaluer(
      calme('08:46:00', {
        batterie: 19,
        examenJours: 3,
        enCharge: true,
        lieu: { valeur: 'campus', source: 'gps', confiance: 0.5 },
      }),
    );
    expect(gele.bloquee).toBe(true);
    expect(gele.terminees).toEqual([]);
    expect(gele.actives).toEqual(['R2', 'R5']);
    expect(gele.classement.find((s) => s.activiteId === 'annales-2025')!.score).toBe(0);
  });

  it('ignore une règle décochée et l’indique dans la trace', () => {
    const regles = donneesRegles();
    regles.regles.find((r) => r.id === 'R2')!.active = false;
    const d = chaine(regles).evaluer(calme('08:45:00', { batterie: 19 }));
    expect(d.declenchees).toEqual([]);
    expect(d.traces.find((t) => t.regle === 'R2')).toMatchObject({ verdict: 'desactivee' });
  });

  it('explique une règle inactive par sa première condition fausse', () => {
    const d = chaine().evaluer(calme('12:10:00'));
    expect(d.traces.find((t) => t.regle === 'R2')).toMatchObject({
      verdict: 'inactive',
      motif: 'batterie < 20 % : non (70 %)',
    });
    expect(d.traces.find((t) => t.regle === 'R7')!.conditions).toEqual([
      { texte: 'heure entre 22:00 et 06:00', variable: 'heure', valeur: '12:10:00', vraie: false },
      { texte: 'lieu = maison', variable: 'lieu', valeur: 'campus', vraie: false },
    ]);
  });
});

describe('moteur de règles : Annuler et réévaluation du même instant', () => {
  it('retire l’effet d’une règle annulée jusqu’à sa fin, puis la laisse se redéclencher', () => {
    const { moteur, contexte } = chaine();
    moteur.evaluer(contexte(calme('08:45:00', { examenJours: 3 })));
    expect(moteur.annuler('R5')).toBe(true);
    const annulee = moteur.evaluer(contexte(calme('08:46:00', { examenJours: 3 })));
    expect(annulee.actives).toEqual([]);
    expect(annulee.annulees).toEqual(['R5']);
    expect(annulee.traces.find((t) => t.regle === 'R5')!.verdict).toBe('annulee');
    expect(annulee.classement.find((s) => s.activiteId === 'annales-2025')!.score).toBe(0);

    const fin = moteur.evaluer(contexte(calme('08:47:00', { examenJours: 5 })));
    expect(fin.terminees).toEqual(['R5']);
    expect(fin.annulees).toEqual([]);
  });

  it('refuse d’annuler une règle inactive ou inconnue', () => {
    const { moteur, contexte } = chaine();
    moteur.evaluer(contexte(calme('12:10:00')));
    expect(moteur.annuler('R1')).toBe(false);
    expect(() => moteur.annuler('R99')).toThrow('Règle inconnue');
  });

  it('réévalue le même instant depuis l’état précédent : pas de double déclenchement', () => {
    const { moteur, contexte } = chaine();
    const ctx = contexte(calme('08:45:00', { batterie: 19 }));
    expect(moteur.evaluer(ctx).declenchees).toEqual(['R2']);
    expect(moteur.evaluer(ctx).declenchees).toEqual(['R2']);
    expect(moteur.evaluer(contexte(calme('08:46:00', { batterie: 19 }))).declenchees).toEqual([]);
  });

  it('repart de zéro si l’horloge recule (nouveau scénario)', () => {
    const { moteur, contexte } = chaine();
    moteur.evaluer(contexte(calme('08:45:00', { batterie: 19 })));
    const d = moteur.evaluer(contexte(calme('08:00:00', { batterie: 19 })));
    expect(d.declenchees).toEqual(['R2']);
  });
});

describe('moteur de règles : scores et exclusions', () => {
  it('additionne les poids des règles et le bonus du terminal, avec le détail', () => {
    const { evaluer } = chaine();
    evaluer(calme('08:41:30', { ...bus, examenJours: 3 }));
    const d = evaluer(calme('08:42:00', { ...bus, examenJours: 3 }));
    const flash = d.classement.find((s) => s.activiteId === 'flashcards-ch11')!;
    expect(flash.details).toEqual([
      { origine: 'R1', libelle: 'En déplacement', nature: 'regle', points: 40 },
      { origine: 'R1b', libelle: 'Lieu bruyant', nature: 'regle', points: 20 },
      { origine: 'mobile', libelle: 'mobile', nature: 'terminal', points: 20 },
    ]);
    expect(flash.score).toBe(80);
    expect(d.recommandee).toBe('flashcards-ch11');
    // Annales exclues par R1 (rien à rédiger en route) : le QCM (R5) est l'alternative.
    expect(d.alternative).toBe('qcm-points-faibles');
  });

  it('propose la version courte en mode transport et quand la version complète ne tient pas', () => {
    const { evaluer } = chaine();
    const long = evaluer(calme('12:10:00', { tempsDisponibleMin: 120 }));
    expect(long.classement.find((s) => s.activiteId === 'annales-2025')).toMatchObject({ version: 'complete', dureeMin: 90 });
    const court = evaluer(calme('12:11:00', { tempsDisponibleMin: 30 }));
    expect(court.classement.find((s) => s.activiteId === 'annales-2025')).toMatchObject({
      version: 'courte',
      dureeMin: 20,
      titre: 'Annales 2025 — partie 1',
    });
    expect(court.classement.find((s) => s.activiteId === 'qcm-points-faibles')!.version).toBe('complete');
  });

  it('exclut sur la version la plus courte : 20 min tiennent dans 20 min, pas dans 19', () => {
    const { evaluer } = chaine();
    expect(evaluer(calme('12:10:00', { tempsDisponibleMin: 20 })).classement.find((s) => s.activiteId === 'annales-2025')!.exclue).toBe(false);
    const juste = evaluer(calme('12:11:00', { tempsDisponibleMin: 19 })).classement.find((s) => s.activiteId === 'annales-2025')!;
    expect(juste.raisonsExclusion).toEqual(['20 min > 19 min']);
  });

  it('cumule les raisons d’exclusion et range les exclues à la fin, dans l’ordre du catalogue', () => {
    const d = chaine().evaluer(calme('12:10:00', { reseau: 'aucun', bruitDb: 80, tempsDisponibleMin: 10 }));
    expect(d.classement.find((s) => s.activiteId === 'audio-ch8')!.raisonsExclusion).toEqual([
      'hors ligne',
      'bruit trop fort (80 dB)',
      '12 min > 10 min',
    ]);
    expect(d.classement.filter((s) => s.exclue).map((s) => s.activiteId)).toEqual([
      'annales-2025',
      'audio-ch8',
    ]);
  });

  it('retire l’audio si l’étudiant l’a désactivé ou si le mode économie est accepté', () => {
    const regles = donneesRegles();
    const ctx = chaine(regles).contexte(calme('12:10:00'));
    const sansAudio = new MoteurRegles(regles, donneesCatalogue(), { audio: false, animations: true }).evaluer(ctx);
    expect(sansAudio.classement.find((s) => s.activiteId === 'audio-ch8')!.raisonsExclusion).toEqual([
      'audio désactivé dans les préférences',
    ]);
    const eco = new MoteurRegles(regles, donneesCatalogue()).evaluer(ctx, { economie: true });
    expect(eco.classement.find((s) => s.activiteId === 'audio-ch8')!.raisonsExclusion).toEqual([
      'mode économie : audio masqué',
    ]);
  });

  it('ne recommande rien si tout est exclu', () => {
    const d = chaine().evaluer(calme('12:10:00', { tempsDisponibleMin: 2 }));
    expect(d.recommandee).toBeNull();
    expect(d.alternative).toBeNull();
  });

  it('ajoute le bonus de la préférence du profil (/app) : visuel aux flashcards, texte aux résumés', () => {
    const regles = donneesRegles();
    const ctx = chaine(regles).contexte(calme('12:10:00'));
    const score = (style: 'visuel' | 'texte' | undefined, id: string) =>
      new MoteurRegles(regles, donneesCatalogue(), { audio: true, animations: true, style })
        .evaluer(ctx)
        .classement.find((s) => s.activiteId === id)!;
    expect(score('visuel', 'flashcards-ch11').details).toEqual([
      { origine: 'mobile', libelle: 'mobile', nature: 'terminal', points: 20 },
      { origine: 'visuel', libelle: 'préférence visuel', nature: 'preference', points: 10 },
    ]);
    expect(score('texte', 'resume-express-ch11')).toMatchObject({ score: 10, soutenue: false });
    expect(score('texte', 'flashcards-ch11').score).toBe(20);
    expect(score(undefined, 'resume-express-ch11').score).toBe(0);
  });

  it('sur PC, le bonus va aux annales', () => {
    const pc: Appareil = { terminal: 'pc', largeur: 1440, hauteur: 900 };
    const d = chaine(donneesRegles(), pc).evaluer(calme('14:00:00', { tempsDisponibleMin: 120, prochainCours: '16:00' }));
    expect(d.classement[0]).toMatchObject({ activiteId: 'annales-2025', score: 20, soutenue: false });
  });

  it('sur PC, « Ne plus mettre les annales en tête » (Annuler R5) : annales et QCM passent après, malgré le bonus du terminal', () => {
    const pc: Appareil = { terminal: 'pc', largeur: 1440, hauteur: 900 };
    const { moteur, evaluer } = chaine(donneesRegles(), pc);
    const libre = { tempsDisponibleMin: 120, prochainCours: '16:00', examenJours: 1 };
    const avant = evaluer(calme('14:00:00', libre));
    expect(avant.recommandee).toBe('annales-2025');
    expect(avant.classement[0].score).toBe(50);

    expect(moteur.annuler('R5')).toBe(true);
    const apres = evaluer(calme('14:01:00', libre));
    // Sans R5, les annales gardent 20 (pc) contre 0 aux autres : sans l'écart, elles resteraient en tête.
    expect(apres.recommandee).toBe('flashcards-ch11');
    expect(apres.classement.map((s) => s.activiteId)).toEqual([
      'flashcards-ch11',
      'audio-ch8',
      'resume-express-ch11',
      'annales-2025',
      'qcm-points-faibles',
    ]);
    expect(apres.classement.find((s) => s.activiteId === 'annales-2025')).toMatchObject({ score: 20, ecarteePar: 'R5' });
    expect(apres.classement.find((s) => s.activiteId === 'flashcards-ch11')!.ecarteePar).toBeUndefined();

    // Fin de R5 (examen plus loin) : l'écart tombe, le bonus du terminal remet les annales en tête.
    const fin = evaluer(calme('14:02:00', { ...libre, examenJours: 5 }));
    expect(fin.terminees).toEqual(['R5']);
    expect(fin.recommandee).toBe('annales-2025');
    expect(fin.classement.some((s) => s.ecarteePar)).toBe(false);
  });

  it('Annuler une règle qui ne met rien en tête (R1, transport) ne fait pas passer ses activités après les autres', () => {
    const { moteur, evaluer } = chaine();
    evaluer(etat('08:41:30', { lieu: { valeur: 'bus', source: 'gps' }, vitesseKmh: 25, bruitDb: 40 }));
    const dansLeBus = evaluer(etat('08:42:00', { lieu: { valeur: 'bus', source: 'gps' }, vitesseKmh: 25, bruitDb: 40 }));
    expect(dansLeBus.actives).toContain('R1');
    expect(moteur.annuler('R1')).toBe(true);
    const d = evaluer(etat('08:42:30', { lieu: { valeur: 'bus', source: 'gps' }, vitesseKmh: 25, bruitDb: 40 }));
    expect(d.classement.some((s) => s.ecarteePar)).toBe(false);
    expect(d.recommandee).toBe('flashcards-ch11');
  });
});
