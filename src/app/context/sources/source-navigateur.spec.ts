import { TestBed } from '@angular/core/testing';

import { FauxNavigateur, POSITION_CAMPUS, POSITION_MAISON } from '../../../testing/faux-navigateur';
import { Echantillon } from '../../modele';
import { Localisation } from './localisation';
import { Depot } from '../../donnees/depot';
import { ANCIENNES_CLES } from '../../donnees/initialisation';
import { NAVIGATEUR } from './navigateur';
import { ProfilEtudiant } from './profil-etudiant';
import { EvenementSource } from './source';
import { CLE_CAPTEURS, SourceNavigateur } from './source-navigateur';
import { STOCKAGE, stockageMemoire } from './stockage';

describe('source de contexte « navigateur » (/app)', () => {
  let faux: FauxNavigateur;
  let stockage: ReturnType<typeof stockageMemoire>;
  let source: SourceNavigateur;
  let recus: EvenementSource[];

  const creer = () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: NAVIGATEUR, useValue: faux },
        { provide: STOCKAGE, useValue: stockage },
      ],
    });
    source = TestBed.inject(SourceNavigateur);
    source.abonner((e) => recus.push(e));
  };
  const releves = () => recus.filter((e) => e.type === 'echantillon').map((e) => (e as { echantillon: Echantillon }).echantillon);
  const dernier = () => releves().at(-1)!;

  beforeEach(() => {
    faux = new FauxNavigateur();
    stockage = stockageMemoire();
    recus = [];
    creer();
  });

  afterEach(() => {
    source.arreter();
    vi.useRealTimers();
  });

  it('démarre : réinitialisation (terminal réel, préférence du profil) puis relevé ; la batterie suit dès qu’elle est lue', async () => {
    void TestBed.inject(ProfilEtudiant).enregistrer({ nom: 'Selim', photo: null, prochainCours: '09:00', matieres: ['pervasive'], examens: {}, style: 'texte' });
    source.demarrer();
    expect(recus[0]).toEqual({
      type: 'reinitialisation',
      appareil: { terminal: 'mobile', largeur: 390, hauteur: 844 },
      preferences: { audio: true, animations: true, style: 'texte' },
    });
    expect(dernier()).toMatchObject({ heure: '08:30:00', libelle: 'Navigateur' });
    expect(dernier().plateforme.reseau.valeur).toBe('wifi');
    expect(dernier().utilisateur.tempsDisponibleMin.valeur).toBe(30);
    expect(dernier().environnement.lieu.valeur).toBe('maison');
    expect(dernier().plateforme.batterie.valeur).toBeNull();
    await vi.waitFor(() => expect(dernier().plateforme.batterie.valeur).toBe(80));
    expect(source.actif()).toBe(true);
  });

  it('envoie un relevé chaque seconde, à l’heure réelle', () => {
    vi.useFakeTimers();
    source.demarrer();
    const avant = releves().length;
    faux.avancer(1);
    vi.advanceTimersByTime(SourceNavigateur.PERIODE_MS);
    expect(SourceNavigateur.PERIODE_MS).toBe(1000);
    expect(releves()).toHaveLength(avant + 1);
    expect(dernier().heure).toBe('08:30:01');
  });

  it('panneau : lieu, bruit et vitesse partent aussitôt et sont gardés dans le navigateur', () => {
    source.demarrer();
    source.regler({ lieu: 'bus', bruitDb: 82, vitesseKmh: 25 });
    expect(dernier().environnement).toEqual({
      lieu: { valeur: 'bus', source: 'gps', confiance: 0.9 },
      bruitDb: { valeur: 82, source: 'micro', confiance: 0.9 },
      vitesseKmh: { valeur: 25, source: 'gps', confiance: 0.9 },
    });
    expect(JSON.parse(stockage.contenu.get(CLE_CAPTEURS)!).valeurs).toMatchObject({ lieu: 'bus', bruitDb: 82, vitesseKmh: 25 });
    source.arreter();
    TestBed.resetTestingModule();
    creer();
    expect(source.reglages().valeurs).toMatchObject({ lieu: 'bus', bruitDb: 82, vitesseKmh: 25 });
  });

  it('réseau perdu puis retrouvé : un relevé immédiat à chaque fois', () => {
    source.demarrer();
    faux.connecte = false;
    faux.changer('reseau');
    expect(dernier().plateforme.reseau.valeur).toBe('aucun');
    faux.connecte = true;
    faux.changer('reseau');
    expect(dernier().plateforme.reseau.valeur).toBe('wifi');
  });

  it('« Réessayer » : hors ligne pour le navigateur, aucune requête ; en ligne, le serveur est vraiment interrogé', async () => {
    source.demarrer();
    faux.connecte = false;
    await source.verifierConnexion();
    expect(faux.verifications).toBe(0);
    expect(source.verification()).toEqual({ enCours: false, resultat: 'hors-ligne', heure: '08:30' });

    faux.connecte = true;
    faux.serveurRepond = false;
    await source.verifierConnexion();
    expect(faux.verifications).toBe(1);
    expect(dernier().plateforme.reseau.valeur).toBe('aucun');

    faux.serveurRepond = true;
    faux.avancer(60);
    const promesse = source.verifierConnexion();
    expect(source.verification().enCours).toBe(true);
    await promesse;
    expect(source.verification()).toEqual({ enCours: false, resultat: 'en-ligne', heure: '08:31' });
    expect(dernier().plateforme.reseau.valeur).toBe('wifi');
  });

  it('redimensionner ne réinitialise que si le terminal change (téléphone → ordinateur)', () => {
    source.demarrer();
    const reinit = () => recus.filter((e) => e.type === 'reinitialisation').length;
    faux.ecranCourant = { largeur: 414, hauteur: 896, tactile: true };
    faux.changer('ecran');
    expect(reinit()).toBe(1);
    expect(source.appareil()?.largeur).toBe(414);
    faux.ecranCourant = { largeur: 1440, hauteur: 900, tactile: false };
    faux.changer('ecran');
    expect(reinit()).toBe(2);
    expect(recus.filter((e) => e.type === 'reinitialisation').at(-1)).toMatchObject({ appareil: { terminal: 'pc' } });
  });

  it('garde la réponse de l’étudiant (« Où êtes-vous ? ») sans envoyer de relevé', () => {
    source.demarrer();
    const avant = releves().length;
    source.retenirCorrection({ lieu: 'bibliotheque', bruitDb: 45 });
    expect(releves()).toHaveLength(avant);
    expect(source.reglages().valeurs).toMatchObject({ lieu: 'bibliotheque', bruitDb: 45, vitesseKmh: 0 });
  });

  it('arrêtée, elle se désabonne du navigateur et n’envoie plus rien', () => {
    vi.useFakeTimers();
    source.demarrer();
    expect(faux.abonnes).toBe(1);
    source.arreter();
    const avant = recus.length;
    vi.advanceTimersByTime(20_000);
    source.regler({ bruitDb: 70 });
    expect(recus).toHaveLength(avant);
    expect(faux.abonnes).toBe(0);
    expect(source.actif()).toBe(false);
  });
});

