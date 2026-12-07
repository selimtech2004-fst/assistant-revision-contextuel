import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import flashcardsJson from '../../../../public/data/contenus/flashcards.json';
import resumesJson from '../../../../public/data/contenus/resumes.json';
import s1Json from '../../../../public/data/scenarios/scenario_s1_trajet.json';
import s3Json from '../../../../public/data/scenarios/scenario_s3_soir.json';
import s4Json from '../../../../public/data/scenarios/scenario_s4_erreurs.json';

import { FaussesAlertes, fournirAlertes } from '../../../testing/alertes';
import { donneesCatalogue, donneesRegles, etat, scenarioDe } from '../../../testing/fabriques';
import { FauxNavigateur } from '../../../testing/faux-navigateur';
import { LecteurScenario } from '../../context/sources/lecteur-scenario';
import { NAVIGATEUR } from '../../context/sources/navigateur';
import { ProfilEtudiant } from '../../context/sources/profil-etudiant';
import { STOCKAGE, stockageMemoire } from '../../context/sources/stockage';
import { AdaptationService } from '../../engine/adaptation/adaptation.service';
import { Scenario } from '../../modele';
import { EcranEtudiant } from './ecran-etudiant';
import { servirSuivi } from '../../../testing/depot';
import { fournirFausseCarte } from '../../../testing/carte';
import { FOURNISSEURS_DEMONSTRATION } from '../../demo/fournisseurs-demo';
import { SeanceFlashcards } from '../flashcards/seance-flashcards';
import { Rappels } from '../rappels/rappels.service';

