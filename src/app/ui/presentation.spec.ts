import s1Json from '../../../public/data/scenarios/scenario_s1_trajet.json';
import s4Json from '../../../public/data/scenarios/scenario_s4_erreurs.json';

import matieresJson from '../../../public/data/contenus/matieres.json';
import catalogueReseaux from '../../../public/data/contenus/reseaux/activites.json';

import { donneesCatalogue, donneesRegles, etat, scenarioDe } from '../../testing/fabriques';
import { matiereEnCours } from '../context/sources/matieres';
import { rejouerScenario } from '../engine/verification';
import { CatalogueActivites, EtapeAssistant, ListeMatieres, Scenario } from '../modele';
import {
  activitesEcran,
  confiance,
  debutDuMode,
  pauseConseillee,
  texteVerrou,
  echeanceExamen,
  examenDe,
  interdictionAudio,
  libelleAnnuler,
  ligneTransport,
  progression,
  presenterMatieres,
  pucesContexte,
  questionPourquoi,
  sousTitre,
  titreCourt,
} from './presentation';

describe('données d’affichage des écrans de l’étudiant', () => {
  const pas = rejouerScenario(s1Json as unknown as Scenario, donneesRegles(), donneesCatalogue(), {
    reponses: { economie: true },
  });
  const a = (heure: string): EtapeAssistant => pas.find((p) => p.echantillon.heure.startsWith(heure))!.etape;

  it('titres courts et sous-titres', () => {
    expect(titreCourt('QCM ciblé · points faibles')).toBe('QCM ciblé');
    expect(titreCourt('Annales 2025 — partie 1')).toBe('Annales 2025');
    expect(sousTitre('Flashcards · adaptation dynamique')).toBe('adaptation dynamique');
    expect(confiance(0.42)).toBe('0,42');
  });

  it('progression moyenne des chapitres : 57 %', () => {
    expect(progression(donneesCatalogue())).toBe(57);
    expect(progression(null)).toBe(0);
  });

  it('08:30 : puces Maison, 35 dB, Wi-Fi, 22 %', () => {
    expect(pucesContexte(a('08:30').contexte).map((p) => p.texte)).toEqual(['Maison', '35 dB', 'Wi-Fi', '22 %']);
    expect(pucesContexte(a('08:30').contexte)[0].icone).toBe('maison');
  });

  it('08:42 : ligne du mode transport et activités (recommandée, alternative, points)', () => {
    expect(ligneTransport(a('08:42').contexte)).toBe('EN TRANSPORT · 25 KM/H · 82 dB · 4G · 20 %');
    const x = activitesEcran(a('08:42'), donneesCatalogue());
    expect(x.recommandee?.titre).toBe('Flashcards · adaptation dynamique');
    expect(x.recommandee?.contenu).toBe('10 cartes');
    expect(x.recommandee?.detail).toBe('Ch. 11 · 10 cartes');
    expect(x.recommandee?.points).toBe('R1 +40 · R1b +20 · mobile +20');
    expect(x.alternative?.titreCourt).toBe('QCM rapide');
    expect(x.classement).toHaveLength(5);
    expect(x.autres.map((y) => y.id)).not.toContain(x.recommandee?.id);
  });

  it('son interdit (lecture à voix haute) : bruit fort, bruit inconnu, économie ; permis à la maison et dans la rue', () => {
    expect(interdictionAudio(a('08:30'))).toBeNull();
    expect(interdictionAudio(a('08:38'))).toBeNull();
    expect(interdictionAudio(a('08:42'))).toBe('bruit trop fort (82 dB)');
    const s4 = rejouerScenario(s4Json as unknown as Scenario, donneesRegles(), donneesCatalogue());
    expect(interdictionAudio(s4[2].etape)).toBe("bruit inconnu : pas d'audio par sécurité");
    expect(interdictionAudio(s4[4].etape)).toBeNull();
    // Économie acceptée à 08:45, au calme à 08:58 : l'audio reste masqué tant que R2 dure.
    expect(interdictionAudio(a('08:58'))).toBe('mode économie : audio masqué');
  });

  it('08:48 : les activités en ligne sont marquées « hors ligne » (hachurées)', () => {
    const x = activitesEcran(a('08:48'), donneesCatalogue());
    expect(x.classement.filter((y) => y.horsLigne).map((y) => y.id)).toEqual(['annales-2025', 'audio-ch8']);
    expect(x.classement.find((y) => y.id === 'audio-ch8')?.raisons).toContain('hors ligne');
  });
});

