import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import flashcardsJson from '../../../public/data/contenus/flashcards.json';
import qcmJson from '../../../public/data/contenus/qcm.json';
import resumesJson from '../../../public/data/contenus/resumes.json';
import s1Json from '../../../public/data/scenarios/scenario_s1_trajet.json';

import { servirSuivi } from '../../testing/depot';
import { donneesCatalogue, donneesRegles } from '../../testing/fabriques';
import { FausseSynthese } from '../../testing/fausse-synthese';
import { FauxNavigateur } from '../../testing/faux-navigateur';
import { LecteurScenario } from '../context/sources/lecteur-scenario';
import { NAVIGATEUR } from '../context/sources/navigateur';
import { STOCKAGE, stockageMemoire } from '../context/sources/stockage';
import { FOURNISSEURS_DEMONSTRATION } from '../demo/fournisseurs-demo';
import { AdaptationService } from '../engine/adaptation/adaptation.service';
import { ConfigurationInterface, EtapeAssistant, Scenario } from '../modele';
import { SYNTHESE_VOCALE } from './audio/synthese-vocale';
import { espaceSurCommande, saisieEnCours, toucheIgnoree } from './clavier';
import { adaptationsEnVigueur } from './contexte-lateral/contexte-lateral';
import { EcranEtudiant } from './ecran-etudiant/ecran-etudiant';

/**
 * Ordinateur (partie 5) : QCM, flashcards, résumé express et résumé audio ont un panneau latéral (progression,
 * contexte, raccourcis) ; Activités et Progrès se rangent en deux colonnes. La mise en page elle-même (≥ 1024 px)
 * est une requête de conteneur, vérifiée dans le navigateur ; ici, le contenu du panneau et les raccourcis clavier,
 * écoutés sur tout le document.
 */
