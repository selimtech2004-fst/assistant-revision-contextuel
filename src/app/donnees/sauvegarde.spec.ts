import flashcardsJson from '../../../public/data/contenus/flashcards.json';

import { donneesRegles } from '../../testing/fabriques';
import { stockageMemoire } from '../context/sources/stockage';
import { PaquetFlashcards } from '../modele';
import { FORMAT_SAUVEGARDE, NOMS_COLLECTIONS } from './contrat';
import { DepotStockage } from './depot-stockage';
import {
  ANCIENNES_CLES,
  PARAMETRES,
  assemblerRegles,
  initialisationsDemonstration,
  initialisationsEtudiant,
  separerRegles,
} from './initialisation';
import { MoteurMemoire } from './moteur';
import { RefusSauvegarde, lireSauvegarde, validerSauvegarde } from './sauvegarde';

const source = () => ({
  flashcards: async () => structuredClone(flashcardsJson) as PaquetFlashcards,
  regles: async () => donneesRegles(),
});
const vide = () => ({ format: FORMAT_SAUVEGARDE, version: 1, exporteeLe: '2026-12-06T10:00:00', collections: {} });

describe('sauvegarde : lecture et validation d’un fichier importé', () => {
  it('une sauvegarde exportée se relit telle quelle', async () => {
    const depot = new DepotStockage(new MoteurMemoire(), { espace: 'etudiant', initialisations: initialisationsEtudiant(source(), null) });
    await depot.profils.enregistrer({ id: 'principal', nom: 'Selim', photo: null, prochainCours: '10:00', matieres: ['pervasive'], examens: { pervasive: '2026-12-10' }, style: 'texte' });
    await depot.etatsCartes.enregistrer({ id: 'fc-01', su: false, le: '2026-12-06T10:00:00', vues: 2 });
    const sauvegarde = await depot.exporter();
    expect(lireSauvegarde(JSON.stringify(sauvegarde))).toEqual(sauvegarde);
    expect(sauvegarde.collections.flashcards).toHaveLength(10);
    expect(sauvegarde.collections.regles).toHaveLength(8);
  });

  it('une collection absente est vide', () => {
    const s = validerSauvegarde(vide());
    expect(Object.keys(s.collections)).toEqual([...NOMS_COLLECTIONS]);
    expect(s.collections.flashcards).toEqual([]);
  });

  it.each([
    ['pas du json', 'Le fichier n’est pas du JSON valide.'],
    ['[1, 2]', 'Ce n’est pas une sauvegarde de Révision·Contexte (format attendu : « revision-contexte.sauvegarde »).'],
    [JSON.stringify(donneesRegles()), 'Ce n’est pas une sauvegarde de Révision·Contexte'],
    [JSON.stringify({ ...vide(), version: 2 }), 'Version de sauvegarde 2 inconnue (attendue : 1).'],
    [JSON.stringify({ ...vide(), collections: null }), '« collections » manquant.'],
    [JSON.stringify({ ...vide(), collections: { flashcards: {} } }), '« flashcards » doit être une liste.'],
  ])('refuse %s', (texte, message) => {
    expect(() => lireSauvegarde(texte)).toThrow(RefusSauvegarde);
    expect(() => lireSauvegarde(texte)).toThrow(message);
  });

  it('dit où est l’élément invalide', () => {
    const carte = { id: 'perso-1', chapitre: 9, question: 'Q', reponse: 'R', exemple: '', origine: 'etudiant', modifieeLe: null };
    const avec = (collections: object) => () => validerSauvegarde({ ...vide(), collections });
    expect(avec({ flashcards: [carte, { ...carte, id: 'perso-2', question: 4 }] })).toThrow('flashcards[1] : « question » doit être un texte.');
    expect(avec({ flashcards: [carte, carte] })).toThrow('flashcards[1] : l\'identifiant « perso-1 » est en double.');
    expect(avec({ flashcards: [{ ...carte, id: '' }] })).toThrow('flashcards[0] : « id » doit être un texte non vide.');
    expect(avec({ flashcards: [{ ...carte, origine: 'pirate' }] })).toThrow('flashcards[0] : « origine » doit être l\'une des valeurs « cours », « etudiant ».');
    expect(avec({ sessions: ['texte'] })).toThrow('sessions[0] : un objet est attendu.');
    expect(avec({ etatsCartes: [{ id: 'fc-01', su: 'oui', le: '', vues: 1 }] })).toThrow('etatsCartes[0] : « su » doit être true ou false.');
    expect(avec({ lieux: [{ id: 'maison', latitude: 'N36', longitude: 10, precisionM: 15, le: '' }] })).toThrow(
      'lieux[0] : « latitude » doit être un nombre.',
    );
  });
});

