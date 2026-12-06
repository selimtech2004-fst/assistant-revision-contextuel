import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import annalesJson from '../../../../public/data/contenus/annales.json';
import qcmJson from '../../../../public/data/contenus/qcm.json';
import resumesJson from '../../../../public/data/contenus/resumes.json';
import s1Json from '../../../../public/data/scenarios/scenario_s1_trajet.json';

import { donneesCatalogue, donneesRegles } from '../../../testing/fabriques';
import { FausseSynthese } from '../../../testing/fausse-synthese';
import { FauxNavigateur } from '../../../testing/faux-navigateur';
import { LecteurScenario } from '../../context/sources/lecteur-scenario';
import { NAVIGATEUR } from '../../context/sources/navigateur';
import { STOCKAGE, stockageMemoire } from '../../context/sources/stockage';
import { AdaptationService } from '../../engine/adaptation/adaptation.service';
import { PaquetQcm, Scenario } from '../../modele';
import { BrouillonAnnales } from '../annales/session-annales';
import { Depot } from '../../donnees/depot';
import { PARAMETRES } from '../../donnees/initialisation';
import { servirSuivi } from '../../../testing/depot';
import { SYNTHESE_VOCALE } from '../audio/synthese-vocale';
import { EcranEtudiant } from './ecran-etudiant';

const qcm = qcmJson as PaquetQcm;