describe('deux colonnes sur ordinateur : panneau latéral et raccourcis clavier', () => {
  let fixture: ComponentFixture<EcranEtudiant>;
  let lecteur: LecteurScenario;
  let http: HttpTestingController;
  let synthese: FausseSynthese;
  let ecran: HTMLElement;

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
    http.expectOne(`data/contenus/${fichier}`).flush(structuredClone(corps));
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(ecran.querySelector('.chargement')).toBeNull();
    });
  };
  /** Une touche pressée hors de l'écran (focus sur la page) : l'écouteur est sur le document. */
  const touche = async (key: string, cible: EventTarget = document.body) => {
    cible.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await fixture.whenStable();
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
        ...FOURNISSEURS_DEMONSTRATION,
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

  it('QCM : panneau (progression, contexte, raccourcis) ; 1–4 et Entrée sur tout le document, pas dans un champ ni sous une fenêtre', async () => {
    await ouvrir(0);
    await cliquer('QCM ciblé · points faibles');
    await servir('qcm.json', qcmJson);
    expect(vue()).toBe('app-ecran-qcm');
    // La question et son bouton restent dans la colonne de l'activité, le panneau à côté.
    expect(ecran.querySelector('app-ecran-qcm > .colonne .enonce')).not.toBeNull();
    expect(ecran.querySelector('app-ecran-qcm > .colonne .suivante')).not.toBeNull();
    expect(ecran.querySelector('app-ecran-qcm > aside.panneau')).not.toBeNull();
    expect(textes('.panneau .chiffres dt')).toEqual(['Répondues', 'Justes', 'À revoir']);
    expect(textes('.panneau .chiffres dd')).toEqual(['0/10', '0', '0']);
    expect(ecran.querySelectorAll('.panneau .etats li')).toHaveLength(10);
    expect(ecran.querySelector('.panneau .etats li')!.getAttribute('aria-current')).toBe('step');
    expect(textes('.panneau .puces-contexte li')).toEqual(['Maison', '35 dB', 'Wi-Fi', '22 %']);
    expect(textes('.panneau .note-panneau')).toEqual(['Mode standard']);
    expect(textes('.panneau .raccourcis dd')).toEqual(['Répondre (ou A à D)', 'Question suivante']);
    expect(textes('.panneau .raccourcis dt kbd')).toEqual(['1', '2', '3', '4', '→', 'Entrée']);

    // Une touche tapée dans un champ (recherche de la console, saisie…) ne répond pas.
    const champ = document.createElement('input');
    document.body.appendChild(champ);
    await touche('1', champ);
    champ.remove();
    expect(texte('.verdict')).toBe('');

    // 2 = B, la bonne réponse ; Entrée passe à la suite.
    await touche('2');
    expect(texte('.verdict')).toBe('Bonne réponse.');
    expect(textes('.panneau .chiffres dd')).toEqual(['1/10', '1', '0']);
    await touche('Enter');
    expect(texte('.compteur')).toBe('QUESTION 2 / 10');
    // 1 = A, fausse : la case de la question 1 est juste, celle de la 2 fausse.
    await touche('1');
    expect(texte('.verdict')).toBe('Pas tout à fait : la bonne réponse est B.');
    expect([...ecran.querySelectorAll('.panneau .etats li')].slice(0, 3).map((l) => l.className)).toEqual(['faite', 'fausse', 'a-venir']);
    expect(texte('.panneau .etats li.fausse .visuellement-cache')).toBe('Question 2 : fausse');
    await touche('ArrowRight');
    expect(texte('.compteur')).toBe('QUESTION 3 / 10');

    // Une fenêtre au-dessus (écran inerte) : les touches ne passent pas.
    ecran.querySelector('.plan')!.setAttribute('inert', '');
    await touche('1');
    expect(texte('.verdict')).toBe('');
    ecran.querySelector('.plan')!.removeAttribute('inert');
    await touche('1');
    expect(texte('.verdict')).not.toBe('');
  });

  it('flashcards : Espace retourne la carte, ← et → répondent ; le panneau compte et liste les cartes à revoir', async () => {
    await ouvrir(2);
    await cliquer('Commencer : Flashcards · adaptation dynamique');
    http.expectOne('data/contenus/flashcards.json').flush(structuredClone(flashcardsJson));
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(texte('.compteur')).toBe('CARTE 1 / 10');
    });
    const fiche = () => ecran.querySelector<HTMLButtonElement>('.fiche-bouton')!;
    expect(textes('.panneau .chiffres dd')).toEqual(['0', '0', '10']);
    expect(textes('.panneau .note-panneau')).toEqual(['Mode transport : écran simplifié, activités courtes', 'Son coupé : activités visuelles']);
    expect(textes('.panneau .raccourcis dd')).toEqual(['Retourner la carte', 'À revoir', 'Je sais']);

    await touche(' ');
    expect(fiche().classList).toContain('retournee');
    // Espace sur un bouton l'active déjà lui-même : le raccourci ne retourne pas la fiche une deuxième fois.
    await touche(' ', bouton('JE SAIS')!);
    expect(fiche().classList).toContain('retournee');

    await touche('ArrowRight');
    expect(texte('.compteur')).toBe('CARTE 2 / 10');
    expect(fiche().classList).not.toContain('retournee');
    await touche('ArrowLeft');
    expect(texte('.compteur')).toBe('CARTE 3 / 10');
    expect(textes('.panneau .chiffres dd')).toEqual(['1', '1', '8']);
    expect([...ecran.querySelectorAll('.panneau .etats li')].slice(0, 4).map((l) => l.className)).toEqual(['faite', 'revoir', 'courante', 'a-venir']);
    expect(texte('#cartes-a-revoir')).toBe('À revoir');
    expect(textes('.panneau .bloc-panneau:nth-of-type(2) .note-panneau')).toEqual([flashcardsJson.cartes[1].question]);
  });

  it('résumé express : sommaire des chapitres dans le panneau, ← → changent de chapitre', async () => {
    await ouvrir(0);
    await cliquer('Résumé express · ch. 11');
    await servir('resumes.json', resumesJson);
    expect(textes('.sommaire .mono')).toEqual(['CH. 8', 'CH. 9', 'CH. 10', 'CH. 11', 'CH. 12', 'CH. 13']);
    expect(texte('.sommaire [aria-current="page"]')).toBe('CH. 11 Résumé express · adaptation dynamique');
    expect(texte('.panneau p.note-panneau')).toBe('1 chapitre lu sur 6');
    expect(textes('.panneau .raccourcis dd')).toEqual(['Chapitre précédent ou suivant']);

    await touche('ArrowRight');
    expect(texte('.page h1')).toBe('Simuler le contexte');
    expect(texte('.sommaire [aria-current="page"] .mono')).toBe('CH. 12');
    await touche('ArrowLeft');
    await touche('ArrowLeft');
    expect(texte('.compteur')).toBe('RÉSUMÉ · CH. 10');

    await cliquer('CH. 8 Le contexte et sa modélisation');
    expect(texte('.page h1')).toBe('Le contexte et sa modélisation');
    expect(texte('.panneau p.note-panneau')).toBe('4 chapitres lus sur 6');
    expect(document.activeElement?.classList).toContain('page');
  });

  it('résumé audio : Espace lance et met en pause la lecture', async () => {
    await ouvrir(1);
    await cliquer('Résumé audio · le contexte');
    await servir('resumes.json', resumesJson);
    expect(textes('.panneau .raccourcis dd')).toEqual(['Chapitre précédent ou suivant', 'Lecture ou pause']);
    await touche(' ');
    expect(synthese.dites).toHaveLength(1);
    expect(texte('.etat-lecture')).toBe('Lecture · phrase 1 / 9');
    await touche(' ');
    expect(texte('.etat-lecture')).toBe('En pause · phrase 1 / 9');
  });

  it('Activités et Progrès : deux colonnes sur ordinateur, l’ordre d’une colonne gardé sur téléphone', async () => {
    await ouvrir(0);
    await cliquer('Activités');
    expect(vue()).toBe('app-ecran-activites');
    const corps = ecran.querySelector('app-ecran-activites .corps.deux-colonnes')!;
    expect([...corps.children].map((e) => e.className)).toEqual(['col-laterale', 'col-contenu', 'boutons']);
    expect(corps.querySelector('.col-laterale .mes-cartes')).not.toBeNull();
    expect(corps.querySelector('.col-contenu #catalogue-titre')).not.toBeNull();
    // Le contexte n'apparaît que sur ordinateur, dans la colonne de droite.
    expect(textes('.col-laterale .seulement-large .puces-contexte li')).toEqual(['Maison', '35 dB', 'Wi-Fi', '22 %']);

    await cliquer("Retour à l'accueil");
    await cliquer('Progrès');
    expect(vue()).toBe('app-ecran-progres');
    expect(textes('app-ecran-progres .col-contenu h2')).toEqual(['Par chapitre', 'Cartes à revoir']);
    expect(textes('app-ecran-progres .col-laterale h2')).toEqual(['QCM', 'Annales', 'Historique des séances']);
  });
});

