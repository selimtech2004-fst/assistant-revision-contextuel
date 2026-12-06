import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import indexJson from '../../../../public/data/scenarios/index.json';
import s1Json from '../../../../public/data/scenarios/scenario_s1_trajet.json';
import s2Json from '../../../../public/data/scenarios/scenario_s2_bibliotheque.json';

import { donneesCatalogue, donneesRegles } from '../../../testing/fabriques';
import { ReglesLocales } from '../../context/sources/regles-locales';
import { Depot } from '../../donnees/depot';
import { PARAMETRES, assemblerRegles } from '../../donnees/initialisation';
import { AdminRegles, texteEcart } from './admin-regles';
import { brouillonBibliotheque, regleDuBrouillon } from './formulaire-regle';

describe('administration des règles (/admin)', () => {
  let fixture: ComponentFixture<AdminRegles>;
  let http: HttpTestingController;
  let page: HTMLElement;

  const servir = async (url: string, corps: object) => (await vi.waitFor(() => http.expectOne(url))).flush(corps);
  const texte = (s: string) => page.querySelector(s)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const textes = (s: string) => [...page.querySelectorAll(s)].map((e) => e.textContent?.replace(/\s+/g, ' ').trim());
  const bouton = (libelle: string) =>
    [...page.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.getAttribute('aria-label') === libelle || b.textContent?.replace(/\s+/g, ' ').trim() === libelle,
    );
  const cliquer = async (libelle: string) => {
    const b = bouton(libelle);
    if (!b) throw new Error(`Bouton introuvable : ${libelle}`);
    b.click();
    await fixture.whenStable();
  };
  const saisir = async (element: HTMLInputElement | HTMLSelectElement, valeur: string) => {
    element.value = valeur;
    element.dispatchEvent(new Event(element instanceof HTMLSelectElement ? 'change' : 'input'));
    await fixture.whenStable();
  };
  const champ = <T extends Element>(s: string) => page.querySelector<T>(s)!;
  /** Règles écrites dans la base locale, une fois les écritures finies. */
  const enBase = async () => {
    await TestBed.inject(ReglesLocales).enregistrement();
    const depot = TestBed.inject(Depot);
    return assemblerRegles(await depot.regles.lister(), (await depot.parametres.lire(PARAMETRES.reglesFichier)) ?? null)!;
  };
  const modifiees = () => TestBed.inject(ReglesLocales).modifiees();
  const tester = async (scenario: 'S1' | 'S2', premiereFois = true) => {
    await cliquer(`Tester sur ${scenario}`);
    if (premiereFois) {
      await servir(`data/scenarios/${scenario === 'S1' ? 'scenario_s1_trajet.json' : 'scenario_s2_bibliotheque.json'}`, scenario === 'S1' ? s1Json : s2Json);
    }
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(texte('.resultat-test')).toContain(`Test sur ${scenario}`);
    });
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AdminRegles);
    page = fixture.nativeElement;
    fixture.detectChanges();
    await servir('data/rules.json', donneesRegles());
    await servir('data/contenus/activites.json', donneesCatalogue());
    await servir('data/scenarios/index.json', indexJson);
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(page.querySelectorAll('tbody tr')).toHaveLength(8);
    });
  });

  afterEach(() => http.verify());

  it('tableau R1 à R7 fidèle à la maquette, un interrupteur par règle, formulaire R8 en brouillon', () => {
    expect(textes('th')).toEqual(['Actif', 'ID', 'Nom', 'Événement', 'Condition', 'Action', 'Type · initiative', 'Poids']);
    expect(textes('tbody .identifiant')).toEqual(['R1', 'R1b', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7']);
    const r1 = [...page.querySelectorAll('tbody tr')][0];
    expect([...r1.querySelectorAll('td')].slice(2).map((td) => td.textContent!.replace(/\s+/g, ' ').trim())).toEqual([
      'En déplacement',
      'Vitesse mise à jour',
      'vitesse > 15 km/h (30 s)',
      'Une colonne, très gros boutons, activités courtes, sans annales à rédiger',
      'Présentation + interaction Système',
      '+40 flashcards',
    ]);
    const r1b = [...page.querySelectorAll('tbody tr')][1];
    expect([...r1b.querySelectorAll('td')].slice(2, 5).map((td) => td.textContent!.replace(/\s+/g, ' ').trim())).toEqual([
      'Lieu bruyant',
      'Bruit mis à jour',
      'bruit ≥ 70 dB',
    ]);
    const interrupteurs = [...page.querySelectorAll('[role="switch"]')];
    expect(interrupteurs.map((s) => s.getAttribute('aria-checked'))).toEqual(Array(8).fill('true'));
    expect(interrupteurs[0].getAttribute('aria-label')).toBe('Désactiver R1 En déplacement');
    expect(textes('.initiative')).toEqual(['Système', 'Système', 'Mixte', 'Système', 'Utilisateur', 'Système', 'Système', 'Système']);
    expect(texte('.bilan')).toBe('8 règles 8 actives dernier test : aucun seuil de confiance : 0,60 règles d\'origine (rules.json)');
    expect(texte('.note')).toContain('R1 utilise une hystérésis : sortie si vitesse < 5 km/h pendant 2 min.');
    expect(texte('.formulaire-haut')).toBe('Nouvelle règle R8 · brouillon');
    expect(champ<HTMLInputElement>('#nom-regle').value).toBe('Mode bibliothèque');
    expect(texte('.apercu')).toBe('SI lieu = bibliothèque ET bruit ≤ 45 dB ALORS affichage complet (deux colonnes)');
    expect(bouton("Revenir aux règles d'origine")!.disabled).toBe(true);
  });

  it('désactiver R1 : enregistré dans le navigateur, « Tester sur S1 » donne 4 / 8 avec les écarts ; le réactiver refait le test', async () => {
    await cliquer('Désactiver R1 En déplacement');
    expect(bouton('Activer R1 En déplacement')!.getAttribute('aria-checked')).toBe('false');
    expect(page.querySelector('tbody tr')!.classList).toContain('inactive');
    expect(texte('.message')).toBe('R1 « En déplacement » désactivée : appliqué dans /demo et /app.');
    expect((await enBase()).regles[0].active).toBe(false);
    expect(texte('.bilan')).toContain('7 actives');
    expect(texte('.etat-modifie')).toBe('modifiées dans ce navigateur : R1 désactivée');

    await tester('S1');
    expect(texte('.resultat-test p')).toBe('Test sur S1 · Trajet du matin : R8 (brouillon) : jamais déclenchée sur S1, aucun conflit avec R1b–R7.');
    expect(texte('.resultat-bilan')).toBe('4 / 8 états conformes · 2 mesures cachées non conformes');
    expect(textes('.ecart-heure')).toEqual(['08:42 Bus', '08:45 Bus', '08:48 Bus, tunnel', '08:50 Bus, feu rouge']);
    expect(textes('.ecarts li:first-child .ecart')).toContain('mode : attendu transport, obtenu standard');
    // R1b reste active : les flashcards gardent la tête (40 au lieu de 80), mais ni transport ni exclusion des annales.
    expect(textes('.ecarts li:first-child .ecart')).toEqual([
      'règles déclenchées : attendu R1, obtenu aucune',
      'mode : attendu transport, obtenu standard',
      'raison de Annales 2025 · sujet complet : attendu R1 : en déplacement, obtenu 20 min > 18 min',
      'score de Flashcards · adaptation dynamique : attendu 80, obtenu 40',
    ]);
    expect(texte('.bilan')).toContain('dernier test : scénario S1 · 4 / 8 états conformes');

    await cliquer('Activer R1 En déplacement');
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(texte('.resultat-bilan')).toBe('8 / 8 états conformes');
    });
    expect(modifiees()).toBe(false);
    expect((await enBase()).regles[0].active).toBe(true);
  });

  it('R8 : « Tester sur S2 » (déclenchée à 14:00, aucun conflit), puis Enregistrer l’ajoute active au tableau', async () => {
    await tester('S2');
    expect(texte('.resultat-test p')).toBe('Test sur S2 · Bibliothèque : R8 (brouillon) : déclenchée 1 fois (14:00), aucun conflit avec R1–R7.');
    expect(texte('.resultat-bilan')).toBe('1 / 1 états conformes');

    await cliquer('Enregistrer');
    expect(texte('.message')).toBe("R8 « Mode bibliothèque » enregistrée et active : elle s'applique dans /demo et /app.");
    expect(textes('tbody .identifiant')).toEqual(['R1', 'R1b', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8']);
    const r8 = [...page.querySelectorAll('tbody tr')][8];
    expect(r8.querySelector('.etiquette-ajoutee')!.textContent).toBe('ajoutée');
    expect(r8.querySelector('.condition')!.textContent).toBe('lieu = bibliothèque ∧ bruit ≤ 45 dB');
    expect(r8.querySelector('.poids')!.textContent!.replace(/\s+/g, ' ').trim()).toBe('+20 annales');
    const enregistree = (await enBase()).regles.at(-1);
    expect(enregistree).toMatchObject({ id: 'R8', active: true, evenement: 'lieu-mis-a-jour', action: 'affichage-complet', initiative: 'systeme' });
    expect(texte('.etat-modifie')).toBe('modifiées dans ce navigateur : R8 ajoutée');
    // Le test refait avec R8 enregistrée : brouillon vide, règles en vigueur seules.
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(texte('.resultat-test p')).toBe('Test sur S2 · Bibliothèque : règles en vigueur, sans brouillon.');
    });
    expect(texte('.resultat-bilan')).toBe('1 / 1 états conformes');
    expect(texte('.formulaire-haut')).toBe('Nouvelle règle R9 · brouillon');
    expect(champ<HTMLInputElement>('#nom-regle').value).toBe('');

    await cliquer('Supprimer R8 Mode bibliothèque');
    expect(page.querySelectorAll('tbody tr')).toHaveLength(8);
    expect(champ<HTMLInputElement>('#nom-regle').value).toBe('Mode bibliothèque');
  });

  it('formulaire : erreurs après un essai, conditions ajoutées et retirées, valeurs selon la variable', async () => {
    await saisir(champ('#nom-regle'), '  ');
    await cliquer('+ Ajouter une condition');
    expect(page.querySelectorAll('.condition-ligne')).toHaveLength(3);
    await cliquer('Enregistrer');
    expect(textes('.erreurs li')).toEqual(['Donnez un nom à la règle.', 'Condition 3 : indiquez une valeur pour « bruit ».']);
    expect(page.querySelectorAll('tbody tr')).toHaveLength(8);
    await cliquer('Retirer la condition 3');
    await saisir(champ('#nom-regle'), 'Réseau coupé');
    expect(page.querySelector('.erreurs')).toBeNull();

    const variable = champ<HTMLSelectElement>('[aria-label="Variable de la condition 1"]');
    await saisir(variable, 'reseau');
    expect(textes('[aria-label="Opérateur de la condition 1"] option')).toEqual(['=', '≠']);
    expect(textes('[aria-label="Valeur de la condition 1"] option')).toEqual(['Wi-Fi', '4G', 'aucun']);
    await saisir(champ('[aria-label="Valeur de la condition 1"]'), 'aucun');
    await cliquer('Retirer la condition 2');
    await saisir(champ('#evenement-regle'), 'reseau-modifie');
    await saisir(champ('#action-regle'), 'contenus-hors-ligne');
    await cliquer('Mixte');
    await cliquer('Contenu');
    await cliquer('Présentation');
    await saisir(champ('#poids-regle'), '');
    expect(texte('.apercu')).toBe('SI réseau = aucun ALORS contenus téléchargés seuls');
    await cliquer('Enregistrer');
    const r8 = (await enBase()).regles.at(-1);
    expect(r8).toMatchObject({
      id: 'R8',
      nom: 'Réseau coupé',
      evenement: 'reseau-modifie',
      conditions: [{ variable: 'reseau', operateur: '=', valeur: 'aucun' }],
      action: 'contenus-hors-ligne',
      typesAdaptation: ['contenu'],
      initiative: 'mixte',
      poids: [],
    });
  });

  it('« Revenir aux règles d’origine » demande confirmation, puis rétablit rules.json', async () => {
    await cliquer('Désactiver R3 Hors ligne');
    await cliquer("Revenir aux règles d'origine");
    expect(texte('.confirmation')).toContain('ces changements seront perdus : R3 désactivée');
    await cliquer('Garder mes règles');
    expect(page.querySelector('.confirmation')).toBeNull();
    expect(bouton('Activer R3 Hors ligne')).toBeDefined();
    await cliquer("Revenir aux règles d'origine");
    await cliquer('Revenir à rules.json');
    expect(texte('.message')).toBe("Règles d'origine rétablies (rules.json).");
    expect(bouton('Désactiver R3 Hors ligne')).toBeDefined();
    expect(modifiees()).toBe(false);
    expect((await enBase()).regles[2].active).toBe(true);
  });

  it('import : un rules.json valide remplace les règles ; un fichier invalide est refusé', async () => {
    const importer = async (contenu: string, nom = 'rules.json') => {
      const champFichier = champ<HTMLInputElement>('input[type="file"]');
      Object.defineProperty(champFichier, 'files', { value: [new File([contenu], nom, { type: 'application/json' })], configurable: true });
      champFichier.dispatchEvent(new Event('change'));
      await vi.waitFor(async () => {
        await fixture.whenStable();
        expect(page.querySelector('.message')).not.toBeNull();
      });
    };
    const fichier = donneesRegles();
    fichier.regles.find((r) => r.id === 'R5')!.active = false;
    await importer(JSON.stringify(fichier), 'mes-regles.json');
    expect(texte('.message')).toBe('mes-regles.json importé : 8 règles, 7 actives.');
    expect(bouton('Activer R5 Examen proche')).toBeDefined();

    fixture.componentRef.instance['message'].set(null);
    await importer('{"regles": [{"id": "R1"}]}');
    expect(texte('.message--erreur')).toBe('Fichier refusé, règles inchangées : « seuilConfiance » doit être un nombre entre 0 et 1.');
    expect(bouton('Activer R5 Examen proche')).toBeDefined();
  });

  it('export : télécharge rules.json avec les règles en vigueur', async () => {
    const urls: Blob[] = [];
    const creer = vi.fn((b: Blob) => (urls.push(b), 'blob:regles'));
    const revoquer = vi.fn();
    Object.assign(URL, { createObjectURL: creer, revokeObjectURL: revoquer });
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe('rules.json');
      expect(this.href).toBe('blob:regles');
    });
    await cliquer('Désactiver R2 Mode économie');
    await cliquer('Exporter rules.json');
    expect(clic).toHaveBeenCalledTimes(1);
    const exporte = JSON.parse(await urls[0].text());
    expect(exporte.regles[2]).toMatchObject({ id: 'R2', active: false });
    expect(texte('.message')).toBe('rules.json exporté (8 règles). Pour le rendre définitif, remplacez public/data/rules.json.');
    clic.mockRestore();
  });
});