describe('source « navigateur » : Mes lieux et position', () => {
  let faux: FauxNavigateur;
  let source: SourceNavigateur;
  let localisation: Localisation;
  let releves: Echantillon[];

  /** `initial` : ancien localStorage, repris dans la base au premier lancement. */
  const creer = async (initial: Record<string, string> = {}) => {
    TestBed.configureTestingModule({
      providers: [
        { provide: NAVIGATEUR, useValue: faux },
        { provide: STOCKAGE, useValue: stockageMemoire(initial) },
      ],
    });
    source = TestBed.inject(SourceNavigateur);
    localisation = TestBed.inject(Localisation);
    source.abonner((e) => e.type === 'echantillon' && releves.push(e.echantillon));
    await localisation.charger();
  };
  const lieuxEnBase = () => TestBed.inject(Depot).lieux.lister();
  const lieu = () => releves.at(-1)!.environnement.lieu;
  /** Laisse arriver la première réponse du suivi de position (asynchrone, comme watchPosition). */
  const gps = () => new Promise<void>((r) => setTimeout(r));

  beforeEach(() => {
    faux = new FauxNavigateur();
    releves = [];
  });

  afterEach(() => source.arreter());

  it('sans lieu enregistré : la position n’est jamais demandée (pas de permission à l’ouverture), le lieu reste manuel', async () => {
    await creer();
    source.demarrer();
    await gps();
    expect(faux.suivisPosition).toBe(0);
    expect(faux.demandesPosition).toBe(0);
    expect(lieu()).toEqual({ valeur: 'maison', source: 'gps', confiance: 0.9 });
    expect(localisation.etat()).toEqual({ statut: 'sans-lieu' });
  });

  it('« Utiliser ma position actuelle » : le campus est enregistré dans la base locale et reconnu aussitôt', async () => {
    await creer();
    source.demarrer();
    source.regler({ lieu: 'rue' });
    faux.gps = { ok: true, position: POSITION_CAMPUS };
    const resultat = await localisation.enregistrerIci('campus');
    expect(resultat).toEqual({ ok: true, position: POSITION_CAMPUS });
    expect(lieu()).toEqual({ valeur: 'campus', source: 'gps', confiance: 0.95 });
    await vi.waitFor(async () => expect(await lieuxEnBase()).toEqual([{ id: 'campus', ...POSITION_CAMPUS, le: '2026-12-07T08:30' }]));
    expect(faux.suivisPosition).toBe(1);
  });

  it('en partant (4,2 km) : hors de vos lieux, le lieu redevient manuel ; au retour, reconnu avec la confiance du GPS', async () => {
    await creer({ [ANCIENNES_CLES.lieux]: JSON.stringify({ maison: { ...POSITION_MAISON, le: '2026-12-06T21:00' } }) });
    source.demarrer();
    source.regler({ lieu: 'rue' });
    await gps();
    expect(lieu()).toEqual({ valeur: 'maison', source: 'gps', confiance: 0.95 });

    faux.deplacer(POSITION_CAMPUS);
    expect(lieu()).toEqual({ valeur: 'rue', source: 'gps', confiance: 0.9 });
    expect(localisation.etat()).toMatchObject({ statut: 'position', reconnu: null, plusProche: { lieu: 'maison', distanceM: 4225 } });

    faux.deplacer({ ...POSITION_MAISON, precisionM: 90 });
    expect(lieu()).toEqual({ valeur: 'maison', source: 'gps', confiance: 0.7 });
    // Même lieu, même confiance : pas de relevé de plus (celui de chaque seconde suffit).
    const avant = releves.length;
    faux.deplacer({ ...POSITION_MAISON, latitude: 36.8001, precisionM: 90 });
    expect(releves).toHaveLength(avant);
    // GPS imprécis (± 150 m) : confiance 0,50, sous le seuil ; le gestionnaire de contexte demandera confirmation.
    faux.deplacer({ ...POSITION_MAISON, precisionM: 150 });
    expect(lieu().confiance).toBe(0.5);
  });

  it('permission retirée : lieu manuel ; « Utiliser ma position actuelle » refusé n’enregistre rien', async () => {
    await creer({ [ANCIENNES_CLES.lieux]: JSON.stringify({ maison: { ...POSITION_MAISON, le: '2026-12-06T21:00' } }) });
    source.demarrer();
    source.regler({ lieu: 'bibliotheque' });
    await gps();
    faux.deplacer({ ok: false, erreur: 'refusee' });
    expect(lieu()).toEqual({ valeur: 'bibliotheque', source: 'gps', confiance: 0.9 });
    expect(localisation.etat()).toEqual({ statut: 'erreur', erreur: 'refusee' });

    expect(await localisation.enregistrerIci('campus')).toEqual({ ok: false, erreur: 'refusee' });
    expect(Object.keys(localisation.lieux())).toEqual(['maison']);
  });

  it('GPS lent après une position : la dernière position reste', async () => {
    await creer({ [ANCIENNES_CLES.lieux]: JSON.stringify({ maison: { ...POSITION_MAISON, le: '2026-12-06T21:00' } }) });
    source.demarrer();
    await gps();
    faux.deplacer({ ok: false, erreur: 'delai' });
    expect(lieu()).toEqual({ valeur: 'maison', source: 'gps', confiance: 0.95 });
  });

  it('le suivi s’arrête avec la source, et quand le dernier lieu est oublié (effacé de la base)', async () => {
    await creer({ [ANCIENNES_CLES.lieux]: JSON.stringify({ maison: { ...POSITION_MAISON, le: '2026-12-06T21:00' } }) });
    source.demarrer();
    await gps();
    expect(faux.suivisPosition).toBe(1);
    source.arreter();
    expect(faux.suivisPosition).toBe(0);
    expect(localisation.reconnu()).toBeNull();

    source.demarrer();
    await gps();
    await localisation.oublier('maison');
    expect(faux.suivisPosition).toBe(0);
    expect(await lieuxEnBase()).toEqual([]);
    expect(lieu()).toEqual({ valeur: 'maison', source: 'gps', confiance: 0.9 });
  });
});

