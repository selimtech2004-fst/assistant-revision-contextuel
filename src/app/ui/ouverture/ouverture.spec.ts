import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import indexJson from '../../../../public/data/scenarios/index.json';

import { donneesCatalogue, donneesRegles } from '../../../testing/fabriques';
import { FauxNavigateur, POSITION_MAISON } from '../../../testing/faux-navigateur';
import { fournirDepot, servirContenus } from '../../../testing/depot';
import { fournirFausseCarte } from '../../../testing/carte';
import { NAVIGATEUR } from '../../context/sources/navigateur';
import { ProfilEtudiant } from '../../context/sources/profil-etudiant';
import { SourceNavigateur } from '../../context/sources/source-navigateur';
import { STOCKAGE, stockageMemoire } from '../../context/sources/stockage';
import { Depot } from '../../donnees/depot';
import { MoteurMemoire } from '../../donnees/moteur';
import { AdaptationService } from '../../engine/adaptation/adaptation.service';
import { Profil } from '../../modele';
import { AppEtudiant } from '../app-etudiant/app-etudiant';
import { REDUCTEUR_PHOTO, ReducteurPhoto } from '../photo/photo';
import { SuiviRevision } from '../suivi/suivi-revision';
import { DUREE_BIENVENUE_MS, rappelProfil } from './ecran-bienvenue';

const PHOTO = 'data:image/jpeg;base64,/9j/AAAA';