describe('formulaire « Nouvelle règle » et textes des écarts', () => {
  it('l’exemple de la maquette donne R8 « Mode bibliothèque », valide', () => {
    const resultat = regleDuBrouillon(brouillonBibliotheque(), 'R8');
    expect(resultat.erreurs).toEqual([]);
    expect(resultat.regle).toMatchObject({
      id: 'R8',
      conditions: [
        { variable: 'lieu', operateur: '=', valeur: 'bibliotheque' },
        { variable: 'bruitDb', operateur: '<=', valeur: 45 },
      ],
      poids: [{ type: 'annales', points: 20 }],
      explication: 'Lieu = bibliothèque et bruit ≤ 45 dB : affichage complet (deux colonnes).',
    });
  });

  it('écarts lisibles', () => {
    expect(texteEcart({ champ: 'declenchees', attendu: ['R1'], obtenu: [] })).toBe('règles déclenchées : attendu R1, obtenu aucune');
    expect(texteEcart({ champ: 'affichageSur', attendu: true, obtenu: false })).toBe('affichage sûr : attendu oui, obtenu non');
    expect(texteEcart({ champ: 'score annales-2025', attendu: 60, obtenu: 30 }, (id) => id.toUpperCase())).toBe(
      'score de ANNALES-2025 : attendu 60, obtenu 30',
    );
  });
});
