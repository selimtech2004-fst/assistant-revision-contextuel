import { IDBFactory } from 'fake-indexeddb';

import { CarteEnregistree, ProfilEnregistre } from '../modele';
import { ErreurDepot, NOMS_COLLECTIONS } from './contrat';
import { DepotStockage, Initialisations, horodatage } from './depot-stockage';
import { MAGASIN_INITIALISATION, MoteurAvecSecours, MoteurMemoire, MoteurStockage } from './moteur';
import { MoteurIndexedDb } from './moteur-indexeddb';

const carte = (id: string, question = 'Qu’est-ce que le contexte ?'): CarteEnregistree => ({
  id,
  chapitre: 9,
  question,
  reponse: 'Toute information sur la situation.',
  exemple: '',
  origine: 'etudiant',
  modifieeLe: '2026-12-06T10:00:00',
});
const profil: ProfilEnregistre = { id: 'principal', nom: 'Selim', photo: null, prochainCours: '10:00', matieres: ['pervasive'], examens: {}, style: 'visuel' };
const lundi = () => new Date(2026, 11, 7, 8, 30, 15);

/** Le même contrat pour les deux moteurs : la couche « dépôt » ne dépend pas de l'endroit où sont les données. */
const moteurs: [string, () => MoteurStockage][] = [
  ['mémoire', () => new MoteurMemoire()],
  ['IndexedDB', () => new MoteurIndexedDb(new IDBFactory())],
];

describe.each(moteurs)('dépôt sur le moteur %s', (_nom, fabrique) => {
  let moteur: MoteurStockage;
  let depot: DepotStockage;
  let flashcardsLues: number;

  const initialisations = (): Initialisations => ({
    flashcards: async () => {
      flashcardsLues++;
      return [{ ...carte('fc-01'), origine: 'cours', modifieeLe: null }];
    },
  });

  beforeEach(() => {
    moteur = fabrique();
    flashcardsLues = 0;
    depot = new DepotStockage(moteur, { espace: 'etudiant', initialisations: initialisations(), maintenant: lundi });
  });

  it('ajouter, lire, modifier, enregistrer, supprimer, lister', async () => {
    expect(await depot.profils.lire('principal')).toBeNull();
    await depot.profils.ajouter(profil);
    expect(await depot.profils.lire('principal')).toEqual(profil);
    await depot.profils.modifier({ ...profil, nom: 'Nyhel' });
    expect((await depot.profils.lire('principal'))?.nom).toBe('Nyhel');
    await depot.profils.enregistrer({ ...profil, id: 'autre' });
    expect((await depot.profils.lister()).map((p) => p.id)).toEqual(['autre', 'principal']);
    await depot.profils.supprimer('autre');
    expect((await depot.profils.lister()).map((p) => p.id)).toEqual(['principal']);
  });

  it('ajouter un identifiant pris ou modifier un absent est refusé, sans rien changer', async () => {
    await depot.flashcards.ajouter(carte('perso-1'));
    await expect(depot.flashcards.ajouter(carte('perso-1', 'autre'))).rejects.toMatchObject({ code: 'existe' });
    await expect(depot.flashcards.modifier(carte('perso-2'))).rejects.toBeInstanceOf(ErreurDepot);
    await expect(depot.flashcards.modifier(carte('perso-2'))).rejects.toMatchObject({ code: 'absent' });
    expect((await depot.flashcards.lire('perso-1'))?.question).toBe('Qu’est-ce que le contexte ?');
    expect(await depot.flashcards.lire('perso-2')).toBeNull();
  });

  it('une copie est rendue : modifier l’objet lu ne change pas la base', async () => {
    const ecrit = carte('perso-1');
    await depot.flashcards.ajouter(ecrit);
    ecrit.question = 'changée après coup';
    const lu = (await depot.flashcards.lire('perso-1'))!;
    lu.reponse = 'changée aussi';
    expect(await depot.flashcards.lire('perso-1')).toEqual(carte('perso-1'));
  });

  it('premier accès : la collection est initialisée une seule fois, et la marque est posée', async () => {
    const [a, b] = await Promise.all([depot.flashcards.lister(), depot.flashcards.lister()]);
    expect(a.map((c) => c.id)).toEqual(['fc-01']);
    expect(b).toEqual(a);
    expect(flashcardsLues).toBe(1);
    expect(await moteur.lire(MAGASIN_INITIALISATION, 'flashcards')).toEqual({ id: 'flashcards', le: '2026-12-07T08:30:15' });

    // Prochain lancement : déjà initialisée, la carte du cours supprimée ne revient pas.
    await depot.flashcards.supprimer('fc-01');
    const suivant = new DepotStockage(moteur, { espace: 'etudiant', initialisations: initialisations(), maintenant: lundi });
    expect(await suivant.flashcards.lister()).toEqual([]);
    expect(flashcardsLues).toBe(1);
  });

  it('initialisation en échec (fichier injoignable) : erreur, rien d’écrit, nouvel essai au prochain accès', async () => {
    let essais = 0;
    const fragile = new DepotStockage(moteur, {
      espace: 'etudiant',
      initialisations: {
        flashcards: async () => {
          if (++essais === 1) throw new Error('flashcards.json injoignable');
          return [{ ...carte('fc-01'), origine: 'cours', modifieeLe: null }];
        },
      },
    });
    await expect(fragile.flashcards.lister()).rejects.toThrow('flashcards.json injoignable');
    expect(await moteur.lire(MAGASIN_INITIALISATION, 'flashcards')).toBeUndefined();
    expect((await fragile.flashcards.lister()).map((c) => c.id)).toEqual(['fc-01']);
    expect(essais).toBe(2);
  });

  it('remplacer : la collection devient exactement la liste donnée', async () => {
    await depot.flashcards.ajouter(carte('perso-1'));
    await depot.flashcards.remplacer([carte('perso-2'), carte('perso-3')]);
    expect((await depot.flashcards.lister()).map((c) => c.id)).toEqual(['perso-2', 'perso-3']);
  });

  it('exporter : toutes les collections (initialisées au besoin), datées', async () => {
    await depot.profils.enregistrer(profil);
    const sauvegarde = await depot.exporter();
    expect(sauvegarde).toMatchObject({ format: 'revision-contexte.sauvegarde', version: 1, exporteeLe: '2026-12-07T08:30:15' });
    expect(Object.keys(sauvegarde.collections)).toEqual([...NOMS_COLLECTIONS]);
    expect(sauvegarde.collections.profils).toEqual([profil]);
    expect(sauvegarde.collections.flashcards.map((c) => c.id)).toEqual(['fc-01']);
    expect(sauvegarde.collections.sessions).toEqual([]);
  });

  it('importer : tout est remplacé d’un coup, sans réinitialiser depuis les JSON', async () => {
    await depot.flashcards.ajouter(carte('perso-1'));
    await depot.profils.enregistrer(profil);
    const sauvegarde = await depot.exporter();
    sauvegarde.collections.flashcards = [carte('perso-9')];
    sauvegarde.collections.profils = [];

    const autre = new DepotStockage(fabrique(), { espace: 'etudiant', initialisations: initialisations() });
    await autre.importer(sauvegarde);
    expect((await autre.flashcards.lister()).map((c) => c.id)).toEqual(['perso-9']);
    expect(await autre.profils.lister()).toEqual([]);
    expect(flashcardsLues).toBe(1);

    await depot.importer(sauvegarde);
    expect((await depot.flashcards.lister()).map((c) => c.id)).toEqual(['perso-9']);
  });

  it('tout effacer : collections vides, puis nouvelle initialisation au prochain accès', async () => {
    await depot.flashcards.ajouter(carte('perso-1'));
    await depot.profils.enregistrer(profil);
    await depot.effacerTout();
    expect(await depot.profils.lister()).toEqual([]);
    expect((await depot.flashcards.lister()).map((c) => c.id)).toEqual(['fc-01']);
    expect(flashcardsLues).toBe(2);
  });
});

