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
import { BrouillonAnnales, SessionAnnales } from '../annales/session-annales';
import { Depot } from '../../donnees/depot';
import { PARAMETRES } from '../../donnees/initialisation';
import { SuiviRevision } from '../suivi/suivi-revision';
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
  /** S2 à 14:00 : l'écran bureau propose les deux sujets ; `commencer` ouvre le premier (« Commencer » ou « Reprendre »). */
  const ouvrirS2 = async (commencer = true) => {
    await ouvrir(s2Json);
    http.expectOne('data/contenus/annales.json').flush(annalesJson);
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(ecran.querySelector('.sujet-carte')).not.toBeNull();
    });
    if (!commencer) return;
    ecran.querySelector<HTMLButtonElement>('.sujet-carte .actions-sujet .plein')!.click();
    await fixture.whenStable();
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

    it('annales : choix entre deux sujets d’examen, puis sujet complet chronométré (1 h 30, 11 questions)', async () => {
      await ouvrirS2(false);
      expect(texte('.titre-choix')).toBe('Choisissez un sujet');
      expect(textes('.sujet-haut h3')).toEqual(['Session principale 2025', 'Rattrapage 2024']);
      expect(textes('.sujets > li:first-child .en-tete-examen li')).toEqual([
        'Durée : 1 h 30',
        'Documents non autorisés',
        'Calculatrice non autorisée',
        'Barème sur 20 · 4 exercices · 11 questions',
      ]);
      // Sur ordinateur, sujet complet : pas de parties.
      expect(ecran.querySelector('.parties')).toBeNull();
      ecran.querySelector<HTMLButtonElement>('.sujet-carte .actions-sujet .plein')!.click();
      await fixture.whenStable();
      expect(texte('.titre-epreuve')).toBe('Session principale 2025');
      expect(texte('.chrono-valeur')).toBe('01:30:00');
      expect(texte('.chrono-sur')).toBe('restant sur 1 h 30');
      expect(textes('.questions .mono')).toEqual(['1a', '1b', '1c', '2a', '2b', '2c', '3a', '3b', '3c', '4a', '4b']);
      expect(enCours()).toBe('1a');
      expect(texte('.fiche-haut .rouge')).toBe('Exercice 1 · Questions de cours');
      expect(texte('.bareme-question')).toBe('2 pts · ≈ 10 min');
      expect(texte('.titre-question')).toBe('Question 1a · question ouverte');
      expect(textes('.enonce strong')).toEqual(['contexte']);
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
      bouton('Suivante')!.click();
      await fixture.whenStable();
      expect(enCours()).toBe('1b');
      const e = await touche('ArrowRight', { altKey: true });
      expect(e.defaultPrevented).toBe(true);
      expect(enCours()).toBe('1c');
      await touche('ArrowRight');
      expect(enCours()).toBe('1c');
      await touche('ArrowLeft', { altKey: true });
      expect(enCours()).toBe('1b');
      [...ecran.querySelectorAll<HTMLButtonElement>('.questions button')][10].click();
      await fixture.whenStable();
      expect(enCours()).toBe('4b');
      // Dernière question : « Rendre la copie » à la place de « Suivante ».
      expect(bouton('Suivante')).toBeUndefined();
      expect(bouton('Rendre la copie')).toBeDefined();
    });

    it('réponse : brouillon modifié, Ctrl+S l’enregistre dans la base locale (à l’heure du scénario), la question passe « rédigée »', async () => {
      await ouvrirS2();
      const zone = ecran.querySelector<HTMLTextAreaElement>('#r-1a')!;
      expect(texte('label[for="r-1a"]')).toBe('Votre réponse');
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
        version: 2,
        sujets: {
          'ip-2025': {
            question: '1a',
            reponses: { '1a': 'Contexte : plateforme, utilisateur, environnement.' },
            chronos: { complet: 0 },
            enregistreA: '14:00',
          },
        },
        dernier: { sujet: 'ip-2025', partie: null },
      });
      await touche('ArrowRight', { altKey: true }, zone);
      expect(textes('.questions .question-etat').slice(0, 2)).toEqual(['rédigée', 'en cours']);
    });

    it('enregistrement automatique 1,5 s après la dernière frappe', async () => {
      await ouvrirS2();
      vi.useFakeTimers();
      try {
        const zone = ecran.querySelector<HTMLTextAreaElement>('#r-1a')!;
        zone.value = 'Première idée';
        zone.dispatchEvent(new Event('input'));
        vi.advanceTimersByTime(1000);
        expect(await brouillonEnBase()).toBeUndefined();
        vi.advanceTimersByTime(600);
        await vi.waitFor(async () => expect((await brouillonEnBase())?.sujets['ip-2025'].reponses).toEqual({ '1a': 'Première idée' }));
      } finally {
        vi.useRealTimers();
      }
    });

    it('rendre la copie : réponses numériques corrigées, note sur 20 enregistrée dans les progrès', async () => {
      await ouvrirS2();
      const ecrire = async (id: string, valeur: string) => {
        [...ecran.querySelectorAll<HTMLButtonElement>('.questions button')].find((b) => b.textContent?.includes(id))!.click();
        await fixture.whenStable();
        const champ = ecran.querySelector<HTMLInputElement>(`#r-${id}`)!;
        champ.value = valeur;
        champ.dispatchEvent(new Event('input'));
        await fixture.whenStable();
      };
      await ecrire('2a', '0,81');
      await ecrire('3c', '75');
      bouton('Rendre la copie maintenant')!.click();
      await fixture.whenStable();
      expect(texte('.consigne')).toMatch(/^Correction automatique : 1,5\/10 pts\./);
      const verdict = (id: string) => texte(`.correction[aria-labelledby="c-${id}"] .verdict-ligne`);
      expect(verdict('2a')).toBe('Juste');
      expect(verdict('3c')).toBe('Faux Attendu : 80');
      expect(texte('.total span')).toBe('Total : 1,5/20 pts · note 1,5/20');
      bouton('Enregistrer ma note')!.click();
      await fixture.whenStable();
      expect(texte('#note-titre')).toBe('Note : 1,5/20');
      await vi.waitFor(() =>
        expect(TestBed.inject(SuiviRevision).resultatsAnnales().at(-1)).toMatchObject({ sujet: 'ip-2025', partie: null, note20: 1.5, total: 20 }),
      );
      bouton('Choisir un autre sujet')!.click();
      await fixture.whenStable();
      expect(texte('.etat-sujet')).toMatch(/Dernière note : 1,5\/20$/);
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

    it('examen demain (R5) : « Ne plus mettre les annales en tête » remplace l’épreuve par l’activité suivante', async () => {
      // S2 avec l'examen demain : R5 met les annales en tête (+30), en plus du bonus du terminal (+20).
      const s2Examen = structuredClone(s2Json) as unknown as Scenario;
      s2Examen.echantillons[0].utilisateur!.examenJours!.valeur = 1;
      await ouvrir(s2Examen);
      http.expectOne('data/contenus/annales.json').flush(annalesJson);
      await vi.waitFor(async () => {
        await fixture.whenStable();
        expect(ecran.querySelector('.sujet-carte')).not.toBeNull();
      });
      expect(texte('.affichage-texte')).toContain('annales chronométrées');

      bouton('Ne plus mettre les annales en tête')!.click();
      await fixture.whenStable();
      // Sans R5, les annales gardaient 20 (ordinateur) contre 0 : elles restaient en tête et rien ne changeait.
      expect(ecran.querySelector('app-epreuve-annales')).toBeNull();
      expect(texte('#recommandee-titre')).toBe('Flashcards · adaptation dynamique');
      expect(texte('.affichage-texte')).toBe(
        'Affichage complet. Ordinateur, lieu calme et 2 heures devant vous : deux colonnes et raccourcis clavier.',
      );
      expect(bouton('Ne plus mettre les annales en tête')).toBeUndefined();
      expect(textes('.autres .activite-titre').slice(-2)).toEqual(['Annales 2025 · sujet complet', 'QCM ciblé · points faibles']);
    });

    it('sur mobile (S1), pas d’écran bureau et les raccourcis ne réagissent pas', async () => {
      await ouvrir(s1Json, 0);
      expect(vue()).toBe('app-ecran-standard');
      await touche('f');
      expect(ecran.querySelector('app-ecran-bureau')).toBeNull();
    });
  });

  it('brouillon déjà enregistré : le sujet se reprend à sa question, avec ses réponses et son temps', async () => {
    await preparer();
    const brouillon: BrouillonAnnales = {
      version: 2,
      sujets: { 'ip-2025': { question: '3a', reponses: { '3a': 'Deux règles ECA' }, chronos: { complet: 720 }, enregistreA: '14:20' } },
      dernier: { sujet: 'ip-2025', partie: null },
    };
    await TestBed.inject(Depot).parametres.enregistrer({ id: PARAMETRES.brouillonAnnales, valeur: brouillon });
    await TestBed.inject(SessionAnnales).recharger();
    await ouvrirS2(false);
    expect(texte('.etat-sujet')).toBe('Commencé : 1/11 questions · 12 min passées');
    expect(bouton('Recommencer')).toBeDefined();
    bouton('Reprendre')!.click();
    await fixture.whenStable();
    expect(enCours()).toBe('3a');
    expect(ecran.querySelector<HTMLTextAreaElement>('#r-3a')!.value).toBe('Deux règles ECA');
    expect(texte('.brouillon')).toBe('Brouillon enregistré à 14:20');
    expect(texte('.chrono-valeur')).toBe('01:18:00');
  });
});