describe('matières de /app : accueil et Activités', () => {
  const liste = (matieresJson as ListeMatieres).matieres;
  const suivies = (...ids: string[]) => ids.map((id) => liste.find((m) => m.id === id)!);
  const lundi = new Date(2026, 11, 7, 8, 30);

  it('« Examen de réseaux dans », « Examen d’informatique pervasive dans »', () => {
    expect(examenDe('Réseaux')).toBe('de réseaux');
    expect(examenDe('Informatique pervasive')).toBe('d’informatique pervasive');
    expect(examenDe('Théorie des graphes')).toBe('de théorie des graphes');
    expect(examenDe('Modélisation probabiliste')).toBe('de modélisation probabiliste');
  });

  it('échéance de chaque matière : J-n, aujourd’hui, passé, pas de date (même à plus de 400 jours)', () => {
    expect(echeanceExamen('2026-12-10', lundi)).toBe('J-3');
    expect(echeanceExamen('2026-12-07', lundi)).toBe('examen aujourd’hui');
    expect(echeanceExamen('2026-12-01', lundi)).toBe('examen passé');
    expect(echeanceExamen(undefined, lundi)).toBe('pas de date');
    expect(echeanceExamen('2028-06-01', lundi)).toBe('J-542');
  });

  it('R5 suit l’examen le plus proche, et l’accueil dit pourquoi cette matière', () => {
    const profil = { matieres: ['pervasive', 'reseaux', 'graphes'], examens: { pervasive: '2026-12-18', reseaux: '2026-12-10' } };
    const proche = presenterMatieres(matiereEnCours(profil, null, lundi), suivies(...profil.matieres), profil.examens, lundi);
    expect(proche).toEqual({
      courante: 'reseaux',
      nom: 'Réseaux',
      code: 'RX',
      motif: 'examen le plus proche de vos 3 matières',
      choisie: false,
      suivies: [
        { id: 'pervasive', nom: 'Informatique pervasive', code: 'IP', echeance: 'J-11' },
        { id: 'reseaux', nom: 'Réseaux', code: 'RX', echeance: 'J-3' },
        { id: 'graphes', nom: 'Théorie des graphes', code: 'TG', echeance: 'pas de date' },
      ],
      masquees: [],
    });
    const choisie = presenterMatieres(matiereEnCours(profil, 'graphes', lundi), suivies(...profil.matieres), profil.examens, lundi);
    expect([choisie.courante, choisie.motif, choisie.choisie]).toEqual(['graphes', 'choisie dans Activités', true]);
    const sansDate = presenterMatieres(matiereEnCours({ ...profil, examens: {} }, null, lundi), suivies(...profil.matieres), {}, lundi);
    expect([sansDate.courante, sansDate.motif]).toEqual(['pervasive', 'aucune date d’examen : la première de vos matières']);
    const seule = presenterMatieres(matiereEnCours({ matieres: ['reseaux'], examens: {} }, null, lundi), suivies('reseaux'), {}, lundi);
    expect(seule.motif).toBeNull();
  });

  it('hors ligne : seules les matières disponibles sont proposées ; une matière non téléchargée est remplacée, l’accueil le dit', () => {
    const profil = { matieres: ['pervasive', 'reseaux', 'graphes'], examens: { pervasive: '2026-12-18', reseaux: '2026-12-10' } };
    const enCours = matiereEnCours(profil, null, lundi, new Set(['reseaux']));
    const x = presenterMatieres(enCours, suivies(...profil.matieres), profil.examens, lundi, new Set(['pervasive', 'graphes']));
    expect(x.courante).toBe('pervasive');
    expect(x.motif).toBe('Réseaux n’est pas téléchargée : en attendant le réseau');
    expect(x.suivies.map((m) => m.id)).toEqual(['pervasive', 'graphes']);
    expect(x.masquees).toEqual(['Réseaux']);
    // La matière en cours reste proposée, même si elle n'est pas téléchargée (ses contenus sont déjà lus).
    const enLigne = matiereEnCours(profil, null, lundi);
    expect(presenterMatieres(enLigne, suivies(...profil.matieres), profil.examens, lundi, new Set(['pervasive'])).suivies.map((m) => m.id)).toEqual([
      'pervasive',
      'reseaux',
    ]);
  });

  it('R5 dans un catalogue sans annales : le QCM est en tête, Annuler et Pourquoi le disent', () => {
    const complet = catalogueReseaux as CatalogueActivites;
    const reseaux: CatalogueActivites = { ...complet, activites: complet.activites.filter((a) => a.type !== 'annales') };
    expect(libelleAnnuler('annales-en-tete', complet)).toBe('Ne plus mettre les annales en tête');
    expect(libelleAnnuler('annales-en-tete', donneesCatalogue())).toBe('Ne plus mettre les annales en tête');
    expect(libelleAnnuler('annales-en-tete', reseaux)).toBe('Ne plus mettre le QCM en tête');
    expect(questionPourquoi('annales-en-tete', donneesCatalogue())).toBe('Pourquoi les annales en tête ?');
    expect(questionPourquoi('annales-en-tete', reseaux)).toBe('Pourquoi le QCM en tête ?');
    expect(libelleAnnuler('mode-transport', reseaux)).toBe('Affichage standard');
  });
});

