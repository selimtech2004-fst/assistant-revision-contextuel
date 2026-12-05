import { TestBed } from '@angular/core/testing';

import { FauxNavigateur } from '../../../testing/faux-navigateur';
import { Echantillon } from '../../modele';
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
    TestBed.inject(ProfilEtudiant).enregistrer({ prochainCours: '09:00', dateExamen: null, style: 'texte' });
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

  it('envoie un relevé toutes les 5 s, à l’heure réelle', () => {
    vi.useFakeTimers();
    source.demarrer();
    const avant = releves().length;
    faux.avancer(5);
    vi.advanceTimersByTime(SourceNavigateur.PERIODE_MS);
    expect(releves()).toHaveLength(avant + 1);
    expect(dernier().heure).toBe('08:30:05');
  });

  it('panneau : lieu, bruit et vitesse partent aussitôt et sont gardés dans le navigateur', () => {
    source.demarrer();
    source.regler({ lieu: 'bus', bruitDb: 82, vitesseKmh: 25 });
    expect(dernier().environnement).toEqual({
      lieu: { valeur: 'bus', source: 'gps', confiance: 0.9 },
      bruitDb: { valeur: 82, source: 'micro', confiance: 0.9 },
      vitesseKmh: { valeur: 25, source: 'gps', confiance: 0.9 },
    });
    expect(JSON.parse(stockage.contenu.get(CLE_CAPTEURS)!)).toEqual({ lieu: 'bus', bruitDb: 82, vitesseKmh: 25 });
    source.arreter();
    TestBed.resetTestingModule();
    creer();
    expect(source.capteurs()).toEqual({ lieu: 'bus', bruitDb: 82, vitesseKmh: 25 });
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
    expect(source.capteurs()).toEqual({ lieu: 'bibliotheque', bruitDb: 45, vitesseKmh: 0 });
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