describe('écran de l’étudiant', () => {
  let fixture: ComponentFixture<EcranEtudiant>;
  let service: AdaptationService;
  let lecteur: LecteurScenario;
  let http: HttpTestingController;
  let ecran: HTMLElement;
  let alertes: FaussesAlertes;

  const racine = () => ecran.querySelector<HTMLElement>('.ecran')!;
  const vue = () => ecran.querySelector('.vue')?.tagName.toLowerCase() ?? null;
  const texte = (s: string) => ecran.querySelector(s)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const textes = (s: string) => [...ecran.querySelectorAll(s)].map((e) => e.textContent?.replace(/\s+/g, ' ').trim());
  /** Noms des icônes sous `s`. */
  const icones = (s: string) => [...ecran.querySelectorAll(`${s} app-icone`)].map((i) => i.getAttribute('data-icone'));
  /** La fenêtre ouverte : thème, et l'écran derrière, toujours affiché mais inerte. */
  const fenetre = () => ecran.querySelector<HTMLElement>('.fenetre');
  const derriere = () => ecran.querySelector('.plan > .vue')?.tagName.toLowerCase() ?? null;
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
  const ouvrir = async (scenario: unknown, etat: number) => {
    lecteur.charger(scenario as Scenario);
    lecteur.allerA(etat);
    await fixture.whenStable();
  };

  beforeEach(async () => {
    alertes = new FaussesAlertes();
    TestBed.configureTestingModule({
      providers: [
        fournirFausseCarte(),
        fournirAlertes(alertes),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: NAVIGATEUR, useValue: new FauxNavigateur() },
        { provide: STOCKAGE, useValue: stockageMemoire() },
        // Le téléphone de /demo : l'étudiant fictif des scénarios (progression d'activites.json).
        ...FOURNISSEURS_DEMONSTRATION,
      ],
    });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(AdaptationService);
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

  it('attend un relevé avant d’afficher quoi que ce soit', () => {
    expect(texte('.vide')).toBe('Chargement du scénario…');
  });

  it('08:30 : accueil standard (Seyès, J-3, progression, annales recommandées), fondu de mode prêt', async () => {
    await ouvrir(s1Json, 0);
    expect(racine().dataset['mode']).toBe('standard');
    expect(racine().classList).toContain('transition-mode');
    expect(vue()).toBe('app-ecran-standard');
    expect(ecran.querySelector('app-ecran-standard .entete')!.classList).toContain('seyes');
    expect(textes('.puce')).toEqual(['Maison', '35 dB', 'Wi-Fi', '22 %']);
    expect(texte('.badge-j')).toBe('J-3');
    expect(texte('.progression')).toBe('57 % révisé');
    expect(texte('.recommandee h2')).toBe('Annales 2025 — partie 1');
    expect(texte('.recommandee .principal')).toBe('Commencer les annales');
    expect(bouton('Ne plus mettre les annales en tête')).toBeDefined();
  });

  it('08:42 : mode transport, une grande action, un seul Annuler qui revient au standard', async () => {
    await ouvrir(s1Json, 2);
    expect(racine().dataset['mode']).toBe('transport');
    expect(vue()).toBe('app-ecran-transport');
    expect(texte('.ligne')).toBe('EN TRANSPORT · 25 KM/H · 82 dB · 4G · 20 %');
    expect(texte('.grand')).toBe('FLASHCARDS');
    expect(texte('.sous-titre')).toBe('10 cartes · adaptation dynamique');
    expect(textes('.tableau div')).toEqual(['PROCHAIN COURS09:00', 'DURÉE CONSEILLÉE10 MIN']);
    expect(texte('.autre')).toBe('Autre option : QCM rapide 5 min');
    // 82 dB : son coupé (haut-parleur barré) et sous-titres.
    expect(textes('.reglages span')).toEqual(['Son coupé', 'Sous-titres', 'Texte agrandi', 'Cibles larges']);
    expect(icones('.reglages')).toEqual(['son-coupe', 'sous-titres', 'texte', 'main']);
    expect(textes('.paire button')).toEqual(['Pourquoi ?', 'Annuler']);
    await cliquer('Annuler : Affichage standard');
    expect(racine().dataset['mode']).toBe('standard');
    expect(vue()).toBe('app-ecran-standard');
  });

  it('transport au clavier : C ouvre « Corriger », P « Pourquoi ? », Entrée commence ; rien sous une fenêtre ni sur un bouton', async () => {
    await ouvrir(s1Json, 2);
    const touche = async (key: string, cible: EventTarget = document.body) => {
      cible.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await fixture.whenStable();
    };
    // Colonne de droite sur ordinateur : la barre du bas et les raccourcis.
    expect(textes('.en-vigueur li')).toEqual(['Son coupé', 'Sous-titres', 'Texte agrandi', 'Cibles larges']);
    expect(textes('.raccourcis dt')).toEqual(['Entrée', 'C', 'P']);
    expect(textes('.raccourcis dd')).toEqual(['Commencer', 'Corriger le contexte', 'Pourquoi ?']);

    await touche('c');
    expect(vue()).toBe('app-ecran-question');
    expect(derriere()).toBe('app-ecran-transport');
    // Sous la fenêtre, l'écran est inerte : P et Entrée ne font rien.
    await touche('p');
    await touche('Enter');
    expect(vue()).toBe('app-ecran-question');
    fenetre()!.click();
    await fixture.whenStable();
    expect(fenetre()).toBeNull();

    await touche('P');
    expect(vue()).toBe('app-ecran-pourquoi');
    fenetre()!.click();
    await fixture.whenStable();

    // Avec Ctrl, ou Entrée sur un bouton (qui active ce bouton) : rien.
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', ctrlKey: true, bubbles: true, cancelable: true }));
    await touche('Enter', bouton('Pourquoi ?')!);
    expect(fenetre()).toBeNull();
    expect(vue()).toBe('app-ecran-transport');

    await touche('Enter');
    expect(vue()).toBe('app-ecran-flashcard');
  });

  it('transport : la barre du bas suit le son réel ; « Calme » dans « Corriger » remet le haut-parleur, sans quitter le bus', async () => {
    await ouvrir(s1Json, 2);
    expect(icones('.reglages')[0]).toBe('son-coupe');
    await cliquer('Modifier le contexte détecté');
    expect(fenetre()!.dataset['mode']).toBe('transport');
    expect(derriere()).toBe('app-ecran-transport');
    await cliquer('Calme');
    await cliquer('Confirmer');
    expect(fenetre()).toBeNull();
    expect(vue()).toBe('app-ecran-transport');
    expect(service.configuration()?.son).toBe(true);
    expect(textes('.reglages span')).toEqual(['Son actif', 'Texte agrandi', 'Cibles larges']);
    expect(icones('.reglages')).toEqual(['son', 'texte', 'main']);
    expect(texte('.encadre p')).toBe('Trajet détecté : écran simplifié, activités courtes.');
  });

  it('correction immédiate : « Campus, calme » dans le bus quitte le transport aussitôt ; puce « Contexte fixé par vous » et Déverrouiller', async () => {
    await ouvrir(s1Json, 2);
    expect(racine().dataset['mode']).toBe('transport');
    expect(ecran.querySelector('.verrou')).toBeNull();
    await cliquer('Modifier le contexte détecté');
    expect(textes('.feuille fieldset:last-of-type .segments button')).toEqual(['10 min', 'Jusqu’à ce que je change']);
    expect(bouton('10 min')!.getAttribute('aria-pressed')).toBe('true');
    await cliquer('Campus');
    await cliquer('Calme');
    await cliquer('Confirmer');
    // Le bus roule encore à 25 km/h : pas d'hystérésis pour une réponse de l'étudiant.
    expect(racine().dataset['mode']).toBe('standard');
    expect(vue()).toBe('app-ecran-standard');
    expect(texte('.verrou p')).toBe('Contexte fixé par vous Campus · calme · jusqu’à 08:52');
    expect(service.deroulement().at(-1)!.geste).toEqual({ type: 'corriger', correction: { lieu: 'campus', ambiance: 'calme', verrou: '10-min' } });

    // « Jusqu'à ce que je change » : plus d'heure de fin.
    await cliquer('Modifier le contexte détecté');
    await cliquer('Jusqu’à ce que je change');
    await cliquer('Confirmer');
    expect(texte('.verrou p')).toBe('Contexte fixé par vous Campus · calme · jusqu’à ce que vous changiez');

    // Déverrouiller : les capteurs reprennent la main (GPS « bus », 25 km/h depuis plus de 30 s : R1 revient).
    await cliquer('Déverrouiller');
    expect(ecran.querySelector('.verrou')).toBeNull();
    expect(service.deroulement().at(-1)!.geste).toEqual({ type: 'deverrouiller' });
    expect(service.etape()?.contexte.valeurs.lieu).toBe('bus');
    expect(racine().dataset['mode']).toBe('transport');
  });

  it('fenêtres aux couleurs du mode : « Combien de temps ? » en transport hors ligne (bande hachurée), fermée par le voile ou Échap', async () => {
    await ouvrir(s1Json, 4);
    await cliquer('Combien de temps ?');
    expect(fenetre()!.dataset['mode']).toBe('transport');
    expect(fenetre()!.hasAttribute('data-hors-ligne')).toBe(true);
    expect(derriere()).toBe('app-ecran-transport');
    // Un clic dans la feuille ne ferme rien ; un clic sur le voile, si.
    ecran.querySelector<HTMLElement>('.fenetre [role="dialog"] h1')!.click();
    await fixture.whenStable();
    expect(fenetre()).not.toBeNull();
    fenetre()!.click();
    await fixture.whenStable();
    expect(fenetre()).toBeNull();
    expect(ecran.querySelector('.plan')!.hasAttribute('inert')).toBe(false);
    await cliquer('Combien de temps ?');
    fenetre()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    expect(fenetre()).toBeNull();
  });

  it('« Combien de temps avez-vous ? » : 5, 10, 15, 20 min ; règle le temps disponible, reclasse, et répond toujours', async () => {
    await ouvrir(s1Json, 2);
    await cliquer('Combien de temps ?');
    expect(vue()).toBe('app-ecran-temps');
    expect(texte('#temps-titre')).toBe('Combien de temps avez-vous ?');
    expect(textes('.duree')).toEqual(['5 min', '10 min', '15 min', '20 min']);
    await cliquer('10 min');
    expect(vue()).toBe('app-ecran-transport');
    expect(service.etape()?.contexte.valeurs.tempsDisponibleMin).toBe(10);
    expect(service.configuration()?.seanceCourte).toBe(true);
    expect(texte('.retour p')).toMatch(/^Avec 10 min : .+ en tête · séance courte de 10 cartes/);

    // Même réponse une seconde fois : rien ne change, mais l'écran le dit.
    await cliquer('OK');
    expect(ecran.querySelector('.retour')).toBeNull();
    await cliquer('Combien de temps ?');
    expect(texte('.actuel')).toBe('Votre dernière réponse : il reste 10 min.');
    await cliquer('10 min');
    expect(texte('.retour p')).toMatch(/^Avec 10 min : rien ne change, .+ reste en tête\.$/);
  });

  it('« Pourquoi ? » : règle, valeurs avec confiance, conditions, classement avec scores et exclusions', async () => {
    await ouvrir(s1Json, 2);
    await cliquer('Pourquoi ?');
    expect(vue()).toBe('app-ecran-pourquoi');
    // Fenêtre aux couleurs du mode actif, au-dessus de l'écran transport voilé (jamais un autre écran).
    expect(fenetre()!.dataset['mode']).toBe('transport');
    expect(derriere()).toBe('app-ecran-transport');
    expect(ecran.querySelector('.plan')!.hasAttribute('inert')).toBe(true);
    expect(texte('.feuille h1')).toBe('Pourquoi le mode transport ?');
    expect(textes('.titres .discret')).toEqual([
      'Règle R1 · 08:42 · décidé par le système',
      'Adaptation : présentation + interaction',
    ]);
    expect(textes('.valeur-nom')[0]).toBe('Vitesse · GPS');
    expect(textes('.valeur-texte')[0]).toBe('25 km/h');
    expect(textes('.confiance .mono')[0]).toMatch(/^0,\d\d$/);
    expect(texte('.condition')).toBe('SI vitesse > 15 km/h pendant 30 s ALORS mode transport');
    expect(textes('.activite-nom')[0]).toBe('Flashcards');
    expect(textes('.activite-barre')[0]).toBe('R1 +40 · R1b +20 · mobile +20');
    expect(textes('.activite-score')[0]).toBe('80');
    const annales = textes('.activite-nom').indexOf('Annales 2025');
    expect([textes('.activite-barre')[annales], textes('.activite-score')[annales]]).toEqual(['exclue : 20 min > 18 min · R1 : en déplacement', '—']);
    expect(ecran.querySelectorAll('.activite.exclue .hachure').length).toBeGreaterThan(0);
    expect(textes('.boutons button')).toEqual(['Affichage standard', 'Garder ce mode']);
    await cliquer('Garder ce mode');
    expect(vue()).toBe('app-ecran-transport');
    await cliquer('Pourquoi ?');
    await cliquer('Affichage standard');
    expect(vue()).toBe('app-ecran-standard');
    expect(service.configuration()?.mode).toBe('standard');
  });

  it('flashcards : la carte se retourne, « Je sais » et « À revoir » avancent, la croix revient à l’accueil', async () => {
    await ouvrir(s1Json, 2);
    await cliquer('Commencer : Flashcards · adaptation dynamique');
    expect(vue()).toBe('app-ecran-flashcard');
    expect(texte('.chargement')).toBe('Chargement des cartes…');
    http.expectOne('data/contenus/flashcards.json').flush(flashcardsJson);
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(texte('.compteur')).toBe('CARTE 1 / 10');
    });
    expect(texte('.recto .chapitre')).toBe('CH. 11 · ADAPTATION DYNAMIQUE');
    expect(texte('.question')).toBe("Qu'est-ce qu'une règle ECA ?");
    const fiche = () => ecran.querySelector<HTMLButtonElement>('.fiche-bouton')!;
    expect(fiche().classList).not.toContain('retournee');
    fiche().click();
    await fixture.whenStable();
    expect(fiche().classList).toContain('retournee');
    expect(ecran.querySelector('.recto')!.getAttribute('aria-hidden')).toBe('true');
    expect(ecran.querySelector('.verso')!.getAttribute('aria-hidden')).toBe('false');
    await cliquer('JE SAIS');
    expect(texte('.compteur')).toBe('CARTE 2 / 10');
    expect(fiche().classList).not.toContain('retournee');
    await cliquer('À REVOIR');
    expect(textes('.pied span')).toEqual(['Su : 1', 'À revoir : 1', '≈ 8 min restantes']);
    expect(ecran.querySelectorAll('.segments .faite')).toHaveLength(2);
    await cliquer('Quitter la séance');
    expect(vue()).toBe('app-ecran-transport');
  });

  it('08:45 : bandeau économie sous l’écran en cours, « Activer » coupe les animations', async () => {
    await ouvrir(s1Json, 3);
    expect(vue()).toBe('app-ecran-transport');
    expect(texte('.bandeau h2')).toBe('Activer le mode économie ?');
    expect(texte('.bandeau .etiquette')).toBe('R2 · INITIATIVE MIXTE');
    expect(textes('.bandeau button')).toEqual(['Plus tard', 'Activer']);
    await cliquer('Activer');
    expect(ecran.querySelector('.bandeau')).toBeNull();
    expect(racine().hasAttribute('data-economie')).toBe(true);
    expect(texte('.eco')).toBe('ÉCO');
  });

  it('08:45 : le bandeau économie montre la batterie, ce qui change et ce qui reste', async () => {
    await ouvrir(s1Json, 3);
    expect(texte('.bandeau .pourcent')).toBe('19 %');
    expect(texte('.bandeau-titres p')).toMatch(/^Votre téléphone n'est pas en charge et il vous reste environ \d+ minutes de trajet\.$/);
    expect(textes('.eco-titre')).toEqual(['Ce qui change', 'Ce qui reste']);
    expect(textes('.eco-ligne')).toEqual([
      'Animations coupées',
      'Vidéo et audio masqués',
      'Synchro en pause',
      'Vos flashcards',
      'Votre progression',
      'Le minuteur',
    ]);
    expect(texte('.eco-note')).toBe("Le système propose, vous décidez. Le mode s'arrête dès que le téléphone est en charge.");
  });

  it('08:48 : hors ligne, panneau hachuré, contenus en ligne hachurés et désactivés', async () => {
    await ouvrir(s1Json, 4);
    expect(racine().hasAttribute('data-hors-ligne')).toBe(true);
    expect(texte('.hors-ligne-titre')).toBe('HORS LIGNE');
    expect(ecran.querySelector('.hors-ligne')!.classList).toContain('indisponible');
    expect(texte('.note')).toContain('GPS perdu : dernier état fiable conservé, toujours en transport');
    expect(texte('.disponibles h2')).toBe('DISPONIBLE HORS LIGNE');
    expect(ecran.querySelector('.reprendre')!.getAttribute('aria-label')).toBe('Commencer : Flashcards · adaptation dynamique');
    expect(texte('.reprendre')).toContain('COMMENCER');
    expect(ecran.querySelector('.autre')).toBeNull();
    const indisponibles = [...ecran.querySelectorAll('.indisponibles .element')];
    expect(indisponibles.map((e) => e.querySelector('.element-titre')!.textContent)).toEqual([
      'Annales 2025',
      'Résumé audio',
      'Synchronisation',
    ]);
    expect(indisponibles.every((e) => e.classList.contains('indisponible') && e.getAttribute('aria-disabled') === 'true')).toBe(true);
    expect(textes('.reglages span')).toEqual(['Son coupé', 'Sous-titres', 'Texte agrandi', 'Local']);
  });

  it('08:53 : contexte incertain, « Où êtes-vous ? » au-dessus de l’affichage sûr, Campus suggéré par le GPS', async () => {
    await ouvrir(s1Json, 6);
    expect(vue()).toBe('app-ecran-question');
    expect(fenetre()!.dataset['mode']).toBe('standard');
    expect(derriere()).toBe('app-ecran-standard');
    // La question attend une réponse : le voile ne la ferme pas.
    fenetre()!.click();
    await fixture.whenStable();
    expect(vue()).toBe('app-ecran-question');
    expect(texte('.etiquette')).toBe('CONTEXTE INCERTAIN · CONFIANCE 0,42');
    expect(texte('.choix')).toBe('Campus suggéré par le GPS');
    expect(texte('.feuille p')).toBe('Le GPS indique le campus, mais le Wi-Fi indique la maison. Plutôt que de deviner, on vous demande.');
    expect(textes('.grille .choix span:first-child')).toEqual(['Campus', 'Maison', 'En transport', 'Bibliothèque']);
    // Un seul choix pour tous les véhicules : la même adaptation (R1).
    expect(textes('.grille .choix')[2]).toBe('En transport bus, tram, train, taxi…');
    expect(textes('legend')).toEqual(['Lieu', 'Autour de vous', 'Pendant']);
    await cliquer('Autre lieu');
    expect(ecran.querySelectorAll('.grille .choix').length).toBe(7);
    expect(bouton('Autre lieu')).toBeUndefined();
    expect(bouton('Confirmer')!.disabled).toBe(true);
    await cliquer('Campus');
    expect(bouton('Campus')!.getAttribute('aria-pressed')).toBe('true');
    await cliquer('Confirmer');
    expect(vue()).toBe('app-ecran-standard');
    expect(service.configuration()?.affichageSur).toBe(false);
  });

  it('« Modifier le contexte détecté » : l’étudiant corrige lieu et ambiance puis revient à l’accueil', async () => {
    await ouvrir(s1Json, 0);
    await cliquer('Modifier le contexte détecté');
    expect(vue()).toBe('app-ecran-question');
    expect(texte('.etiquette')).toBe('CORRECTION DU CONTEXTE');
    await cliquer('Bibliothèque');
    await cliquer('Calme');
    await cliquer('Confirmer');
    expect(vue()).toBe('app-ecran-standard');
    expect(service.etape()?.contexte.valeurs.lieu).toBe('bibliotheque');
    await cliquer('Modifier le contexte détecté');
    await cliquer('Retour');
    expect(vue()).toBe('app-ecran-standard');
  });

  it('S3, 22:30 : mode soir, carte « Recommandé ce soir », idées à relire et pause conseillée', async () => {
    await ouvrir(s3Json, 1);
    http.expectOne('data/contenus/resumes.json').flush(resumesJson);
    expect(racine().dataset['mode']).toBe('soir');
    expect(vue()).toBe('app-ecran-standard');
    expect(texte('.date')).toBe('MODE SOIR · ÉCRAN CHAUD');
    const lignesTitre = [...ecran.querySelector('.titre h1')!.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE);
    expect(lignesTitre.map((n) => n.textContent!.trim()).filter(Boolean)).toEqual(['Dernière', 'ligne droite.']);
    expect(ecran.querySelector('.progression')).toBeNull();
    expect(texte('.recommande')).toBe('Recommandé ce soir');
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(texte('#idees-titre')).toMatch(/^\d idées? à relire avant de dormir$/);
    });
    expect(textes('.idees li .mono')[0]).toBe('01');
    expect(texte('.pause-titre')).toBe('Pause conseillée à 22:55');
  });

  it('S4, micro refusé : bandeau « Lieu bruyant ? », audio exclu, « Calme » rend l’audio', async () => {
    await ouvrir(s4Json, 2);
    expect(texte('.bandeau h2')).toBe('Lieu bruyant ?');
    expect(textes('.activite .raison').join(' ')).toContain("bruit inconnu : pas d'audio par sécurité");
    expect(textes('.bandeau button')).toEqual(['Ignorer', 'Calme', 'Bruyant']);
    await cliquer('Calme');
    expect(ecran.querySelector('.bandeau')).toBeNull();
    expect(service.configuration()?.son).toBe(true);
  });

  it('08:58 : fin de session en plein écran ; « Me le rappeler plus tard » ouvre les choix, le rappel ferme la proposition', async () => {
    await ouvrir(s1Json, 7);
    expect(vue()).toBe('app-ecran-fin-session');
    expect(texte('.grand')).toBe('2 MIN');
    expect(texte('.sauvegarde')).toBe('Progression sauvegardée automatiquement');
    expect(textes('.carte-haut span')).toEqual(['Session du trajet', '08:42 → 08:58']);
    await cliquer('Me le rappeler plus tard');
    expect(vue()).toBe('app-fenetre-rappel');
    expect(derriere()).toBe('app-ecran-fin-session');
    expect(textes('.option')).toEqual([
      'Après le cours aujourd’hui à 10:30',
      'Avant mon prochain cours demain à 08:45',
      'À une heure choisie l’heure de votre choix',
    ]);
    expect(texte('.resume')).toBe('Rappel aujourd’hui à 10:30.');
    await cliquer('Programmer le rappel');
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(ecran.querySelector('app-ecran-fin-session')).toBeNull();
    });
    expect(service.configuration()?.proposition).toBeNull();
    expect(texte('.annonce-rappel p')).toBe('Rappel programmé aujourd’hui à 10:30 (après le cours).');
    expect(TestBed.inject(Rappels).prevus().map((r) => r.le)).toEqual(['2026-12-07T10:30:00']);
  });

  it('séance de cartes commencée puis fin de session : la notification rouvre « Reprendre » à la même carte', async () => {
    await ouvrir(s1Json, 1);
    await cliquer('Flashcards');
    http.expectOne('data/contenus/flashcards.json').flush(flashcardsJson);
    const seance = TestBed.inject(SeanceFlashcards);
    await vi.waitFor(() => expect(seance.total()).toBe(10));
    seance.repondre(true);
    seance.repondre(false);
    seance.repondre(false);
    while (lecteur.suivant());
    await fixture.whenStable();
    expect(vue()).toBe('app-ecran-fin-session');
    await cliquer('Me le rappeler plus tard');
    expect(texte('.titres p')).toContain('Flashcards · reprise à la carte 4 · 2 à revoir.');
    await cliquer('Programmer le rappel');
    const rappels = TestBed.inject(Rappels);
    await vi.waitFor(() => expect(rappels.prevus().length).toBe(1));

    alertes.cliquer(rappels.prevus()[0].id);
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(vue()).toBe('app-ecran-reprise');
    });
    expect(texte('.date')).toBe('RAPPEL · 10:30');
    expect([texte('.quoi'), texte('.position')]).toEqual(['Flashcards', 'reprise à la carte 4 · 2 à revoir']);
    expect(bouton('Voir mes progrès')).toBeDefined();
    await cliquer('Reprendre');
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(vue()).toBe('app-ecran-flashcard');
    });
    expect([seance.index(), seance.su(), seance.aRevoir()]).toEqual([3, 1, 2]);
    expect(rappels.liste()).toEqual([]);
  });

  it('premier rappel : la fenêtre explique la notification avant que le navigateur la demande', async () => {
    alertes.etat = 'a-demander';
    await ouvrir(s1Json, 7);
    await cliquer('Me le rappeler plus tard');
    await cliquer('Programmer le rappel');
    expect(texte('#permission-titre')).toBe('Une notification, si vous voulez');
    expect(alertes.demandes).toBe(0);
    await cliquer('Autoriser les notifications');
    await vi.waitFor(() => expect(TestBed.inject(Rappels).prevus().length).toBe(1));
    expect(alertes.demandes).toBe(1);
  });

  it('demandé à 23:00 : « Demain 08:00 » en premier, une heure de nuit passe à demain 08:00 (plage de repos)', async () => {
    alertes.etat = 'a-demander';
    await ouvrir(scenarioDe([etat('23:00:00', { tempsDisponibleMin: 3, bruitDb: 40, prochainCours: '09:00', lieu: { valeur: 'maison' } })]), 0);
    expect(texte('.recommandee h2')).toBe('Rien ne tient dans le temps restant');
    await cliquer('Me le rappeler après le cours');
    expect(vue()).toBe('app-fenetre-rappel');
    expect(texte('.repos')).toBe('Plage de repos (22:00–06:00) : pas de rappel la nuit. Demain 08:00 est proposé.');
    expect(textes('.option')[0]).toBe('Demain 08:00 demain à 08:00');
    expect(bouton('Demain 08:00')!.getAttribute('aria-pressed')).toBe('true');
    await cliquer('À une heure choisie');
    const champ = ecran.querySelector<HTMLInputElement>('input[name="heure-rappel"]')!;
    champ.value = '23:30';
    champ.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(texte('.resume')).toBe('23:30 tombe dans la plage de repos (22:00–06:00) : rappel demain à 08:00.');
    await cliquer('Programmer le rappel');
    await cliquer('Sans notification : bandeau et son');
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(texte('.annonce-rappel p')).toBe('Rappel programmé demain à 08:00 (plage de repos : pas de rappel la nuit).');
    });
    expect(TestBed.inject(Rappels).prevus()[0]).toMatchObject({ le: '2026-12-08T08:00:00', reporte: true });
    expect(alertes.demandes).toBe(0);
  });

  it('« Rien ne tient dans le temps restant » : rappel après le cours, silencieux en bibliothèque ; micro-activité d’une carte', async () => {
    const calme = { tempsDisponibleMin: 3, bruitDb: 40 };
    await ouvrir(
      scenarioDe([etat('12:10:00', { ...calme, lieu: { valeur: 'maison' } }), etat('15:30:00', { ...calme, lieu: { valeur: 'bibliotheque' } })]),
      0,
    );
    expect(texte('.recommandee h2')).toBe('Rien ne tient dans le temps restant');
    await cliquer('Me le rappeler après le cours');
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(texte('.annonce-rappel p')).toBe('Rappel programmé aujourd’hui à 15:30 (après le cours).');
    });
    const rappels = TestBed.inject(Rappels);
    lecteur.suivant();
    await fixture.whenStable();
    await rappels.verifier();
    expect(alertes.notifications.map((n) => [n.titre, n.corps, n.silencieuse])).toEqual([
      ['On reprend ? Annales 2025 — partie 1', '20 min, ne tenait pas dans le temps restant. Touchez pour reprendre là où vous étiez.', true],
    ]);
    expect(alertes.sons).toBe(0);

    await cliquer('Micro-activité');
    http.expectOne('data/contenus/flashcards.json').flush(flashcardsJson);
    const seance = TestBed.inject(SeanceFlashcards);
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(seance.total()).toBe(1);
    });
    expect(vue()).toBe('app-ecran-flashcard');
  });

  it('notification refusée : bandeau « Rappel » et son dans l’application, « Reprendre » puis « Voir mes progrès »', async () => {
    alertes.etat = 'refusee';
    const calme = { tempsDisponibleMin: 3, bruitDb: 40, lieu: { valeur: 'maison' } };
    await ouvrir(scenarioDe([etat('12:10:00', calme), etat('15:30:00', calme)]), 0);
    await cliquer('Me le rappeler après le cours');
    const rappels = TestBed.inject(Rappels);
    await vi.waitFor(() => expect(rappels.prevus().length).toBe(1));
    lecteur.suivant();
    await rappels.verifier();
    await fixture.whenStable();
    expect(texte('.bandeau-rappel p')).toBe('Rappel · 15:30 Annales 2025 — partie 1 · 20 min, ne tenait pas dans le temps restant');
    expect(alertes.sons).toBe(1);
    await cliquer('Reprendre');
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(vue()).toBe('app-ecran-reprise');
    });
    expect(ecran.querySelector('.bandeau-rappel')).toBeNull();
    await cliquer('Voir mes progrès');
    expect(vue()).toBe('app-ecran-progres');
  });

  it('/app : « Mes rappels » dans Mon profil, avec Annuler', async () => {
    fixture.componentRef.setInput('autonome', true);
    await ouvrir(s1Json, 0);
    const rappels = TestBed.inject(Rappels);
    await rappels.programmer('apres-cours', { vue: 'accueil', activite: null, titre: 'Révision', position: 'reprendre à l’accueil' });
    await cliquer('Profil');
    expect(texte('#rappels-titre')).toBe('Mes rappels');
    expect(textes('.rappels li .rappel-texte')).toEqual(['aujourd’hui à 10:30 Révision · reprendre à l’accueil']);
    expect(texte('.carte:has(#rappels-titre) .aide')).toContain('Notifications autorisées');
    await cliquer('Annuler le rappel de 10:30');
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(texte('.carte:has(#rappels-titre) .vide')).toMatch(/^Aucun rappel programmé\./);
    });
    expect(rappels.liste()).toEqual([]);
  });

  it('fin de session sans trajet en transport : « Vos adaptations »', async () => {
    const calme = { bruitDb: 40, lieu: { valeur: 'maison' } };
    await ouvrir(scenarioDe([etat('12:10:00', calme), etat('12:20:00', { ...calme, batterie: 15 }), etat('13:58:00', { ...calme, batterie: 14 })]), 1);
    await cliquer('Activer');
    lecteur.suivant();
    await fixture.whenStable();
    expect(vue()).toBe('app-ecran-fin-session');
    expect(texte('.trajet h2')).toBe('Vos adaptations');
    expect(textes('.trajet li')).toEqual(['12:20 ÉCONOMIE']);
    expect(textes('.carte-haut span')).toEqual(['Session de révision', '12:20 → 13:58']);
  });

  it('08:58 après « Activer » : la fin de session montre « Votre trajet en 4 adaptations »', async () => {
    await ouvrir(s1Json, 3);
    await cliquer('Activer');
    while (lecteur.suivant());
    await fixture.whenStable();
    expect(vue()).toBe('app-ecran-fin-session');
    expect(texte('.trajet h2')).toBe('Votre trajet en 4 adaptations');
    expect(textes('.trajet li')).toEqual(['08:42 TRANSPORT', '08:45 ÉCONOMIE', '08:48 HORS LIGNE', '08:55 STANDARD']);
    expect(ecran.querySelector('.trajet .badge')!.classList).toContain('badge--transport');
  });

  it.each([
    ['Pourquoi ?', 'app-ecran-pourquoi'],
    ['Modifier le contexte détecté', 'app-ecran-question'],
  ])('le mode passe en transport avec « %s » ouvert : l’écran transport s’affiche', async (bouton, ouverte) => {
    await ouvrir(s1Json, 1);
    await cliquer(bouton);
    expect(vue()).toBe(ouverte);
    lecteur.suivant();
    await fixture.whenStable();
    expect(racine().dataset['mode']).toBe('transport');
    expect(vue()).toBe('app-ecran-transport');
  });

  it('une séance de flashcards en cours continue quand le mode change, aux couleurs du transport', async () => {
    await ouvrir(s1Json, 1);
    await cliquer('Flashcards');
    http.expectOne('data/contenus/flashcards.json').flush(flashcardsJson);
    lecteur.suivant();
    await fixture.whenStable();
    expect(racine().dataset['mode']).toBe('transport');
    expect(vue()).toBe('app-ecran-flashcard');
  });

  it('/demo : ni « Profil » ni « Réessayer » (réseau simulé)', async () => {
    await ouvrir(s1Json, 0);
    expect(bouton('Profil')).toBeUndefined();
    await ouvrir(s1Json, 4);
    expect(bouton('Réessayer')).toBeUndefined();
  });

  it('/app : « Mon profil » s’ouvre depuis la navigation, s’enregistre et revient à l’accueil', async () => {
    fixture.componentRef.setInput('autonome', true);
    const enregistre = vi.fn();
    fixture.componentRef.instance.profilEnregistre.subscribe(enregistre);
    await ouvrir(s1Json, 0);
    await cliquer('Profil');
    expect(vue()).toBe('app-ecran-profil');
    const champ = (nom: string, valeur: string) => {
      const i = ecran.querySelector<HTMLInputElement>(`input[name="${nom}"]`)!;
      i.value = valeur;
      i.dispatchEvent(new Event('input'));
    };
    champ('nom', 'Selim');
    champ('cours', '10:15');
    champ('examen-pervasive', '2026-12-10');
    await fixture.whenStable();
    expect(texte('app-choix-matieres .echeance')).toBe('J-3');
    await cliquer('Texte');
    expect(bouton('Texte')!.getAttribute('aria-pressed')).toBe('true');
    await cliquer('Enregistrer');
    expect(TestBed.inject(ProfilEtudiant).profil()).toEqual({
      nom: 'Selim',
      photo: null,
      prochainCours: '10:15',
      matieres: ['pervasive'],
      examens: { pervasive: '2026-12-10' },
      style: 'texte',
    });
    expect(enregistre).toHaveBeenCalledTimes(1);
    expect(vue()).toBe('app-ecran-standard');
  });

  it('/app : « Réessayer » dans le panneau HORS LIGNE, désactivé pendant la vérification, puis le résultat', async () => {
    const reessayer = vi.fn();
    fixture.componentRef.instance.reessayer.subscribe(reessayer);
    fixture.componentRef.setInput('reessai', { enCours: false, message: null });
    await ouvrir(s1Json, 4);
    await cliquer('Réessayer');
    expect(reessayer).toHaveBeenCalledTimes(1);
    fixture.componentRef.setInput('reessai', { enCours: true, message: null });
    await fixture.whenStable();
    expect(bouton('Vérification…')!.disabled).toBe(true);
    fixture.componentRef.setInput('reessai', { enCours: false, message: 'Toujours hors ligne · vérifié à 08:48' });
    await fixture.whenStable();
    expect(texte('[role="status"]')).toBe('Toujours hors ligne · vérifié à 08:48');
  });

  it('un scénario rejoué depuis le début ramène à l’accueil', async () => {
    await ouvrir(s1Json, 2);
    await cliquer('Pourquoi ?');
    expect(vue()).toBe('app-ecran-pourquoi');
    lecteur.allerA(1);
    await fixture.whenStable();
    expect(vue()).toBe('app-ecran-standard');
  });
});