describe('source « navigateur » : simulateur de capteurs et horloge', () => {
  let faux: FauxNavigateur;
  let stockage: ReturnType<typeof stockageMemoire>;
  let source: SourceNavigateur;
  let recus: EvenementSource[];

  const releves = () => recus.filter((e) => e.type === 'echantillon').map((e) => (e as { echantillon: Echantillon }).echantillon);
  const dernier = () => releves().at(-1)!;
  const reinitialisations = () => recus.filter((e) => e.type === 'reinitialisation') as Extract<EvenementSource, { type: 'reinitialisation' }>[];
  /** Une seconde réelle : l'horloge du navigateur avance et la minuterie envoie le relevé. */
  const seconde = (n = 1) => {
    for (let i = 0; i < n; i++) {
      faux.avancer(1);
      vi.advanceTimersByTime(SourceNavigateur.PERIODE_MS);
    }
  };

  beforeEach(() => {
    vi.useFakeTimers();
    faux = new FauxNavigateur();
    stockage = stockageMemoire();
    recus = [];
    TestBed.configureTestingModule({
      providers: [
        { provide: NAVIGATEUR, useValue: faux },
        { provide: STOCKAGE, useValue: stockage },
      ],
    });
    source = TestBed.inject(SourceNavigateur);
    source.abonner((e) => recus.push(e));
    source.demarrer();
  });

  afterEach(() => {
    source.arreter();
    vi.useRealTimers();
  });

  it('horloge ×10 puis ×60 : chaque seconde réelle avance l’heure de 10 s, puis d’une minute', () => {
    source.accelerer(10);
    expect(source.horloge()).toEqual({ reel: false, acceleration: 10 });
    seconde();
    expect(dernier().heure).toBe('08:30:10');
    source.accelerer(60);
    seconde(2);
    expect(dernier().heure).toBe('08:32:10');
    source.accelerer(1);
    seconde();
    expect(dernier().heure).toBe('08:32:11');
    expect(reinitialisations()).toHaveLength(1);
  });

  it('régler l’heure rouvre la session à cette heure ; « réel » revient à l’heure du système', () => {
    source.reglerHeure('21:59');
    expect(reinitialisations()).toHaveLength(2);
    expect(dernier().heure).toBe('21:59:00');
    seconde();
    expect(dernier().heure).toBe('21:59:01');
    source.heureReelle();
    expect(source.horloge()).toEqual({ reel: true, acceleration: 1 });
    expect(dernier().heure).toBe('08:30:01');
    expect(reinitialisations()).toHaveLength(3);
  });

  it('l’horloge passe minuit : nouvelle journée, nouvelle session (l’examen se rapproche d’un jour)', () => {
    source.basculer('examen', false);
    source.regler({ dateExamen: '2026-12-10' });
    source.reglerHeure('23:59');
    source.accelerer(60);
    expect(dernier().utilisateur.examenJours.valeur).toBe(3);
    const avant = reinitialisations().length;
    seconde();
    expect(dernier().heure).toBe('00:00:00');
    expect(dernier().utilisateur.examenJours.valeur).toBe(2);
    expect(reinitialisations()).toHaveLength(avant + 1);
  });

  it('terminal simulé : tablette, puis PC ; la session repart, la fenêtre ne compte plus', () => {
    source.basculer('terminal', false);
    expect(reinitialisations()).toHaveLength(1);
    source.regler({ terminal: 'tablette' });
    expect(reinitialisations().at(-1)!.appareil).toEqual({ terminal: 'tablette', largeur: 820, hauteur: 1180 });
    faux.ecranCourant = { largeur: 1440, hauteur: 900, tactile: false };
    faux.changer('ecran');
    expect(reinitialisations()).toHaveLength(2);
    expect(source.lu()?.appareil.terminal).toBe('pc');
    source.basculer('terminal', true);
    expect(reinitialisations().at(-1)!.appareil.terminal).toBe('pc');
  });

  it('date d’examen simulée : la session repart (R5 se décide à l’ouverture de l’accueil)', () => {
    source.basculer('examen', false);
    expect(reinitialisations()).toHaveLength(1);
    source.regler({ dateExamen: '2026-12-09' });
    expect(reinitialisations()).toHaveLength(2);
    expect(dernier().utilisateur.examenJours.valeur).toBe(2);
  });

  it('valeurs simulées et pannes partent aussitôt, sans attendre la seconde suivante ; les pannes ne sont pas enregistrées', () => {
    const avant = releves().length;
    source.basculer('batterie', false);
    source.regler({ batterie: 12, enCharge: false });
    source.simulerPanne('bruit', 'refus');
    expect(releves()).toHaveLength(avant + 3);
    expect(dernier().plateforme.batterie.valeur).toBe(12);
    expect(dernier().environnement.bruitDb).toEqual({ valeur: null, source: 'micro', confiance: 0, refus: true });
    expect(source.reglages().pannes).toEqual({ bruit: 'refus' });
    expect(JSON.parse(stockage.contenu.get(CLE_CAPTEURS)!)).not.toHaveProperty('pannes');
    source.retirerPannes();
    expect(dernier().environnement.bruitDb.valeur).toBe(45);
  });

  it('bruit réel : le micro n’est demandé qu’au passage sur « réel » ; niveau moyen, refus, arrêt', () => {
    expect(faux.micros.size).toBe(0);
    source.basculer('bruit', true);
    expect(faux.micros.size).toBe(1);
    expect(source.micro()).toEqual({ etat: 'attente' });
    expect(dernier().environnement.bruitDb.valeur).toBeNull();
    faux.entendre(60);
    expect(dernier().environnement.bruitDb).toEqual({ valeur: 60, source: 'micro', confiance: 0.7 });
    faux.entendre(70);
    expect(source.micro()).toEqual({ etat: 'mesure', db: 65 });
    seconde();
    expect(dernier().environnement.bruitDb.valeur).toBe(65);
    faux.entendre({ ok: false, erreur: 'refusee' });
    expect(dernier().environnement.bruitDb.refus).toBe(true);
    source.basculer('bruit', false);
    expect(faux.micros.size).toBe(0);
    expect(dernier().environnement.bruitDb.valeur).toBe(45);
  });

  it('vitesse réelle : la position est suivie même sans lieu enregistré, la vitesse du GPS part aussitôt', async () => {
    expect(faux.suivisPosition).toBe(0);
    source.basculer('vitesse', true);
    expect(faux.suivisPosition).toBe(1);
    faux.deplacer({ ...POSITION_MAISON, vitesseMs: 7 });
    expect(dernier().environnement.vitesseKmh).toEqual({ valeur: 25, source: 'gps', confiance: 0.8 });
    source.basculer('vitesse', false);
    expect(faux.suivisPosition).toBe(0);
  });

  it('onglet revenu au premier plan : relevé immédiat', () => {
    const avant = releves().length;
    faux.changer('visibilite');
    expect(releves()).toHaveLength(avant + 1);
  });
});