describe('panneau latéral et clavier : fonctions', () => {
  /** Seule la configuration compte pour les adaptations en vigueur. */
  const etapeDe = (c: Partial<ConfigurationInterface>) =>
    ({ configuration: { mode: 'standard', son: true, horsLigne: false, economie: false, affichageSur: false, ...c } }) as unknown as EtapeAssistant;

  it('adaptations en vigueur : mode, son, réseau, économie ; affichage sûr d’abord', () => {
    const etape = etapeDe({ mode: 'transport', son: false, horsLigne: true, economie: true });
    expect(adaptationsEnVigueur(etape)).toEqual([
      'Mode transport : écran simplifié, activités courtes',
      'Son coupé : activités visuelles',
      'Hors ligne : contenus téléchargés seulement',
      'Mode économie : animations coupées',
    ]);
    expect(adaptationsEnVigueur(etapeDe({ mode: 'soir' }))).toEqual(['Mode soir : écran chaud, relecture sans nouvel exercice']);
    expect(adaptationsEnVigueur(etapeDe({ affichageSur: true }))[0]).toBe('Affichage sûr : contexte incertain, aucune adaptation');
  });

  it('touches ignorées : champ de saisie, Ctrl, Alt, Cmd, déjà prise, écran inerte ; Espace sur une commande', () => {
    const hote = document.createElement('div');
    const champ = document.createElement('textarea');
    const bouton = document.createElement('button');
    hote.append(champ, bouton);
    document.body.appendChild(hote);
    const evenement = (init: KeyboardEventInit, cible: EventTarget) => {
      const e = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
      Object.defineProperty(e, 'target', { value: cible });
      return e;
    };
    expect(saisieEnCours(champ)).toBe(true);
    expect(toucheIgnoree(evenement({ key: '1' }, champ), hote)).toBe(true);
    expect(toucheIgnoree(evenement({ key: '1', ctrlKey: true }, document.body), hote)).toBe(true);
    expect(toucheIgnoree(evenement({ key: 'ArrowRight', altKey: true }, document.body), hote)).toBe(true);
    expect(toucheIgnoree(evenement({ key: '1' }, document.body), hote)).toBe(false);
    hote.setAttribute('inert', '');
    expect(toucheIgnoree(evenement({ key: '1' }, document.body), hote)).toBe(true);
    hote.removeAttribute('inert');
    expect(espaceSurCommande(evenement({ key: ' ' }, bouton))).toBe(true);
    expect(espaceSurCommande(evenement({ key: ' ' }, document.body))).toBe(false);
    hote.remove();
  });
});
