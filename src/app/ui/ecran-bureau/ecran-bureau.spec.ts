import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import annalesJson from '../../../../public/data/contenus/annales.json';
import s1Json from '../../../../public/data/scenarios/scenario_s1_trajet.json';
import s2Json from '../../../../public/data/scenarios/scenario_s2_bibliotheque.json';

import { donneesCatalogue, donneesRegles } from '../../../testing/fabriques';
import { FauxNavigateur } from '../../../testing/faux-navigateur';
import { LecteurScenario } from '../../context/sources/lecteur-scenario';
import { NAVIGATEUR } from '../../context/sources/navigateur';
import { STOCKAGE, stockageMemoire } from '../../context/sources/stockage';
import { AdaptationService } from '../../engine/adaptation/adaptation.service';
import { Scenario } from '../../modele';
import { BrouillonAnnales } from '../annales/session-annales';
import { Depot } from '../../donnees/depot';
import { ANCIENNES_CLES, PARAMETRES } from '../../donnees/initialisation';
import { servirSuivi } from '../../../testing/depot';
import { EcranEtudiant } from '../ecran-etudiant/ecran-etudiant';

describe('écran PC (S2, bibliothèque) : deux colonnes, annales chronométrées, raccourcis', () => {
  let fixture: ComponentFixture<EcranEtudiant>;
  let lecteur: LecteurScenario;
  let http: HttpTestingController;
  let navigateur: FauxNavigateur;
  let ecran: HTMLElement;

  const texte = (s: string) => ecran.querySelector(s)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const textes = (s: string) => [...ecran.querySelectorAll(s)].map((e) => e.textContent?.replace(/\s+/g, ' ').trim());
  const vue = () => ecran.querySelector('.vue')?.tagName.toLowerCase() ?? null;
  const bouton = (debut: string) =>
    [...ecran.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.replace(/\s+/g, ' ').trim().startsWith(debut));
  const enCours = () => texte('.questions [aria-current="step"] .mono');
  const touche = async (key: string, options: KeyboardEventInit = {}, cible: EventTarget = document) => {
    const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options });
    cible.dispatchEvent(e);
    await fixture.whenStable();
    return e;
  };
  const ouvrir = async (scenario: unknown, etat = 0) => {
    lecteur.charger(scenario as Scenario);
    lecteur.allerA(etat);
    await fixture.whenStable();
  };
  const ouvrirS2 = async () => {
    await ouvrir(s2Json);
    http.expectOne('data/contenus/annales.json').flush(annalesJson);
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(ecran.querySelector('.fiche textarea')).not.toBeNull();
    });
  };

  const brouillonEnBase = async () =>
    (await TestBed.inject(Depot).parametres.lire(PARAMETRES.brouillonAnnales))?.valeur as BrouillonAnnales | undefined;

  /** `ancien` : localStorage de l'ancienne version, repris dans la base au premier lancement. */
  const preparer = async (ancien: Record<string, string> = {}) => {
    navigateur = new FauxNavigateur();
    navigateur.date = new Date(2026, 11, 7, 14, 0, 0);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: NAVIGATEUR, useValue: navigateur },
        { provide: STOCKAGE, useValue: stockageMemoire(ancien) },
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
  };

  afterEach(() => {
    servirSuivi(http);
    http.verify();
  });

  describe('sans brouillon', () => {
    beforeEach(() => preparer());

    it('S2 sur PC : l’écran bureau remplace l’accueil mobile, contexte et affichage complet expliqués', async () => {
      await ouvrirS2();
      expect(vue()).toBe('app-ecran-bureau');
      expect(textes('.puces .puce')).toEqual(['Bibliothèque', '38 dB · calme', 'Wi-Fi', 'Secteur', '2 h devant vous', 'Examen J-10']);
      expect(texte('.affichage-texte')).toBe(
        'Affichage complet. Ordinateur, lieu calme et 2 heures devant vous : annales chronométrées, deux colonnes et raccourcis clavier.',
      );
      expect(bouton('Pourquoi ?')).toBeDefined();
    });

    it('annales chronométrées : 6 questions, chronomètre 1 h 30, énoncé avec passages en gras', async () => {
      await ouvrirS2();
      expect(texte('.surtitre')).toBe('ANNALES 2025 · SUJET COMPLET');
      expect(texte('.chrono-valeur')).toBe('01:30:00');
      expect(texte('.chrono-sur')).toBe('restant sur 1 h 30');
      expect(textes('.questions .mono')).toEqual(['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6']);
      expect(enCours()).toBe('Q1');
      expect(texte('.bareme')).toBe('3 points · ≈ 10 min');
      expect(textes('.enonce strong')).toEqual(['contexte']);
      expect(texte('.enonce')).toMatch(/^Définissez la notion de contexte\. Donnez/);
      expect(bouton('Précédente')!.disabled).toBe(true);
    });

    it('colonne de droite : plan des 2 heures, progression par chapitre, raccourcis', async () => {
      await ouvrirS2();
      expect(texte('#plan-titre')).toBe('Plan des 2 heures');
      expect(textes('.plan li')).toEqual([
        '14:00 Annales chronométrées 90 min',
        '15:30 Pause 10 min',
        '15:40 Correction et points faibles 20 min',
      ]);
      expect(ecran.querySelectorAll('.chapitre [role="progressbar"]').length).toBe(donneesCatalogue().chapitres.length);
      expect(textes('.raccourci kbd')).toEqual(['Alt →', 'Alt ←', 'Ctrl S', 'F']);
    });

    it('navigation : boutons, Alt+→, Alt+← ; une flèche seule ne fait rien', async () => {
      await ouvrirS2();
      bouton('Question suivante')!.click();
      await fixture.whenStable();
      expect(enCours()).toBe('Q2');
      const e = await touche('ArrowRight', { altKey: true });
      expect(e.defaultPrevented).toBe(true);
      expect(enCours()).toBe('Q3');
      await touche('ArrowRight');
      expect(enCours()).toBe('Q3');
      await touche('ArrowLeft', { altKey: true });
      expect(enCours()).toBe('Q2');
      [...ecran.querySelectorAll<HTMLButtonElement>('.questions button')][5].click();
      await fixture.whenStable();
      expect(enCours()).toBe('Q6');
      // Dernière question : « Terminer l'épreuve » à la place de « Question suivante ».
      expect(bouton('Question suivante')).toBeUndefined();
      expect(bouton("Terminer l'épreuve")).toBeDefined();
    });

    it('réponse : brouillon modifié, Ctrl+S l’enregistre dans la base locale (à l’heure du scénario), la question passe « rédigée »', async () => {
      await ouvrirS2();
      const zone = ecran.querySelector<HTMLTextAreaElement>('#reponse-q1')!;
      expect(texte('label[for="reponse-q1"]')).toBe('Votre réponse');
      zone.value = 'Contexte : plateforme, utilisateur, environnement.';
      zone.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      expect(texte('.brouillon')).toBe('Brouillon modifié · enregistrement automatique');
      // Une seule horloge : celle du scénario (arrêtée sur l'état 14:00), pas celle du système.
      navigateur.date = new Date(2026, 11, 7, 14, 12, 0);
      const e = await touche('s', { ctrlKey: true }, zone);
      expect(e.defaultPrevented).toBe(true);
      expect(texte('.brouillon')).toBe('Brouillon enregistré à 14:00');
      expect(await brouillonEnBase()).toEqual({
        question: 1,
        reponses: { '1': 'Contexte : plateforme, utilisateur, environnement.' },
        enregistreA: '14:00',
      });
      await touche('ArrowRight', { altKey: true }, zone);
      expect(textes('.questions .question-etat').slice(0, 2)).toEqual(['rédigée', 'en cours']);
    });

    it('enregistrement automatique 1,5 s après la dernière frappe', async () => {
      await ouvrirS2();
      vi.useFakeTimers();
      try {
        const zone = ecran.querySelector<HTMLTextAreaElement>('#reponse-q1')!;
        zone.value = 'Première idée';
        zone.dispatchEvent(new Event('input'));
        vi.advanceTimersByTime(1000);
        expect(await brouillonEnBase()).toBeUndefined();
        vi.advanceTimersByTime(600);
        await vi.waitFor(async () => expect((await brouillonEnBase())?.reponses).toEqual({ '1': 'Première idée' }));
      } finally {
        vi.useRealTimers();
      }
    });

    it('F : mode concentration (colonne de droite masquée), ignoré pendant la saisie', async () => {
      await ouvrirS2();
      await touche('f');
      expect(ecran.querySelector('app-ecran-bureau')!.classList).toContain('concentration');
      expect(ecran.querySelector('.cote')).toBeNull();
      expect(texte('.concentration-note')).toBe('MODE CONCENTRATION · F pour revenir');
      await touche('f', {}, ecran.querySelector('textarea')!);
      expect(ecran.querySelector('.cote')).toBeNull();
      await touche('F');
      expect(ecran.querySelector('.cote')).not.toBeNull();
    });

    it('sur mobile (S1), pas d’écran bureau et les raccourcis ne réagissent pas', async () => {
      await ouvrir(s1Json, 0);
      expect(vue()).toBe('app-ecran-standard');
      await touche('f');
      expect(ecran.querySelector('app-ecran-bureau')).toBeNull();
    });
  });

  it('brouillon déjà enregistré : la réponse et la question reviennent après rechargement', async () => {
    await preparer({ [ANCIENNES_CLES.annales]: JSON.stringify({ question: 3, reponses: { '3': 'Deux règles ECA' }, enregistreA: '14:20' }) });
    await ouvrirS2();
    expect(enCours()).toBe('Q3');
    expect(ecran.querySelector<HTMLTextAreaElement>('#reponse-q3')!.value).toBe('Deux règles ECA');
    expect(texte('.brouillon')).toBe('Brouillon enregistré à 14:20');
  });
});