describe('initialisation de la base au premier lancement', () => {
  it('/app : les flashcards et les règles viennent de public/data ; le reste est vide', async () => {
    const depot = new DepotStockage(new MoteurMemoire(), { espace: 'etudiant', initialisations: initialisationsEtudiant(source(), stockageMemoire()) });
    const cartes = await depot.flashcards.lister();
    expect(cartes.map((c) => c.id)).toEqual(['fc-01', 'fc-02', 'fc-03', 'fc-04', 'fc-05', 'fc-06', 'fc-07', 'fc-08', 'fc-09', 'fc-10']);
    expect(cartes.every((c) => c.origine === 'cours' && c.modifieeLe === null)).toBe(true);
    expect((await depot.regles.lister()).map((r) => r.id)).toEqual(['R1', 'R1b', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7']);
    expect(await depot.profils.lister()).toEqual([]);
    expect(await depot.lieux.lister()).toEqual([]);
    // Les réglages ne demandent rien au réseau.
    expect(await depot.parametres.lister()).toEqual([]);
  });

  it('reprend une seule fois ce que l’ancienne version gardait dans localStorage', async () => {
    const sansR3 = donneesRegles();
    sansR3.regles.find((r) => r.id === 'R3')!.active = false;
    const ancien = stockageMemoire({
      [ANCIENNES_CLES.profil]: JSON.stringify({ prochainCours: '09:00', dateExamen: '2026-12-10', style: 'texte' }),
      [ANCIENNES_CLES.lieux]: JSON.stringify({ maison: { latitude: 36.8, longitude: 10.18, precisionM: 15, le: '2026-12-06T21:00' }, campus: { latitude: 'non' } }),
      [ANCIENNES_CLES.regles]: JSON.stringify(sansR3),
      [ANCIENNES_CLES.annales]: JSON.stringify({ question: 2, reponses: { '2': 'Réponse' }, enregistreA: '14:10' }),
    });
    const depot = new DepotStockage(new MoteurMemoire(), { espace: 'etudiant', initialisations: initialisationsEtudiant(source(), ancien) });
    expect(await depot.profils.lister()).toEqual([
      { id: 'principal', nom: '', photo: null, prochainCours: '09:00', matieres: ['pervasive'], examens: { pervasive: '2026-12-10' }, style: 'texte' },
    ]);
    expect(await depot.lieux.lister()).toEqual([{ id: 'maison', latitude: 36.8, longitude: 10.18, precisionM: 15, le: '2026-12-06T21:00' }]);
    const regles = await depot.regles.lister();
    expect(regles.find((r) => r.id === 'R3')?.active).toBe(false);
    expect((await depot.parametres.lire(PARAMETRES.brouillonAnnales))?.valeur).toEqual({ question: 2, reponses: { '2': 'Réponse' }, enregistreA: '14:10' });
    expect(assemblerRegles(regles, await depot.parametres.lire(PARAMETRES.reglesFichier))).toEqual(sansR3);
  });

  it('/demo : seulement les flashcards du cours, rien de l’étudiant', async () => {
    const init = initialisationsDemonstration(source());
    expect(Object.keys(init)).toEqual(['flashcards']);
    const depot = new DepotStockage(new MoteurMemoire(), { espace: 'demonstration', initialisations: init });
    expect(await depot.flashcards.lister()).toHaveLength(10);
    expect(await depot.regles.lister()).toEqual([]);
  });

  it('règles : séparées pour la base, recomposées dans l’ordre du fichier (R10 après R9, pas après R1)', () => {
    const fichier = donneesRegles();
    for (const id of ['R9', 'R10']) fichier.regles.push({ ...fichier.regles.find((r) => r.id === 'R7')!, id, nom: `Règle ${id}` });
    const { regles, entete } = separerRegles(fichier);
    expect(regles).toHaveLength(10);
    expect(entete.id).toBe(PARAMETRES.reglesFichier);
    const rangeesParLaBase = [...regles].sort((a, b) => a.id.localeCompare(b.id));
    expect(assemblerRegles(rangeesParLaBase, entete)?.regles.map((r) => r.id)).toEqual(['R1', 'R1b', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R9', 'R10']);
    expect(assemblerRegles(regles, null)).toBeNull();
    expect(assemblerRegles([{ ...regles[0], evenement: 'inconnu' } as never], entete)).toBeNull();
  });
});
