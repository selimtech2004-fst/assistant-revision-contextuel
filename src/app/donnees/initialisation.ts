/**
 * Contenu de départ du dépôt, au premier lancement : les JSON de public/data (flashcards du cours, règles), et ce
 * que l'ancienne version gardait dans localStorage (profil, lieux, règles modifiées dans /admin, brouillon des
 * annales), repris une seule fois. Les anciennes clés restent en place, sans être relues ensuite.
 */

import { MATIERE_PAR_DEFAUT } from '../modele';
import type {
  CarteEnregistree,
  FichierRegles,
  LieuEnregistreDepot,
  PaquetFlashcards,
  Parametre,
  ProfilEnregistre,
  RegleEnregistree,
} from '../modele';
import { validerFichierRegles } from '../engine/regles-edition';
import type { Initialisations } from './depot-stockage';

/** Le profil de l'étudiant (un seul par navigateur). */
export const ID_PROFIL = 'principal';

/** Identifiants des réglages (collection « parametres »). */
export const PARAMETRES = {
  /** rules.json sans la liste des règles (seuils, exclusions, bonus) et l'ordre des règles. */
  reglesFichier: 'regles.fichier',
  /** rules.json tel qu'il était quand les règles ont été copiées : pour savoir s'il a changé depuis. */
  reglesOrigine: 'regles.origine',
  brouillonAnnales: 'brouillon-annales',
} as const;

/** Anciennes clés localStorage (versions d'avant la base locale). */
export const ANCIENNES_CLES = {
  profil: 'revision-contexte.profil',
  lieux: 'revision-contexte.lieux',
  regles: 'revision-contexte.regles',
  annales: 'revision-contexte.annales',
} as const;

/** Ce que l'initialisation lit dans public/data. */
export interface SourceInitiale {
  flashcards(): Promise<PaquetFlashcards>;
  regles(): Promise<FichierRegles>;
}

/** Lecture seule de l'ancien localStorage (null : indisponible). */
export interface AncienStockage {
  getItem(cle: string): string | null;
}

export interface EnTeteRegles {
  fichier: Omit<FichierRegles, 'regles'>;
  /** Ordre des règles dans le fichier (la base les rend triées par identifiant : R1, R10, R2…). */
  ordre: string[];
}

/** Cartes du cours d'une matière, prêtes pour la base ; celles d'Informatique pervasive restent sans matière. */
export function cartesDuCours(paquet: PaquetFlashcards, matiere: string = MATIERE_PAR_DEFAUT): CarteEnregistree[] {
  return paquet.cartes.map((c) => ({ ...c, ...(matiere !== MATIERE_PAR_DEFAUT ? { matiere } : {}), origine: 'cours', modifieeLe: null }));
}

/** Même forme (ordre des champs) que les règles validées ; un fichier que l'éditeur ne sait pas relire reste tel quel. */
export function normaliserRegles(fichier: FichierRegles): FichierRegles {
  try {
    return validerFichierRegles(fichier);
  } catch {
    return fichier;
  }
}

/** rules.json → les règles (collection « regles ») et l'en-tête (réglage « regles.fichier »). */
export function separerRegles(fichier: FichierRegles): { regles: RegleEnregistree[]; entete: Parametre } {
  const { regles, ...reste } = fichier;
  const entete: EnTeteRegles = { fichier: reste, ordre: regles.map((r) => r.id) };
  return { regles, entete: { id: PARAMETRES.reglesFichier, valeur: entete } };
}

/** Recompose rules.json depuis la base ; null si l'en-tête manque ou si le tout ne passe pas la validation. */
export function assemblerRegles(regles: RegleEnregistree[], entete: Parametre | null): FichierRegles | null {
  const e = entete?.valeur as EnTeteRegles | undefined;
  if (!e || typeof e !== 'object' || !e.fichier || !Array.isArray(e.ordre)) return null;
  const rang = (id: string) => {
    const i = e.ordre.indexOf(id);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  const ordonnees = [...regles].sort((a, b) => rang(a.id) - rang(b.id));
  try {
    return validerFichierRegles({ ...e.fichier, regles: ordonnees });
  } catch {
    return null;
  }
}

function lireAncien(stockage: AncienStockage | null, cle: string): unknown {
  try {
    const texte = stockage?.getItem(cle);
    return texte ? JSON.parse(texte) : null;
  } catch {
    return null;
  }
}

/** Règles modifiées dans /admin par l'ancienne version, si elles sont encore valides. */
function anciennesRegles(stockage: AncienStockage | null): FichierRegles | null {
  const brut = lireAncien(stockage, ANCIENNES_CLES.regles);
  if (!brut) return null;
  try {
    return validerFichierRegles(brut);
  } catch {
    return null;
  }
}

export function ancienProfil(stockage: AncienStockage | null): ProfilEnregistre[] {
  const p = lireAncien(stockage, ANCIENNES_CLES.profil) as Record<string, unknown> | null;
  if (!p || typeof p !== 'object') return [];
  const texte = (x: unknown) => (typeof x === 'string' ? x : null);
  return [
    {
      id: ID_PROFIL,
      nom: '',
      photo: null,
      prochainCours: texte(p['prochainCours']),
      // Avant les matières : une seule date d'examen, celle d'Informatique pervasive (validée à la lecture du profil).
      matieres: [MATIERE_PAR_DEFAUT],
      examens: texte(p['dateExamen']) ? { [MATIERE_PAR_DEFAUT]: texte(p['dateExamen']) as string } : {},
      style: p['style'] === 'texte' ? 'texte' : 'visuel',
    },
  ];
}

export function anciensLieux(stockage: AncienStockage | null): LieuEnregistreDepot[] {
  const brut = lireAncien(stockage, ANCIENNES_CLES.lieux) as Record<string, Record<string, unknown>> | null;
  if (!brut || typeof brut !== 'object') return [];
  return Object.entries(brut).flatMap(([id, p]) =>
    p && typeof p['latitude'] === 'number' && typeof p['longitude'] === 'number' && typeof p['precisionM'] === 'number'
      ? [{ id, latitude: p['latitude'], longitude: p['longitude'], precisionM: p['precisionM'], le: String(p['le'] ?? '') }]
      : [],
  );
}

/**
 * /app et /admin : JSON de public/data, plus ce que l'ancienne version avait gardé.
 * Les réglages ne demandent rien au réseau (le brouillon des annales se lit sans rules.json) : l'en-tête des règles
 * et la copie de rules.json y sont écrits par ReglesLocales au premier chargement des règles.
 */
export function initialisationsEtudiant(source: SourceInitiale, stockage: AncienStockage | null): Initialisations {
  return {
    flashcards: async () => cartesDuCours(await source.flashcards()),
    regles: async () => separerRegles(anciennesRegles(stockage) ?? normaliserRegles(await source.regles())).regles,
    parametres: async () => {
      const parametres: Parametre[] = [];
      const anciennes = anciennesRegles(stockage);
      if (anciennes) parametres.push(separerRegles(anciennes).entete);
      const brouillon = lireAncien(stockage, ANCIENNES_CLES.annales);
      if (brouillon) parametres.push({ id: PARAMETRES.brouillonAnnales, valeur: brouillon });
      return parametres;
    },
    profils: async () => ancienProfil(stockage),
    lieux: async () => anciensLieux(stockage),
  };
}

/** /demo : l'étudiant fictif repart des flashcards du cours à chaque ouverture. */
export function initialisationsDemonstration(source: SourceInitiale): Initialisations {
  return { flashcards: async () => cartesDuCours(await source.flashcards()) };
}