describe('mode soir et contexte fixé : textes calculés', () => {
  it('pause conseillée toutes les 25 min depuis le début du mode soir, passage de minuit compris', () => {
    expect(pauseConseillee('22:00:00', '22:00:00')).toBe('22:25');
    expect(pauseConseillee('22:00:00', '22:10:00')).toBe('22:25');
    expect(pauseConseillee('22:00:00', '22:25:00')).toBe('22:25');
    expect(pauseConseillee('22:00:00', '22:30:00')).toBe('22:50');
    expect(pauseConseillee('23:50:00', '00:20:00')).toBe('00:40');
  });

  it('début du mode : la plus ancienne étape d’une suite ininterrompue dans ce mode', () => {
    const pas = rejouerScenario(
      scenarioDe([
        etat('21:50:00', { lieu: 'maison', prochainCours: null }),
        etat('22:01:00', { lieu: 'maison', prochainCours: null }),
        etat('22:40:00', { lieu: 'maison', prochainCours: null }),
      ]),
      donneesRegles(),
      donneesCatalogue(),
    );
    expect(debutDuMode(pas, 'soir')).toBe('22:01:00');
    expect(debutDuMode(pas, 'standard')).toBeNull();
    expect(debutDuMode(pas.slice(0, 1), 'standard')).toBe('21:50:00');
  });

  it('puce « Contexte fixé par vous » : valeurs fixées et fin du verrouillage', () => {
    const ctx = (verrou: object | undefined, valeurs: object, etiquettes: string[] = []) =>
      ({ verrou, valeurs, etiquettes }) as never;
    expect(texteVerrou(ctx(undefined, {}))).toBeNull();
    expect(texteVerrou(ctx({ variables: ['lieu', 'bruitDb'], depuis: '08:42:00', jusqua: '08:52' }, { lieu: 'campus', bruitDb: 45 }))).toBe(
      'Campus · calme · jusqu’à 08:52',
    );
    expect(texteVerrou(ctx({ variables: ['bruitDb'], depuis: '08:42:00', jusqua: null }, { bruitDb: 70 }, ['Bruyant']))).toBe(
      'Bruyant · jusqu’à ce que vous changiez',
    );
  });
});
