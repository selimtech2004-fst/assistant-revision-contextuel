import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import s1Json from '../../../../public/data/scenarios/scenario_s1_trajet.json';

import { donneesCatalogue, donneesRegles } from '../../../testing/fabriques';
import { FauxNavigateur } from '../../../testing/faux-navigateur';
import { fournirDepot, servirSuivi } from '../../../testing/depot';
import { HorlogeApplication } from '../../context/horloge-application';
import { LecteurScenario } from '../../context/sources/lecteur-scenario';
import { NAVIGATEUR } from '../../context/sources/navigateur';
import { ProfilEtudiant } from '../../context/sources/profil-etudiant';
import { Depot } from '../../donnees/depot';
import { MoteurMemoire } from '../../donnees/moteur';
import { RefusSauvegarde } from '../../donnees/sauvegarde';
import { AdaptationService } from '../../engine/adaptation/adaptation.service';
import { Scenario } from '../../modele';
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
    servirSuivi(http);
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
    const ids = await suivi.terminerAnnales('Annales 2025', false, 6, 2, 600, debut);
    await suivi.terminerAnnales('Annales 2025', false, 6, 5, 1500, debut, ids);
    expect(suivi.resultatsAnnales()).toEqual([expect.objectContaining({ id: ids.resultat, repondues: 5, dureeS: 1500 })]);
    expect(suivi.sessions().map((s) => s.resultat)).toEqual(['5/6 questions traitées']);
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
