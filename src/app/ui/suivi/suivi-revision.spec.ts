import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import matieresJson from '../../../../public/data/contenus/matieres.json';
import catalogueReseaux from '../../../../public/data/contenus/reseaux/activites.json';
import s1Json from '../../../../public/data/scenarios/scenario_s1_trajet.json';

import { donneesCatalogue, donneesRegles } from '../../../testing/fabriques';
import { FauxNavigateur } from '../../../testing/faux-navigateur';
import { fournirDepot, servirContenus } from '../../../testing/depot';
import { HorlogeApplication } from '../../context/horloge-application';
import { LecteurScenario } from '../../context/sources/lecteur-scenario';
import { NAVIGATEUR } from '../../context/sources/navigateur';
import { ProfilEtudiant } from '../../context/sources/profil-etudiant';
import { Depot } from '../../donnees/depot';
import { MoteurMemoire } from '../../donnees/moteur';
import { RefusSauvegarde } from '../../donnees/sauvegarde';
import { AdaptationService } from '../../engine/adaptation/adaptation.service';
import { CatalogueActivites, ListeMatieres, MATIERE_PERVASIVE, Scenario } from '../../modele';
import { ContenusRevision } from '../contenus-revision';
import { SeanceFlashcards } from '../flashcards/seance-flashcards';
import { DonneesEtudiant, nomSauvegarde } from './donnees-etudiant';
import { SuiviRevision, erreursCarte } from './suivi-revision';

const brouillon = { chapitre: 9, question: '  Trois dimensions du contexte ?  ', reponse: 'Plateforme, utilisateur, environnement.', exemple: '' };

