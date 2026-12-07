import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import s1Json from '../../../../public/data/scenarios/scenario_s1_trajet.json';

import { donneesCatalogue, donneesRegles } from '../../../testing/fabriques';
import { FauxNavigateur } from '../../../testing/faux-navigateur';
import { fournirDepot, servirSuivi } from '../../../testing/depot';
import { fournirFausseCarte } from '../../../testing/carte';
import { LecteurScenario } from '../../context/sources/lecteur-scenario';
import { NAVIGATEUR } from '../../context/sources/navigateur';
import { STOCKAGE, stockageMemoire } from '../../context/sources/stockage';
import { Depot } from '../../donnees/depot';
import { MoteurMemoire } from '../../donnees/moteur';
import { AdaptationService } from '../../engine/adaptation/adaptation.service';
import { Scenario } from '../../modele';
import { EcranEtudiant } from '../ecran-etudiant/ecran-etudiant';
import { SuiviRevision } from '../suivi/suivi-revision';

describe('/app : Progrès, Activités et Mes flashcards sur les vraies données', () => {
  let fixture: ComponentFixture<EcranEtudiant>;
  let http: HttpTestingController;
  let navigateur: FauxNavigateur;
  let suivi: SuiviRevision;
  let ecran: HTMLElement;

  const vue = () => ecran.querySelector('.vue')?.tagName.toLowerCase() ?? null;
  const texte = (s: string) => ecran.querySelector(s)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const textes = (s: string) => [...ecran.querySelectorAll(s)].map((e) => e.textContent?.replace(/\s+/g, ' ').trim());
  const bouton = (libelle: string) =>
    [...ecran.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.replace(/\s+/g, ' ').trim() === libelle || b.getAttribute('aria-label') === libelle,
    );
  const cliquer = async (libelle: string) => {
    const b = bouton(libelle);
    if (!b) throw new Error(`Bouton introuvable : ${libelle}`);
    b.click();
    await stable();
  };
  /** Texte et détail de la première ligne d'une section de Progrès. */
  const ligne = (section: string) => [
    texte(`[aria-labelledby="${section}"] .ligne .ligne-texte`),
    texte(`[aria-labelledby="${section}"] .ligne .ligne-detail`),
  ];
  /** Laisse finir les écritures dans la base (promesses), puis le rendu. */
  const stable = async () => {
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  };
  const saisir = async (selecteur: string, valeur: string) => {
    const champ = ecran.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(selecteur)!;
    champ.value = valeur;
    champ.dispatchEvent(new Event(champ instanceof HTMLSelectElement ? 'change' : 'input'));
    await fixture.whenStable();
  };

  beforeEach(async () => {
    navigateur = new FauxNavigateur();
    TestBed.configureTestingModule({
      providers: [
        fournirFausseCarte(),
        provideHttpClient(),
        provideHttpClientTesting(),
        fournirDepot(new MoteurMemoire()),
        { provide: NAVIGATEUR, useValue: navigateur },
        { provide: STOCKAGE, useValue: stockageMemoire() },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const service = TestBed.inject(AdaptationService);
    service.configurer(donneesRegles(), donneesCatalogue());
    const lecteur = TestBed.inject(LecteurScenario);
    service.ecouter(lecteur);
    fixture = TestBed.createComponent(EcranEtudiant);
    fixture.componentRef.setInput('autonome', true);
    ecran = fixture.nativeElement;
    suivi = TestBed.inject(SuiviRevision);
    await vi.waitFor(() => {
      servirSuivi(http);
      expect(suivi.charge()).toBe(true);
    });
    lecteur.charger(s1Json as unknown as Scenario);
    lecteur.allerA(0);
    await stable();
  });

  afterEach(() => {
    servirSuivi(http);
    http.verify();
  });

  it('la navigation n’a plus de bouton inactif : Activités, Progrès, Contexte, Profil ouvrent chacun leur écran', async () => {
    const nav = [...ecran.querySelectorAll<HTMLButtonElement>('.navigation button')];
    expect(nav.map((b) => b.textContent?.trim())).toEqual(['Accueil', 'Activités', 'Progrès', 'Contexte', 'Profil']);
    expect(nav.filter((b) => b.disabled || b.hasAttribute('aria-disabled'))).toEqual([]);
    for (const [libelle, attendue] of [
      ['Activités', 'app-ecran-activites'],
      ['Progrès', 'app-ecran-progres'],
      ['Contexte', 'app-ecran-question'],
      ['Profil', 'app-ecran-profil'],
    ]) {
      await cliquer(libelle);
      expect(vue()).toBe(attendue);
      const retour = bouton("Retour à l'accueil") ?? bouton('Annuler') ?? bouton('Retour');
      retour!.click();
      await stable();
      expect(vue()).toBe('app-ecran-standard');
    }
  });

  it('accueil : la progression est celle de l’étudiant (0 % au premier lancement)', () => {
    expect(texte('.progression')).toBe('0 % révisé');
  });

  it('Progrès : chapitres, cartes à revoir, scores de QCM, annales et historique, tirés de la base', async () => {
    await suivi.repondreCarte('fc-10', true);
    await suivi.repondreCarte('fc-02', false);
    // Dates de l'horloge de l'application : celle du scénario S1, arrêté à 08:30.
    const debut = navigateur.maintenant();
    await suivi.terminerQcm('QCM rapide', true, [{ question: 'q02', chapitre: 8, juste: true }, { question: 'q06', chapitre: 8, juste: false }], debut);
    await suivi.terminerAnnales({
      titre: 'Session principale 2025 · partie 1',
      sujet: 'ip-2025',
      partie: 1,
      questions: 3,
      repondues: 2,
      dureeS: 1100,
      debut,
      points: 3,
      total: 4,
      note20: 15,
    });
    await cliquer('Progrès');

    // (20 % + 0 + 0 + 100 % + 0) / 5 chapitres qui ont des éléments
    expect(texte('h1')).toBe('10 % révisé');
    expect(texte('.chapeau')).toBe('2 éléments maîtrisés sur 20');
    expect(textes('.chapitre-tete')).toEqual([
      'Ch. 8 Modélisation du contexte 1/5 · 20 %',
      'Ch. 9 Tâches et scénarios aucun élément',
      'Ch. 10 Architecture context-aware 0/3 · 0 %',
      'Ch. 11 Adaptation dynamique 0/8 · 0 %',
      'Ch. 12 Simulation du contexte 1/1 · 100 %',
      'Ch. 13 Évaluation et validation 0/3 · 0 %',
    ]);
    expect(ecran.querySelector('[aria-label="Chapitre 12"]')!.getAttribute('aria-valuenow')).toBe('100');
    expect(texte('[aria-labelledby="revoir-titre"] .carte-haut .mono')).toBe('1');
    const fc02 = suivi.cartes().find((c) => c.id === 'fc-02')!;
    expect(ligne('revoir-titre')).toEqual([fc02.question, 'ch. 8 · Modélisation du contexte']);
    expect(ligne('qcm-titre')).toEqual(['QCM rapide', '07/12 08:30 · 1/2 · 50 %']);
    expect(texte('[aria-labelledby="qcm-titre"] .carte-haut .mono')).toBe('meilleur score 50 %');
    expect(ligne('annales-titre')).toEqual(['Session principale 2025 · partie 1', '07/12 08:30 · 15/20 (3/4 pts) · 2/3 questions traitées · 18 min']);
    expect(textes('.jour')).toEqual(['Aujourd’hui']);
    expect(textes('.seance .ligne-texte')).toEqual(['QCM rapide · 1/2 bonnes réponses', 'Session principale 2025 · partie 1 · 15/20 · 2/3 questions traitées']);
    expect(textes('.seance .ligne-detail')).toEqual(['Standard · maison · téléphone', 'Standard · maison · téléphone']);
    expect(ecran.querySelector('.note')).not.toBeNull();

    // « Revoir cette carte » : la séance commence par la carte à revoir.
    await cliquer('Revoir cette carte');
    expect(vue()).toBe('app-ecran-flashcard');
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(texte('.compteur')).toBe('CARTE 1 / 10');
    });
    expect(texte('.question')).toBe(fc02.question);
  });

  it('Progrès vide : chaque section dit ce qui viendra', async () => {
    await cliquer('Progrès');
    expect(texte('h1')).toBe('0 % révisé');
    expect(textes('.vide')).toEqual([
      'Aucune carte à revoir : les cartes marquées « À revoir » pendant une séance arrivent ici.',
      "Aucun QCM terminé pour l'instant.",
      'Aucune épreuve rendue : terminez des annales pour les voir ici.',
      "Pas encore de séance : chaque séance terminée (cartes, QCM, annales, lecture) s'ajoute ici avec son contexte.",
    ]);
    expect(bouton('Revoir cette carte')).toBeUndefined();
  });

  it('Activités : tout le programme dans l’ordre du cours, la recommandée marquée, chacune s’ouvre', async () => {
    await cliquer('Activités');
    const titres = textes('.activite .titre');
    expect(titres).toHaveLength(donneesCatalogue().activites.length);
    expect(textes('.activite .detail').some((d) => d!.endsWith('recommandée maintenant'))).toBe(true);
    [...ecran.querySelectorAll<HTMLButtonElement>('button.activite')].find((b) => b.textContent?.includes('QCM ciblé'))!.click();
    await stable();
    expect(vue()).toBe('app-ecran-qcm');
  });

  it('Mes flashcards : ajouter (erreurs si vide), modifier, supprimer après confirmation ; la carte entre dans la séance', async () => {
    await cliquer('Activités');
    await cliquer('Mes flashcards Créez vos propres cartes · ajouter, modifier, supprimer');
    expect(vue()).toBe('app-ecran-mes-cartes');
    expect(texte('.vide')).toBe("Aucune carte pour l'instant : la première que vous ajoutez apparaîtra ici.");

    await cliquer('Ajouter la carte');
    expect(textes('.erreurs li')).toEqual(['La question est vide.', 'La réponse est vide.']);

    await saisir('select[name="chapitre"]', '9');
    await saisir('textarea[name="question"]', 'Que décrit un scénario d’usage ?');
    await saisir('textarea[name="reponse"]', 'Une tâche de l’étudiant dans un contexte donné.');
    await saisir('input[name="exemple"]', 'S1 : trajet du matin');
    await cliquer('Ajouter la carte');
    expect(texte('.message')).toBe('Carte ajoutée : elle passera dans la prochaine séance de flashcards.');
    expect(texte('#liste-titre')).toBe('1 carte à vous');
    expect(texte('.fiche-haut')).toBe('CH. 9 · TÂCHES ET SCÉNARIOS');
    expect(texte('.fiche .question')).toBe('Que décrit un scénario d’usage ?');
    expect(ecran.querySelector<HTMLTextAreaElement>('textarea[name="question"]')!.value).toBe('');
    expect(await TestBed.inject(Depot).flashcards.lister()).toContainEqual(expect.objectContaining({ question: 'Que décrit un scénario d’usage ?', origine: 'etudiant' }));

    await cliquer('Modifier : Que décrit un scénario d’usage ?');
    expect(texte('#formulaire-titre')).toBe('Modifier la carte');
    expect(ecran.querySelector<HTMLTextAreaElement>('textarea[name="question"]')!.value).toBe('Que décrit un scénario d’usage ?');
    await saisir('textarea[name="question"]', 'Que décrit un scénario ?');
    await cliquer('Enregistrer la carte');
    expect(texte('.message')).toBe('Carte modifiée.');
    expect(texte('.fiche .question')).toBe('Que décrit un scénario ?');

    // Elle arrive en premier dans la séance (jamais vue, à l'étudiant).
    await cliquer('Réviser maintenant');
    expect(vue()).toBe('app-ecran-flashcard');
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(texte('.question')).toBe('Que décrit un scénario ?');
    });
    await cliquer('Quitter la séance');

    await cliquer('Activités');
    await cliquer('Mes flashcards 1 carte à vous · ajouter, modifier, supprimer');
    await cliquer('Supprimer : Que décrit un scénario ?');
    expect(texte('.confirmation span')).toBe('Supprimer cette carte ?');
    await cliquer('Garder');
    expect(ecran.querySelectorAll('.fiche')).toHaveLength(1);
    await cliquer('Supprimer : Que décrit un scénario ?');
    await cliquer('Supprimer');
    expect(texte('.message')).toBe('Carte supprimée.');
    expect(ecran.querySelectorAll('.fiche')).toHaveLength(0);
    expect(suivi.mesCartes()).toEqual([]);
  });
});