describe('/app : ouverture (premier lancement, puis accueil court)', () => {
  let fixture: ComponentFixture<AppEtudiant>;
  let http: HttpTestingController;
  let faux: FauxNavigateur;
  let page: HTMLElement;
  let moteur: MoteurMemoire;
  let reductions: number;
  /** Fichiers que le réseau ne donne pas (lancement hors ligne, matière non téléchargée). */
  let injoignables: Set<string>;

  const texte = (s: string) => page.querySelector(s)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const textes = (s: string) => [...page.querySelectorAll(s)].map((e) => e.textContent?.replace(/\s+/g, ' ').trim());
  const bouton = (libelle: string) =>
    [...page.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.replace(/\s+/g, ' ').trim() === libelle || b.getAttribute('aria-label') === libelle,
    );
  const stable = async () => {
    await new Promise((r) => setTimeout(r));
    await fixture.whenStable();
  };
  const cliquer = async (libelle: string) => {
    const b = bouton(libelle);
    if (!b) throw new Error(`Bouton introuvable : ${libelle}`);
    b.click();
    await stable();
  };
  const saisir = async (nom: string, valeur: string) => {
    const champ = page.querySelector<HTMLInputElement>(`input[name="${nom}"]`)!;
    champ.value = valeur;
    champ.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const choisirFichier = async (selecteur: string, fichier: File) => {
    const champ = page.querySelector<HTMLInputElement>(selecteur)!;
    Object.defineProperty(champ, 'files', { value: [fichier], configurable: true });
    champ.dispatchEvent(new Event('change'));
    await vi.waitFor(async () => {
      // Un import relit la base, et les cartes du cours de la matière en cours.
      servir();
      await stable();
      expect(page.querySelector('[disabled]')).toBeNull();
    });
  };
  /** Répond aux lectures de public/data, dans l'ordre où l'application les fait. */
  const servir = () => {
    for (const r of http.match((req) => injoignables.has(req.url))) {
      r.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });
    }
    servirContenus(http);
    for (const r of http.match('data/rules.json')) r.flush(donneesRegles());
    for (const r of http.match('data/scenarios/index.json')) r.flush(indexJson);
  };
  const phase = () =>
    page.querySelector('app-ecran-ouverture') ? 'presentation' : page.querySelector('app-ecran-bienvenue') ? 'bienvenue' : page.querySelector('app-ecran-etudiant') ? 'application' : 'chargement';

  /** Ouvre /app sur la base `moteur` (même base d'un lancement à l'autre). */
  const lancer = async (dureeBienvenue = 0) => {
    TestBed.resetTestingModule();
    faux = new FauxNavigateur();
    const reducteur: ReducteurPhoto = {
      reduire: async () => {
        reductions++;
        return PHOTO;
      },
    };
    TestBed.configureTestingModule({
      providers: [
        fournirFausseCarte(),
        provideHttpClient(),
        provideHttpClientTesting(),
        fournirDepot(moteur),
        { provide: NAVIGATEUR, useValue: faux },
        { provide: STOCKAGE, useValue: stockageMemoire() },
        { provide: REDUCTEUR_PHOTO, useValue: reducteur },
        { provide: DUREE_BIENVENUE_MS, useValue: dureeBienvenue },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AppEtudiant);
    page = fixture.nativeElement;
    fixture.detectChanges();
    await vi.waitFor(async () => {
      servir();
      await stable();
      expect(phase()).not.toBe('chargement');
    });
  };

  beforeEach(() => {
    moteur = new MoteurMemoire();
    reductions = 0;
    injoignables = new Set();
  });

  afterEach(() => {
    fixture.destroy();
    servir();
    http.verify();
  });

  it('premier lancement : trois écrans de présentation, avec Suivant, Précédent et « Passer la présentation »', async () => {
    await lancer();
    expect(phase()).toBe('presentation');
    expect(page.querySelector('app-panneau-contexte')).toBeNull();
    expect(texte('.date')).toBe('BIENVENUE · ÉTAPE 1 SUR 5');
    // Première diapositive : le logo SYNEL et la phrase de présentation.
    expect(page.querySelector('.diapositive app-logo')).not.toBeNull();
    expect(texte('.phrase')).toBe('SYNEL · votre partenaire de révision qui s’adapte à votre journée.');
    const titres = [texte('h1')];
    expect(bouton('Précédent')).toBeUndefined();
    await cliquer('Suivant');
    titres.push(texte('h1'));
    expect(page.querySelector('.diapositive app-logo')).toBeNull();
    await cliquer('Précédent');
    expect(texte('h1')).toBe(titres[0]);
    await cliquer('Suivant');
    await cliquer('Suivant');
    titres.push(texte('h1'));
    expect(titres).toEqual(['Vos révisions suivent votre journée', 'Vous gardez la main', 'Tout reste sur cet appareil']);
    expect(document.activeElement?.id).toBe('titre-etape');
    await cliquer('Suivant');
    expect(texte('h1')).toBe('Votre profil');

    // « Passer la présentation » mène aussi au profil.
    await cliquer('Précédent');
    await cliquer('Passer la présentation');
    expect(texte('h1')).toBe('Votre profil');
    expect(texte('.date')).toBe('BIENVENUE · ÉTAPE 4 SUR 5');
    // Rien n'a été demandé au navigateur pendant la présentation.
    expect(faux.demandesPosition).toBe(0);
    expect(faux.micros.size).toBe(0);
    expect(faux.suivisPosition).toBe(0);
  });

  it('profil : le nom est obligatoire ; photo réduite, matières, cours et examens facultatifs ; puis les permissions expliquées avant d’être demandées', async () => {
    await lancer();
    await cliquer('Passer la présentation');
    await cliquer('Créer mon profil');
    expect(texte('#erreur-nom')).toBe('Indiquez un nom ou un prénom.');
    expect(page.querySelector('input[name="nom"]')!.getAttribute('aria-invalid')).toBe('true');
    expect(TestBed.inject(ProfilEtudiant).existe()).toBe(false);

    await saisir('nom', 'Selim Louati');
    expect(texte('app-avatar .initiales')).toBe('SL');
    await choisirFichier('input[type="file"]', new File(['photo'], 'portrait.jpg', { type: 'image/jpeg' }));
    expect(reductions).toBe(1);
    expect(page.querySelector('app-avatar img')!.getAttribute('src')).toBe(PHOTO);
    expect(texte('.message')).toBe('Photo réduite et compressée.');
    await saisir('cours', '10:00');

    // Les cinq matières de matieres.json ; Informatique pervasive est cochée d'office.
    const matieres = () => [...page.querySelectorAll<HTMLButtonElement>('app-choix-matieres .bascule')];
    const nomMatiere = (b: HTMLButtonElement) => b.querySelector('.nom')!.textContent!.trim();
    expect(matieres().map(nomMatiere)).toEqual(['Informatique pervasive', 'Théorie des graphes', 'Modélisation probabiliste', 'Réseaux', 'Test logiciel']);
    expect(matieres().map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false', 'false', 'false']);
    // La dernière matière ne se retire pas.
    matieres()[0].click();
    await stable();
    expect(texte('app-choix-matieres .message')).toBe('Gardez au moins une matière : cochez-en une autre avant de retirer celle-ci.');
    expect(matieres()[0].getAttribute('aria-pressed')).toBe('true');
    // Réseaux et Test logiciel cochés, chacun sa date ; Réseaux décoché puis recoché perd sa date.
    matieres()[3].click();
    matieres()[4].click();
    await stable();
    expect(texte('app-choix-matieres .message')).toBe('');
    await saisir('examen-pervasive', '2026-12-10');
    await saisir('examen-reseaux', '2026-12-09');
    await saisir('examen-test-logiciel', '2026-12-20');
    expect(textes('app-choix-matieres .echeance')).toEqual(['J-3', 'J-2', 'J-13']);
    matieres()[3].click();
    await stable();
    matieres()[3].click();
    await stable();
    expect(textes('app-choix-matieres .echeance')).toEqual(['J-3', 'pas de date', 'J-13']);
    await saisir('examen-reseaux', '2026-12-08');
    expect(textes('app-choix-matieres .echeance')).toEqual(['J-3', 'examen demain · J-1', 'J-13']);
    await cliquer('Créer mon profil');

    const enregistre = await TestBed.inject(Depot).profils.lister();
    expect(enregistre).toEqual([
      {
        id: 'principal',
        nom: 'Selim Louati',
        photo: PHOTO,
        prochainCours: '10:00',
        matieres: ['pervasive', 'test-logiciel', 'reseaux'],
        examens: { pervasive: '2026-12-10', 'test-logiciel': '2026-12-20', reseaux: '2026-12-08' },
        style: 'visuel',
      },
    ]);

    expect(texte('h1')).toBe('Deux autorisations, si vous voulez');
    expect(textes('.permission h2')).toEqual(['Position', 'Micro']);
    // Expliquées, pas encore demandées.
    expect(faux.demandesPosition).toBe(0);
    expect(faux.micros.size).toBe(0);

    faux.gps = { ok: true, position: POSITION_MAISON };
    await cliquer('Enregistrer cet endroit comme Maison');
    expect(faux.demandesPosition).toBe(1);
    expect(textes('.message')).toContain('Maison : Position enregistrée · précision ± 15 m.');
    expect((await TestBed.inject(Depot).lieux.lister()).map((l) => l.id)).toEqual(['maison']);

    bouton('Autoriser le micro')!.click();
    await stable();
    expect(faux.micros.size).toBe(1);
    faux.entendre(52);
    await stable();
    expect(textes('.message')).toContain('Micro autorisé : le bruit sera mesuré pendant l’utilisation, jamais enregistré ni envoyé.');
    expect(faux.micros.size).toBe(0);
    expect(TestBed.inject(SourceNavigateur).reglages().reels.bruit).toBe(true);

    await cliquer('Commencer à réviser');
    expect(phase()).toBe('application');
    expect(page.querySelector('app-panneau-contexte')).not.toBeNull();
    // R5 suit l'examen le plus proche : Réseaux, demain.
    await vi.waitFor(async () => {
      await stable();
      expect(texte('app-ecran-standard .badge-j')).toBe('J-1');
    });
  });

  it('micro refusé : l’application continue, le bruit reste réglable à la main', async () => {
    await lancer();
    await cliquer('Passer la présentation');
    await saisir('nom', 'Nyhel');
    await cliquer('Créer mon profil');
    bouton('Autoriser le micro')!.click();
    await stable();
    faux.entendre({ ok: false, erreur: 'refusee' });
    await stable();
    expect(textes('.message')).toContain('Micro refusé : le bruit restera réglable à la main (panneau Contexte). Vous pourrez l’autoriser plus tard.');
    expect(TestBed.inject(SourceNavigateur).reglages().reels.bruit).toBe(false);
  });

  it('lancements suivants : court écran d’accueil avec la photo et le nom, puis l’application (Continuer ou au bout du délai)', async () => {
    await lancer();
    await TestBed.inject(ProfilEtudiant).enregistrer({ nom: 'Selim', photo: PHOTO, prochainCours: '10:00', matieres: ['pervasive'], examens: { pervasive: '2026-12-10' }, style: 'visuel' });
    fixture.destroy();

    await lancer(60_000);
    expect(phase()).toBe('bienvenue');
    expect(texte('h1')).toBe('Bonjour, Selim');
    expect(texte('.chapeau')).toBe('Informatique pervasive : examen dans 3 jours · cours à 10:00');
    expect(page.querySelector('app-avatar img')!.getAttribute('src')).toBe(PHOTO);
    await cliquer('Continuer');
    expect(phase()).toBe('application');
    fixture.destroy();

    await lancer(20);
    expect(phase()).toBe('bienvenue');
    await vi.waitFor(async () => {
      await stable();
      expect(phase()).toBe('application');
    });
  });

  it('Mon profil : nom et photo modifiés ; « Tout effacer » (après confirmation) ramène à la présentation', async () => {
    await lancer();
    await TestBed.inject(ProfilEtudiant).enregistrer({ nom: 'Selim', photo: null, prochainCours: null, matieres: ['pervasive'], examens: {}, style: 'visuel' });
    fixture.destroy();
    await lancer();
    await TestBed.inject(SuiviRevision).ajouterCarte({ chapitre: 9, question: 'Q ?', reponse: 'R.', exemple: '' });
    await cliquer('Profil');
    expect(page.querySelector<HTMLInputElement>('input[name="nom"]')!.value).toBe('Selim');
    await saisir('nom', 'Selim L.');
    await cliquer('Choisir une photo');
    await choisirFichier('input[type="file"][accept="image/*"]', new File(['x'], 'moi.png', { type: 'image/png' }));
    expect(texte('.identite + .message')).toMatch(/^Photo réduite à \d+ ko : elle sera gardée à l’enregistrement\.$/);
    await cliquer('Enregistrer');
    expect(TestBed.inject(ProfilEtudiant).profil()).toMatchObject({ nom: 'Selim L.', photo: PHOTO });

    await cliquer('Profil');
    await cliquer('Retirer la photo');
    expect(page.querySelector('app-avatar img')).toBeNull();
    await cliquer('Tout effacer');
    expect(texte('.confirmation p')).toContain('Effacer profil, cartes, résultats, séances et lieux de ce navigateur ?');
    await cliquer('Annuler');
    expect(page.querySelector('.confirmation')).toBeNull();
    await cliquer('Tout effacer');
    await cliquer('Effacer définitivement');
    await vi.waitFor(async () => {
      servir();
      await stable();
      expect(phase()).toBe('presentation');
    });
    expect(await TestBed.inject(Depot).profils.lister()).toEqual([]);
    expect(TestBed.inject(SuiviRevision).mesCartes()).toEqual([]);
    expect(TestBed.inject(SourceNavigateur).actif()).toBe(false);
  });

  it('lancement hors ligne : la matière de l’examen le plus proche n’est pas téléchargée, une autre matière suivie la remplace', async () => {
    await lancer();
    await TestBed.inject(ProfilEtudiant).enregistrer({
      nom: 'Selim',
      photo: null,
      prochainCours: null,
      matieres: ['pervasive', 'reseaux'],
      examens: { reseaux: '2026-12-10' },
      style: 'visuel',
    });
    fixture.destroy();
    injoignables = new Set(['data/contenus/reseaux/activites.json']);
    await lancer();
    expect(phase()).toBe('application');
    expect(page.querySelector('.erreur-chargement, [role="alert"]')).toBeNull();
    expect(texte('.matiere-en-cours span:last-child')).toBe('Informatique pervasive · Réseaux n’est pas téléchargée : en attendant le réseau');
    expect(TestBed.inject(AdaptationService).catalogue()?.chapitres[0].titre).toBe(donneesCatalogue().chapitres[0].titre);
  });

  it('Mon profil : exporter une sauvegarde, puis l’importer dans un autre navigateur ; un fichier refusé ne change rien', async () => {
    await lancer();
    await TestBed.inject(ProfilEtudiant).enregistrer({ nom: 'Selim', photo: null, prochainCours: null, matieres: ['pervasive'], examens: {}, style: 'texte' });
    fixture.destroy();
    await lancer();
    await TestBed.inject(SuiviRevision).ajouterCarte({ chapitre: 9, question: 'Q ?', reponse: 'R.', exemple: '' });
    await cliquer('Profil');
    expect(texte('#donnees-titre + .mono')).toBe('mémoire · cette visite');

    const fichiers: Blob[] = [];
    Object.assign(URL, { createObjectURL: vi.fn((b: Blob) => (fichiers.push(b), 'blob:sauvegarde')), revokeObjectURL: vi.fn() });
    const noms: string[] = [];
    const clic = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      noms.push(this.download);
    });
    await cliquer('Exporter une sauvegarde');
    await vi.waitFor(async () => {
      servir();
      await stable();
      expect(noms).toEqual(['synel-2026-12-07.json']);
    });
    clic.mockRestore();
    expect(texte('.donnees-boutons + .message')).toBe(
      "synel-2026-12-07.json : 1 profil, 11 cartes (1 à vous), 0 QCM, 0 épreuve d'annales, 0 séance, 0 lieu.",
    );
    const sauvegarde = await fichiers[0].text();
    fixture.destroy();

    // Un autre navigateur : premier lancement, profil créé, puis import de la sauvegarde.
    moteur = new MoteurMemoire();
    await lancer();
    await TestBed.inject(ProfilEtudiant).enregistrer({ nom: 'Autre', photo: null, prochainCours: null, matieres: ['pervasive'], examens: {}, style: 'visuel' });
    fixture.destroy();
    await lancer();
    await cliquer('Profil');
    await choisirFichier('input[type="file"][accept="application/json,.json"]', new File(['{"format":"autre"}'], 'mauvais.json'));
    expect(texte('.donnees-boutons + .message')).toBe(
      'Sauvegarde refusée, données inchangées : Ce n’est pas une sauvegarde de SYNEL (format attendu : « revision-contexte.sauvegarde »).',
    );
    expect(TestBed.inject(ProfilEtudiant).profil().nom).toBe('Autre');

    await choisirFichier('input[type="file"][accept="application/json,.json"]', new File([sauvegarde], 'synel-2026-12-07.json'));
    await vi.waitFor(async () => {
      servir();
      await stable();
      expect(texte('.donnees-boutons + .message')).toContain('synel-2026-12-07.json importé');
    });
    expect(page.querySelector<HTMLInputElement>('input[name="nom"]')!.value).toBe('Selim');
    expect(TestBed.inject(ProfilEtudiant).profil()).toMatchObject({ nom: 'Selim', style: 'texte' });
    expect(TestBed.inject(SuiviRevision).mesCartes().map((c) => c.question)).toEqual(['Q ?']);
  });
});