describe('Mes lieux : placer sur la carte, par adresse, rayon réglable', () => {
  let faux: FauxNavigateur;
  let source: SourceNavigateur;
  let localisation: Localisation;
  let releves: Echantillon[];
  const lieu = () => releves.at(-1)!.environnement.lieu;
  const gps = () => new Promise<void>((r) => setTimeout(r));
  /** 200 m au nord de la maison, à ± 30 m. */
  const aDeuxCentsMetres = { ...POSITION_MAISON, latitude: POSITION_MAISON.latitude + 200 / 111_195, precisionM: 30 };

  beforeEach(async () => {
    faux = new FauxNavigateur();
    releves = [];
    TestBed.configureTestingModule({
      providers: [
        { provide: NAVIGATEUR, useValue: faux },
        { provide: STOCKAGE, useValue: stockageMemoire() },
      ],
    });
    source = TestBed.inject(SourceNavigateur);
    localisation = TestBed.inject(Localisation);
    source.abonner((e) => e.type === 'echantillon' && releves.push(e.echantillon));
    await localisation.charger();
  });

  afterEach(() => source.arreter());

  it('clic sur la carte : la maison est placée (point exact, sans demander la position), le suivi démarre', async () => {
    source.demarrer();
    source.regler({ lieu: 'rue' });
    faux.gps = { ok: true, position: aDeuxCentsMetres };
    await localisation.placer('maison', { latitude: 36.8000004, longitude: 10.1800004 });
    expect(faux.demandesPosition).toBe(0);
    expect(localisation.lieux().maison).toEqual({
      latitude: 36.8,
      longitude: 10.18,
      precisionM: 0,
      le: '2026-12-07T08:30',
      origine: 'carte',
    });
    expect(await TestBed.inject(Depot).lieux.lister()).toEqual([{ id: 'maison', ...localisation.lieux().maison }]);
    await gps();
    expect(faux.suivisPosition).toBe(1);
    // À 200 m, hors du rayon de 150 m : le lieu reste manuel.
    expect(lieu()).toEqual({ valeur: 'rue', source: 'gps', confiance: 0.9 });

    // Rayon élargi à 250 m : reconnue aussitôt (relevé immédiat), confiance du GPS (± 30 m → 0,90).
    await localisation.reglerRayon('maison', 240);
    expect(localisation.lieux().maison?.rayonM).toBe(250);
    expect(lieu()).toEqual({ valeur: 'maison', source: 'gps', confiance: 0.9 });
    expect(localisation.reconnu()).toMatchObject({ lieu: 'maison', distanceM: 200 });
  });

  it('adresse choisie : origine « adresse » et texte gardé ; le rayon réglé survit à un nouveau placement et à la position actuelle', async () => {
    await localisation.placer('campus', POSITION_CAMPUS, 'Campus universitaire El Manar, Tunis');
    expect(localisation.lieux().campus).toMatchObject({ origine: 'adresse', adresse: 'Campus universitaire El Manar, Tunis', precisionM: 0 });
    await localisation.reglerRayon('campus', 300);
    await localisation.placer('campus', { latitude: 36.839, longitude: 10.18 });
    expect(localisation.lieux().campus).toMatchObject({ origine: 'carte', rayonM: 300 });
    expect(localisation.lieux().campus?.adresse).toBeUndefined();
    faux.gps = { ok: true, position: POSITION_CAMPUS };
    await localisation.enregistrerIci('campus');
    expect(localisation.lieux().campus).toEqual({ ...POSITION_CAMPUS, le: '2026-12-07T08:30', rayonM: 300 });
    // Un lieu non enregistré n'a pas de rayon à régler.
    await localisation.reglerRayon('bibliotheque', 200);
    expect(localisation.lieux().bibliotheque).toBeUndefined();
  });
});