describe('SuiviRevision : cartes, résultats et séances dans la base locale', () => {
  let http: HttpTestingController;
  let navigateur: FauxNavigateur;
  let suivi: SuiviRevision;

  /** Répond aux lectures de public/data (copie de départ de la base, questions du QCM, règles). */
  const servir = () => {
    servirContenus(http);
    for (const r of http.match('data/rules.json')) r.flush(donneesRegles());
  };
  const creer = async (moteur = new MoteurMemoire()) => {
    TestBed.resetTestingModule();
    navigateur = new FauxNavigateur();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), fournirDepot(moteur), { provide: NAVIGATEUR, useValue: navigateur }],
    });
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(AdaptationService).configurer(donneesRegles(), donneesCatalogue());
    suivi = TestBed.inject(SuiviRevision);
    const charge = suivi.charger();
    await vi.waitFor(() => {
      servir();
      expect(suivi.charge()).toBe(true);
    });
    await charge;
    return moteur;
  };
  /** Attend la promesse en répondant aux lectures de public/data qu'elle déclenche en chemin. */
  const attendre = async <T>(promesse: Promise<T>) => {
    let fini = false;
    promesse.then(
      () => (fini = true),
      () => (fini = true),
    );
    await vi.waitFor(() => {
      servir();
      if (!fini) throw new Error('en cours');
    });
    return promesse;
  };

  afterEach(() => {
    servir();
    http.verify();
  });

  it('au premier lancement : les 10 cartes du cours, aucun résultat, 0 % révisé', async () => {
    await creer();
    expect(suivi.cartes()).toHaveLength(10);
    expect(suivi.mesCartes()).toEqual([]);
    expect(suivi.progres().source).toBe('reel');
    expect(suivi.progres().global).toBe(0);
    expect(suivi.persistant).toBe(false);
    expect(suivi.espace).toBe('etudiant');
  });

  it('ajouter, modifier, supprimer une carte de l’étudiant ; elle reste au lancement suivant', async () => {
    const moteur = await creer();
    const carte = await suivi.ajouterCarte(brouillon);
    expect(carte).toMatchObject({ chapitre: 9, question: 'Trois dimensions du contexte ?', origine: 'etudiant', modifieeLe: '2026-12-07T08:30:00' });
    expect(carte.id).toMatch(/^perso-/);
    expect(suivi.mesCartes().map((c) => c.id)).toEqual([carte.id]);

    navigateur.avancer(60);
    const modifiee = await suivi.modifierCarte(carte.id, { ...brouillon, exemple: 'Bus, 82 dB, 25 km/h' });
    expect(modifiee).toMatchObject({ exemple: 'Bus, 82 dB, 25 km/h', modifieeLe: '2026-12-07T08:31:00' });

    await creer(moteur);
    expect(suivi.mesCartes()).toEqual([modifiee]);
    await suivi.repondreCarte(carte.id, false);
    await suivi.supprimerCarte(carte.id);
    expect(suivi.mesCartes()).toEqual([]);
    expect(suivi.etats()[carte.id]).toBeUndefined();
    expect(await TestBed.inject(Depot).etatsCartes.lire(carte.id)).toBeNull();
  });

  it('les cartes du cours ne se modifient ni ne se suppriment', async () => {
    await creer();
    await expect(suivi.modifierCarte('fc-01', brouillon)).rejects.toThrow('Seules vos propres cartes se modifient.');
    await expect(suivi.supprimerCarte('fc-01')).rejects.toThrow('Seules vos propres cartes se suppriment.');
    expect(suivi.cartes()).toHaveLength(10);
  });

  it('brouillon de carte : erreurs lisibles', () => {
    expect(erreursCarte(brouillon, [8, 9])).toEqual([]);
    expect(erreursCarte({ chapitre: 3, question: ' ', reponse: '', exemple: 'x'.repeat(201) }, [8, 9])).toEqual([
      'Choisissez un chapitre.',
      'La question est vide.',
      'La réponse est vide.',
      "L'exemple dépasse 200 caractères.",
    ]);
  });

  it('une réponse « Je sais » fait monter la progression du chapitre ; « À revoir » met la carte dans la liste', async () => {
    await creer();
    await suivi.repondreCarte('fc-10', true);
    expect(suivi.progres().chapitres.find((c) => c.numero === 12)!.pourcentage).toBe(100);
    await suivi.repondreCarte('fc-02', false);
    expect(suivi.cartesARevoir().map((c) => c.id)).toEqual(['fc-02']);
    await suivi.repondreCarte('fc-02', true);
    expect(suivi.etats()['fc-02']).toMatchObject({ su: true, vues: 2 });
    expect(suivi.cartesARevoir()).toEqual([]);
  });

  it('QCM terminé : résultat et séance, avec le contexte de l’écran (mode, lieu, terminal)', async () => {
    await creer();
    const lecteur = TestBed.inject(LecteurScenario);
    TestBed.inject(AdaptationService).ecouter(lecteur);
    lecteur.charger(s1Json as unknown as Scenario);
    lecteur.allerA(2);
    // Les dates suivent l'horloge de l'application : ici celle du scénario (08:42, puis 08:45).
    const debut = TestBed.inject(HorlogeApplication).maintenant();
    lecteur.suivant();
    await suivi.terminerQcm('QCM rapide', true, [{ question: 'q01', chapitre: 11, juste: true }, { question: 'q02', chapitre: 8, juste: false }], debut);
    expect(suivi.resultatsQcm()).toHaveLength(1);
    expect(suivi.sessions()).toEqual([
      expect.objectContaining({
        activite: 'qcm',
        titre: 'QCM rapide',
        resultat: '1/2 bonnes réponses',
        debut: '2026-12-07T08:42:00',
        fin: '2026-12-07T08:45:00',
        mode: 'transport',
        lieu: 'bus',
        terminal: 'mobile',
      }),
    ]);
    expect(suivi.progres().chapitres.find((c) => c.numero === 11)!.maitrises).toBe(1);
  });

  it('annales rendues deux fois dans la même ouverture : un seul résultat, une seule séance', async () => {
    await creer();
    const debut = navigateur.maintenant();
    const rendu = { titre: 'Session principale 2025', sujet: 'ip-2025', partie: null, questions: 11, debut, total: 20 };
    const ids = await suivi.terminerAnnales({ ...rendu, repondues: 4, dureeS: 600, points: 6, note20: 6 });
    await suivi.terminerAnnales({ ...rendu, repondues: 11, dureeS: 3000, points: 13.5, note20: 13.5 }, ids);
    expect(suivi.resultatsAnnales()).toEqual([
      expect.objectContaining({ id: ids.resultat, sujet: 'ip-2025', partie: null, courte: false, repondues: 11, dureeS: 3000, note20: 13.5 }),
    ]);
    expect(suivi.sessions().map((s) => s.resultat)).toEqual(['13,5/20 · 11/11 questions traitées']);
    expect(await TestBed.inject(Depot).sessions.lister()).toHaveLength(1);
  });

  it('lecture d’un résumé : enregistrée seulement si au moins une page est lue', async () => {
    await creer();
    const debut = navigateur.maintenant();
    await suivi.terminerLecture('Résumé · ch. 8', false, 0, debut);
    expect(suivi.sessions()).toEqual([]);
    await suivi.terminerLecture('Écoute du résumé · ch. 8', true, 2, debut);
    expect(suivi.sessions()[0]).toMatchObject({ activite: 'audio', resultat: '2 pages écoutées' });
  });

  it('cartes, résultats, séances et progrès séparés par matière ; rien n’est perdu en revenant', async () => {
    await creer();
    const contenus = TestBed.inject(ContenusRevision);
    const assistant = TestBed.inject(AdaptationService);
    const reseaux = (matieresJson as ListeMatieres).matieres.find((m) => m.id === 'reseaux')!;
    const ouvrir = async (matiere: typeof reseaux, catalogue: CatalogueActivites) => {
      await attendre(suivi.ajouterCartesDuCours(matiere));
      contenus.choisirMatiere(matiere);
      assistant.configurer(donneesRegles(), catalogue);
      await vi.waitFor(() => {
        servir();
        expect(contenus.qcm()).not.toBeNull();
      });
    };
    await suivi.repondreCarte('fc-10', true);
    await suivi.terminerLecture('Résumé · ch. 8', false, 2, navigateur.maintenant());
    expect(suivi.progres().global).toBeGreaterThan(0);

    await ouvrir(reseaux, catalogueReseaux as CatalogueActivites);
    expect(suivi.matiere()).toBe('reseaux');
    expect(suivi.cartes().map((c) => c.id)).toEqual(['rx-01', 'rx-02', 'rx-03', 'rx-04', 'rx-05', 'rx-06', 'rx-07', 'rx-08', 'rx-09', 'rx-10']);
    expect(contenus.qcm()!.questions[0].id).toBe('rx-q01');
    expect(suivi.sessions()).toEqual([]);
    expect(suivi.progres().global).toBe(0);
    expect(suivi.progres().chapitres.map((c) => c.titre)).toEqual(
      (catalogueReseaux as CatalogueActivites).chapitres.map((c) => c.titre),
    );
    await suivi.repondreCarte('rx-01', true);
    await suivi.terminerQcm('QCM · réseaux', false, [{ question: 'rx-q01', chapitre: 1, juste: true }], navigateur.maintenant());
    const ajoutee = await suivi.ajouterCarte({ chapitre: 2, question: 'Port de HTTPS ?', reponse: '443', exemple: '' });
    expect(suivi.mesCartes().map((c) => c.id)).toEqual([ajoutee.id]);
    expect(suivi.sessions().map((s) => s.matiere)).toEqual(['reseaux']);
    expect(suivi.progres().chapitres[0].maitrises).toBe(2);

    await ouvrir(MATIERE_PERVASIVE, donneesCatalogue());
    expect(suivi.cartes()).toHaveLength(10);
    expect(suivi.cartes().every((c) => c.id.startsWith('fc-'))).toBe(true);
    expect(suivi.mesCartes()).toEqual([]);
    expect(suivi.sessions().map((s) => s.titre)).toEqual(['Résumé · ch. 8']);
    expect(suivi.resultatsQcm()).toEqual([]);
    expect(suivi.progres().chapitres.find((c) => c.numero === 12)!.pourcentage).toBe(100);

    // Dans la base : tout est gardé, chaque élément avec sa matière.
    const depot = TestBed.inject(Depot);
    expect((await depot.flashcards.lister()).filter((c) => c.matiere === 'reseaux')).toHaveLength(11);
    expect((await depot.resultatsQcm.lister()).map((r) => r.matiere)).toEqual(['reseaux']);
    // Une deuxième ouverture n'ajoute rien.
    await attendre(suivi.ajouterCartesDuCours(reseaux));
    expect(await depot.flashcards.lister()).toHaveLength(21);
  });

  describe('Mes données : exporter, importer, tout effacer', () => {
    it('exporter puis importer ailleurs : tout revient (profil, cartes, résultats)', async () => {
      await creer();
      const donnees = TestBed.inject(DonneesEtudiant);
      await TestBed.inject(ProfilEtudiant).enregistrer({ nom: 'Selim', photo: null, prochainCours: null, matieres: ['pervasive'], examens: { pervasive: '2026-12-10' }, style: 'visuel' });
      await suivi.ajouterCarte(brouillon);
      await suivi.repondreCarte('fc-02', false);
      const sauvegarde = await attendre(donnees.exporter(navigateur.maintenant()));
      expect(sauvegarde.nom).toBe('revision-contexte-2026-12-07.json');
      expect(sauvegarde.resume).toBe("1 profil, 11 cartes (1 à vous), 0 QCM, 0 épreuve d'annales, 0 séance, 0 lieu");

      await creer();
      const ailleurs = TestBed.inject(DonneesEtudiant);
      const profil = TestBed.inject(ProfilEtudiant);
      await profil.charger();
      expect(profil.existe()).toBe(false);
      expect(await attendre(ailleurs.importer(sauvegarde.texte))).toBe(sauvegarde.resume);
      expect(profil.profil().nom).toBe('Selim');
      expect(suivi.mesCartes()).toHaveLength(1);
      expect(suivi.cartesARevoir().map((c) => c.id)).toEqual(['fc-02']);
      expect(TestBed.inject(SeanceFlashcards).cartes()[0].id).toBe('fc-02');
    });

    it('un fichier refusé ne touche à rien', async () => {
      await creer();
      await suivi.ajouterCarte(brouillon);
      const donnees = TestBed.inject(DonneesEtudiant);
      await expect(donnees.importer('{"format": "autre"}')).rejects.toBeInstanceOf(RefusSauvegarde);
      await expect(donnees.importer('x'.repeat(10 * 1024 * 1024 + 1))).rejects.toThrow('Fichier trop lourd');
      expect(suivi.mesCartes()).toHaveLength(1);
    });

    it('tout effacer : retour au premier lancement (pas de profil, cartes du cours seules)', async () => {
      await creer();
      const profil = TestBed.inject(ProfilEtudiant);
      await profil.enregistrer({ nom: 'Selim', photo: null, prochainCours: null, matieres: ['pervasive'], examens: {}, style: 'visuel' });
      await suivi.ajouterCarte(brouillon);
      await attendre(TestBed.inject(DonneesEtudiant).effacerTout());
      expect(profil.existe()).toBe(false);
      expect(suivi.mesCartes()).toEqual([]);
      expect(suivi.cartes()).toHaveLength(10);
    });

    it('nom du fichier', () => {
      expect(nomSauvegarde(new Date(2026, 0, 5, 23, 59))).toBe('revision-contexte-2026-01-05.json');
    });
  });
});