describe('rappel de l’écran d’accueil', () => {
  const profil = (p: Partial<Profil>): Profil => ({ nom: 'Selim', photo: null, prochainCours: null, matieres: ['pervasive'], examens: {}, style: 'visuel', ...p });
  const lundi = new Date(2026, 11, 7, 8, 30);
  it('examen le plus proche des matières suivies, et cours', () => {
    const nom = (id: string) => ({ pervasive: 'Informatique pervasive', reseaux: 'Réseaux' })[id] ?? id;
    expect(rappelProfil(profil({}), lundi)).toBe('');
    expect(rappelProfil(profil({ examens: { pervasive: '2026-12-07' } }), lundi, nom)).toBe("Informatique pervasive : examen aujourd'hui");
    expect(rappelProfil(profil({ examens: { pervasive: '2026-12-08' }, prochainCours: '10:00' }), lundi, nom)).toBe(
      'Informatique pervasive : examen demain · cours à 10:00',
    );
    // Réseaux passe avant : son examen est plus proche ; une date passée est ignorée.
    const deux = profil({ matieres: ['pervasive', 'reseaux'], examens: { pervasive: '2026-12-10', reseaux: '2026-12-09' } });
    expect(rappelProfil(deux, lundi, nom)).toBe('Réseaux : examen dans 2 jours');
    expect(rappelProfil({ ...deux, examens: { pervasive: '2026-12-10', reseaux: '2026-12-01' } }, lundi, nom)).toBe(
      'Informatique pervasive : examen dans 3 jours',
    );
  });
});