describe('activités jouables : QCM, résumé, écoute, annales sur téléphone', () => {
  let fixture: ComponentFixture<EcranEtudiant>;
  let lecteur: LecteurScenario;
  let http: HttpTestingController;
  let synthese: FausseSynthese;
  let ecran: HTMLElement;

  const racine = () => ecran.querySelector<HTMLElement>('.ecran')!;
  const vue = () => ecran.querySelector('.vue')?.tagName.toLowerCase() ?? null;
  const texte = (s: string) => ecran.querySelector(s)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const textes = (s: string) => [...ecran.querySelectorAll(s)].map((e) => e.textContent?.replace(/\s+/g, ' ').trim());
  const bouton = (libelle: string) =>
    [...ecran.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.replace(/\s+/g, ' ').trim().startsWith(libelle) || b.getAttribute('aria-label') === libelle,
    );
  const cliquer = async (libelle: string) => {
    const b = bouton(libelle);
    if (!b) throw new Error(`Bouton introuvable : ${libelle}`);
    b.click();
    await fixture.whenStable();
  };
  const ouvrir = async (etat: number) => {
    lecteur.charger(s1Json as unknown as Scenario);
    lecteur.allerA(etat);
    await fixture.whenStable();
  };
  const servir = async (fichier: string, corps: object) => {
    http.expectOne(`data/contenus/${fichier}`).flush(corps);
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(ecran.querySelector('.chargement')).toBeNull();
    });
  };

  beforeEach(async () => {
    synthese = new FausseSynthese();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: NAVIGATEUR, useValue: new FauxNavigateur() },
        { provide: STOCKAGE, useValue: stockageMemoire() },
        { provide: SYNTHESE_VOCALE, useValue: synthese },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const service = TestBed.inject(AdaptationService);
    service.configurer(donneesRegles(), donneesCatalogue());
    lecteur = TestBed.inject(LecteurScenario);
    service.ecouter(lecteur);
    fixture = TestBed.createComponent(EcranEtudiant);
    ecran = fixture.nativeElement;
    await fixture.whenStable();
  });

  afterEach(() => {
    servirSuivi(http);
    http.verify();
  });

  it('QCM : correction immédiate avec l’explication, puis le score et les questions à revoir', async () => {
    await ouvrir(0);
    await cliquer('QCM ciblé · points faibles');
    expect(vue()).toBe('app-ecran-qcm');
    expect(texte('.chargement')).toBe('Chargement des questions…');
    await servir('qcm.json', qcm);
    expect(texte('.compteur')).toBe('QUESTION 1 / 10');
    expect(texte('.fiche-haut .chapitre')).toBe('CH. 11 · ADAPTATION DYNAMIQUE');
    expect(texte('.enonce')).toBe('Dans une règle ECA, que désigne le « C » ?');
    expect(bouton('CHOISISSEZ UNE RÉPONSE')!.disabled).toBe(true);

    await cliquer('B La condition qui doit être vraie pour agir');
    expect(texte('.verdict')).toBe('Bonne réponse.');
    expect(texte('.explication')).toContain('Événement, Condition, Action');
    expect(texte('.choix-bouton.juste .texte-choix')).toBe('La condition qui doit être vraie pour agir');
    // Une seule réponse par question.
    await cliquer('A Le contexte mesuré par les capteurs');
    expect(ecran.querySelector('.choix-bouton.faux')).toBeNull();
    await cliquer('QUESTION SUIVANTE');

    expect(texte('.compteur')).toBe('QUESTION 2 / 10');
    expect(document.activeElement?.id).toBe('qcm-enonce');
    await cliquer('A Utilisateur');
    expect(texte('.verdict')).toBe('Pas tout à fait : la bonne réponse est B.');
    expect(texte('.choix-bouton.faux .texte-choix')).toBe('Utilisateur');
    expect(texte('.choix-bouton.juste .texte-choix')).toBe('Plateforme');
    expect(ecran.querySelectorAll('.segments .faite, .segments .fausse')).toHaveLength(2);

    // Le reste au clavier : la touche de la bonne lettre, puis flèche droite.
    for (const q of qcm.questions.slice(2)) {
      await cliquer('QUESTION SUIVANTE').catch(() => cliquer('VOIR LE SCORE'));
      const hote = ecran.querySelector('app-ecran-qcm')!;
      hote.dispatchEvent(new KeyboardEvent('keydown', { key: 'ABCD'[q.bonne], bubbles: true }));
      await fixture.whenStable();
      expect(texte('.verdict')).toBe('Bonne réponse.');
    }
    expect(bouton('VOIR LE SCORE')).toBeDefined();
    ecran.querySelector('app-ecran-qcm')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await fixture.whenStable();

    expect(texte('.compteur')).toBe('QCM TERMINÉ');
    expect(texte('.score')).toBe('9/10 bonnes réponses');
    expect(texte('.fin-texte')).toBe('Bien : quelques points à revoir.');
    expect(textes('.liste-fin li')).toEqual(['Le niveau de batterie appartient à quelle dimension du contexte ? Réponse : B · Plateforme']);
    await cliquer('RECOMMENCER');
    expect(texte('.compteur')).toBe('QUESTION 1 / 10');
    await cliquer('Quitter le QCM');
    expect(vue()).toBe('app-ecran-standard');
  });

  it('dans le bus : « QCM rapide », 5 questions', async () => {
    await ouvrir(2);
    await cliquer('Autre option : QCM rapide');
    expect(vue()).toBe('app-ecran-qcm');
    await servir('qcm.json', qcm);
    expect(texte('.compteur')).toBe('QUESTION 1 / 5');
    expect(ecran.querySelectorAll('.segments span')).toHaveLength(5);
  });

  it('résumé : une page par chapitre, ouverte sur celui de l’activité ; gros texte quand le mode transport arrive', async () => {
    await ouvrir(0);
    await cliquer('Résumé express · ch. 11');
    expect(vue()).toBe('app-ecran-resume');
    await servir('resumes.json', resumesJson);
    expect(texte('.compteur')).toBe('RÉSUMÉ · CH. 11');
    expect(texte('.droite')).toBe('4 / 6');
    expect(texte('.surtitre')).toBe('CH. 11 · ADAPTATION DYNAMIQUE');
    expect(texte('.page h1')).toBe('Résumé express · adaptation dynamique');
    expect(ecran.querySelectorAll('.essentiel li')).toHaveLength(3);
    expect(ecran.querySelectorAll('.paragraphe')).toHaveLength(3);
    expect(ecran.querySelector('.lecteur')).toBeNull();
    await cliquer('CH. 12 →');
    expect(texte('.page h1')).toBe('Simuler le contexte');
    expect(textes('.paire button')).toEqual(['← CH. 11', 'CH. 13 →']);

    lecteur.suivant();
    lecteur.suivant();
    await fixture.whenStable();
    expect(racine().dataset['mode']).toBe('transport');
    expect(vue()).toBe('app-ecran-resume');
    expect(ecran.querySelector('app-ecran-resume')!.classList).toContain('grand');
  });

  it('écoute : lecture, vitesse, pause ; le bus bruyant (82 dB) coupe la voix et désactive la lecture', async () => {
    await ouvrir(1);
    await cliquer('Résumé audio · le contexte');
    expect(vue()).toBe('app-ecran-resume');
    await servir('resumes.json', resumesJson);
    expect(texte('.compteur')).toBe('ÉCOUTE · CH. 8');
    expect(texte('.droite')).toBe('1 / 6');
    expect(texte('.etat-lecture')).toBe('Prêt à lire · 9 phrases');

    await cliquer('LECTURE');
    expect(synthese.dites).toEqual([{ texte: 'Chapitre 8, Le contexte et sa modélisation.', vitesse: 1 }]);
    expect(texte('.etat-lecture')).toBe('Lecture · phrase 1 / 9');
    synthese.terminer();
    await fixture.whenStable();
    expect(texte('.paragraphe.lu')).toContain('Le contexte regroupe les informations');
    await cliquer('Vitesse 1,25×');
    expect(synthese.dites.at(-1)!.vitesse).toBe(1.25);
    expect(bouton('Vitesse 1,25×')!.getAttribute('aria-pressed')).toBe('true');
    await cliquer('PAUSE');
    expect(texte('.etat-lecture')).toBe('En pause · phrase 2 / 9');
    await cliquer('REPRENDRE');
    expect(texte('.etat-lecture')).toBe('Lecture · phrase 2 / 9');

    // 08:42 : bus à 82 dB, le son est interdit.
    const coupures = synthese.coupures;
    lecteur.suivant();
    await fixture.whenStable();
    expect(synthese.coupures).toBeGreaterThan(coupures);
    expect(vue()).toBe('app-ecran-resume');
    expect(texte('.etat-lecture')).toBe('Écoute interdite : bruit trop fort (82 dB). Le texte reste lisible ci-dessous.');
    expect(bouton('REPRENDRE')!.disabled).toBe(true);
    await cliquer('Fermer l’écoute');
    expect(vue()).toBe('app-ecran-transport');
  });

  it('annales sur téléphone : une question par écran, même brouillon que sur PC, bilan à la fin', async () => {
    await ouvrir(0);
    await cliquer('Commencer les annales');
    expect(vue()).toBe('app-ecran-annales');
    await servir('annales.json', annalesJson);
    // Partie 1 (20 min) : questions 1 et 2.
    expect(texte('.compteur')).toBe('QUESTION 1 / 2');
    expect(textes('.fiche-haut span')).toEqual(['Q1 · CH. 8', '3 PTS · 10 MIN']);
    expect(texte('.enonce strong')).toBe('contexte');
    expect(bouton('PRÉCÉDENTE')!.disabled).toBe(true);
    expect(texte('.droite')).toBe('00:00:00');

    const reponse = ecran.querySelector<HTMLTextAreaElement>('textarea')!;
    reponse.value = 'Le contexte : toute information sur la situation.';
    reponse.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(texte('.brouillon')).toBe('Brouillon modifié · enregistrement automatique');
    await cliquer('SUIVANTE');
    expect(texte('.compteur')).toBe('QUESTION 2 / 2');
    expect(ecran.querySelector<HTMLTextAreaElement>('textarea')!.value).toBe('');
    await cliquer('TERMINER');

    expect(texte('.compteur')).toBe('BILAN');
    expect(texte('.score')).toBe('1/2 questions répondues');
    expect(textes('.ligne-question')).toEqual(['Question 1 · 3 pts répondue', 'Question 2 · 3 pts sans réponse']);
    const brouillon = (await TestBed.inject(Depot).parametres.lire(PARAMETRES.brouillonAnnales))?.valeur as BrouillonAnnales;
    expect(brouillon.reponses).toEqual({ 1: 'Le contexte : toute information sur la situation.' });
    await cliquer('Question 1 · 3 pts');
    expect(ecran.querySelector<HTMLTextAreaElement>('textarea')!.value).toBe('Le contexte : toute information sur la situation.');
    await cliquer('Quitter les annales');
    expect(vue()).toBe('app-ecran-standard');
  });

  it('plus aucune activité n’affiche « Contenu non simulé » : chacune ouvre son écran', async () => {
    await ouvrir(0);
    const attendu: Record<string, string> = {
      'annales-2025': 'app-ecran-annales',
      'qcm-points-faibles': 'app-ecran-qcm',
      'flashcards-ch11': 'app-ecran-flashcard',
      'audio-ch8': 'app-ecran-resume',
      'resume-express-ch11': 'app-ecran-resume',
    };
    const shell = fixture.componentInstance as unknown as { commencer(id: string): void; accueil(): void };
    for (const activite of donneesCatalogue().activites) {
      shell.commencer(activite.id);
      await fixture.whenStable();
      expect(vue()).toBe(attendu[activite.id]);
      expect(ecran.textContent).not.toContain('non simulé');
      shell.accueil();
      await fixture.whenStable();
    }
    for (const requete of http.match(() => true)) requete.flush({});
  });
});