describe('moteur IndexedDB', () => {
  it('les données survivent à la fermeture : un autre moteur sur la même base les relit', async () => {
    const fabrique = new IDBFactory();
    const premier = new DepotStockage(new MoteurIndexedDb(fabrique), { espace: 'etudiant' });
    await premier.flashcards.ajouter(carte('perso-1'));
    const second = new DepotStockage(new MoteurIndexedDb(fabrique), { espace: 'etudiant' });
    expect((await second.flashcards.lister()).map((c) => c.id)).toEqual(['perso-1']);
  });

  it('appliquer est atomique : une opération refusée annule toutes les autres', async () => {
    const moteur = new MoteurIndexedDb(new IDBFactory());
    await moteur.ecrire('flashcards', carte('perso-1'), 'ajout');
    await expect(
      moteur.appliquer([
        { type: 'vider', magasin: 'flashcards' },
        { type: 'ecrire', magasin: 'flashcards', element: carte('perso-2') },
        // Sans identifiant : IndexedDB refuse l'écriture (clé « id » manquante).
        { type: 'ecrire', magasin: 'flashcards', element: { question: 'sans id' } as never },
      ]),
    ).rejects.toBeTruthy();
    expect((await moteur.lister('flashcards')).map((c) => c.id)).toEqual(['perso-1']);
  });

  it('base refusée par le navigateur : erreur « indisponible » lisible', async () => {
    const refus = {
      open: () => {
        const demande = { error: new DOMException('Accès refusé', 'SecurityError') } as unknown as IDBOpenDBRequest;
        queueMicrotask(() => demande.onerror?.(new Event('error')));
        return demande;
      },
    } as unknown as IDBFactory;
    await expect(new MoteurIndexedDb(refus).ouvrir()).rejects.toMatchObject({ code: 'indisponible', message: 'Base locale indisponible : Accès refusé' });
  });
});

describe('moteur avec secours', () => {
  it('IndexedDB refusé (navigation privée stricte) : la mémoire prend le relais, et le dépôt n’est plus persistant', async () => {
    const principal = new MoteurIndexedDb({
      open: () => {
        throw new DOMException('refusé', 'InvalidStateError');
      },
    } as unknown as IDBFactory);
    const moteur = new MoteurAvecSecours(principal);
    const depot = new DepotStockage(moteur, { espace: 'etudiant' });
    expect(depot.persistant).toBe(true);
    await depot.profils.enregistrer(profil);
    expect(await depot.profils.lister()).toEqual([profil]);
    expect(depot.persistant).toBe(false);
  });

  it('IndexedDB disponible : persistant', async () => {
    const depot = new DepotStockage(new MoteurAvecSecours(new MoteurIndexedDb(new IDBFactory())), { espace: 'etudiant' });
    await depot.profils.enregistrer(profil);
    expect(depot.persistant).toBe(true);
  });
});

describe('horodatage', () => {
  it('date et heure locales, à la seconde', () => {
    expect(horodatage(new Date(2026, 0, 5, 7, 4, 3))).toBe('2026-01-05T07:04:03');
  });
});
