/**
 * Annales : fonctions pures pour les sujets (parties de 20 min au plus), la correction (automatique pour les
 * questions fermées, grille de barème pour les questions ouvertes), la note sur 20, le chronomètre et le plan
 * de travail de l'écran PC.
 */

import { CelluleTableau, CritereBareme, ExerciceAnnale, QuestionAnnale, QuestionTableau, SujetAnnales } from '../../modele';

/** Rafraîchissement des chronomètres : l'horloge peut être accélérée (×60 : un quart de minute par pas). */
export const PAS_CHRONO_MS = 250;

/** Sur téléphone et en transport, une épreuve se fait par parties de 20 min au plus (version courte des annales). */
export const DUREE_PARTIE_MIN = 20;

/** Une question et l'exercice auquel elle appartient. */
export interface ElementSujet {
  exercice: ExerciceAnnale;
  question: QuestionAnnale;
}

export interface PartieAnnales {
  numero: number;
  elements: ElementSujet[];
  dureeMin: number;
  points: number;
}

/** Ce que l'étudiant compose : le sujet entier, ou une de ses parties. */
export interface Epreuve {
  sujet: SujetAnnales;
  /** null : sujet complet. */
  partie: number | null;
  elements: ElementSujet[];
  dureeMin: number;
  points: number;
}

export function elementsDuSujet(sujet: SujetAnnales): ElementSujet[] {
  return sujet.exercices.flatMap((exercice) => exercice.questions.map((question) => ({ exercice, question })));
}

/**
 * Parties de `maxMin` minutes au plus, dans l'ordre du sujet. Une question n'est jamais coupée ; un exercice
 * peut l'être (son énoncé est alors rappelé dans la partie suivante).
 */
export function partiesDuSujet(sujet: SujetAnnales, maxMin = DUREE_PARTIE_MIN): PartieAnnales[] {
  const parties: PartieAnnales[] = [];
  let courante: PartieAnnales | null = null;
  for (const e of elementsDuSujet(sujet)) {
    if (!courante || courante.dureeMin + e.question.dureeMin > maxMin) {
      courante = { numero: parties.length + 1, elements: [], dureeMin: 0, points: 0 };
      parties.push(courante);
    }
    courante.elements.push(e);
    courante.dureeMin += e.question.dureeMin;
    courante.points += e.question.points;
  }
  return parties;
}

export function epreuve(sujet: SujetAnnales, partie: number | null, maxMin = DUREE_PARTIE_MIN): Epreuve | null {
  if (partie === null) {
    const elements = elementsDuSujet(sujet);
    return { sujet, partie: null, elements, dureeMin: sujet.dureeMin, points: somme(elements.map((e) => e.question.points)) };
  }
  const p = partiesDuSujet(sujet, maxMin).find((x) => x.numero === partie);
  return p ? { sujet, partie, elements: p.elements, dureeMin: p.dureeMin, points: p.points } : null;
}

/** « Ex. 1–2 », « Ex. 3 » : exercices couverts par une partie. */
export function exercicesDe(elements: readonly ElementSujet[]): string {
  const numeros = [...new Set(elements.map((e) => e.exercice.numero))];
  return numeros.length > 1 ? `Ex. ${numeros[0]}–${numeros.at(-1)}` : `Ex. ${numeros[0]}`;
}

// --- Saisie ---

/** Clés du brouillon : la réponse, la justification d'un vrai ou faux, une cellule de tableau. */
export const cleJustification = (id: string) => `${id}:j`;
export const cleCellule = (id: string, ligne: number, colonne: number) => `${id}:${ligne}.${colonne}`;

/** « 0,81 », « 1 000 », « −3 », « 12.5 » → nombre ; null si ce n'en est pas un. */
export function lireNombre(texte: string): number | null {
  const t = texte.trim().replace(/[\s  ]/g, '').replace(',', '.').replace('−', '-');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(t)) return null;
  return Number(t);
}

/** Pour comparer un texte saisi : minuscules, sans accents ni espaces superflues, sans ponctuation finale. */
export function normaliserTexte(texte: string): string {
  return texte
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[\s.;!]+$/, '')
    .trim();
}

export function aRemplir(cellule: CelluleTableau): boolean {
  return !('texte' in cellule);
}

/** Cellules à remplir d'un tableau, dans l'ordre de lecture. */
export function cellulesARemplir(q: QuestionTableau): { ligne: number; colonne: number; cellule: CelluleTableau }[] {
  return q.lignes.flatMap((l, ligne) => l.map((cellule, colonne) => ({ ligne, colonne, cellule })).filter((c) => aRemplir(c.cellule)));
}

/** La question a-t-elle une réponse (même partielle) ? */
export function estRepondue(q: QuestionAnnale, reponses: Readonly<Record<string, string>>): boolean {
  if (q.type === 'tableau') return cellulesARemplir(q).some((c) => reponses[cleCellule(q.id, c.ligne, c.colonne)]?.trim());
  if (q.type === 'vrai-faux') return !!reponses[q.id] || !!reponses[cleJustification(q.id)]?.trim();
  return !!reponses[q.id]?.trim();
}

// --- Correction ---

export interface CelluleCorrigee {
  ligne: number;
  colonne: number;
  saisie: string;
  juste: boolean;
  attendue: string;
}

export interface CorrectionQuestion {
  id: string;
  points: number;
  /** Points de la partie corrigée automatiquement, et leur maximum (0 pour une question ouverte). */
  auto: number;
  autoMax: number;
  /** Partie automatique juste ; null : aucune (question ouverte) ; pour un tableau, toutes les cellules justes. */
  juste: boolean | null;
  /** Réponse attendue, lisible (partie automatique) ; null : question ouverte. */
  attendue: string | null;
  cellules: CelluleCorrigee[];
  /** Grille d'auto-évaluation : question ouverte, justification d'un vrai ou faux. */
  bareme: CritereBareme[];
  coches: boolean[];
  obtenus: number;
}

/** « 0,81 », « 1,5 » : nombres à la française, sans zéros inutiles. */
export function nombreFr(n: number): string {
  return String(Math.round(n * 1000) / 1000).replace('.', ',');
}

function celluleJuste(cellule: CelluleTableau, saisie: string): boolean {
  if ('nombre' in cellule) {
    const n = lireNombre(saisie);
    return n !== null && Math.abs(n - cellule.nombre) <= (cellule.tolerance ?? 0) + 1e-9;
  }
  if ('accepte' in cellule) return cellule.accepte.some((a) => normaliserTexte(a) === normaliserTexte(saisie));
  return true;
}

function attendueCellule(cellule: CelluleTableau): string {
  if ('nombre' in cellule) return nombreFr(cellule.nombre);
  if ('accepte' in cellule) return cellule.accepte[0];
  return cellule.texte;
}

/**
 * Corrige une question : la partie fermée d'après la saisie, la partie ouverte d'après les critères cochés par
 * l'étudiant (`coches` : indices des critères de la grille qu'il estime remplis).
 */
export function corrigerQuestion(q: QuestionAnnale, reponses: Readonly<Record<string, string>>, coches: readonly number[] = []): CorrectionQuestion {
  const bareme = q.type === 'ouverte' || q.type === 'vrai-faux' ? q.bareme : [];
  const grille = bareme.map((_, i) => coches.includes(i));
  const autoEvalue = somme(bareme.filter((_, i) => grille[i]).map((c) => c.points));
  const base = { id: q.id, points: q.points, bareme, coches: grille, cellules: [] as CelluleCorrigee[] };
  const saisie = reponses[q.id] ?? '';
  switch (q.type) {
    case 'ouverte':
      return { ...base, auto: 0, autoMax: 0, juste: null, attendue: null, obtenus: autoEvalue };
    case 'numerique': {
      const n = lireNombre(saisie);
      const juste = n !== null && Math.abs(n - q.reponse) <= q.tolerance + 1e-9;
      const unite = q.unite ? ` ${q.unite}` : '';
      const marge = q.tolerance ? ` (à ${nombreFr(q.tolerance)} près)` : '';
      return { ...base, auto: juste ? q.points : 0, autoMax: q.points, juste, attendue: `${nombreFr(q.reponse)}${unite}${marge}`, obtenus: juste ? q.points : 0 };
    }
    case 'choix': {
      const juste = saisie !== '' && Number(saisie) === q.bonne;
      return { ...base, auto: juste ? q.points : 0, autoMax: q.points, juste, attendue: q.choix[q.bonne], obtenus: juste ? q.points : 0 };
    }
    case 'vrai-faux': {
      const juste = saisie === (q.reponse ? 'vrai' : 'faux');
      const auto = juste ? q.pointsChoix : 0;
      return { ...base, auto, autoMax: q.pointsChoix, juste, attendue: q.reponse ? 'Vrai' : 'Faux', obtenus: auto + autoEvalue };
    }
    case 'tableau': {
      const aRemplirListe = cellulesARemplir(q);
      const parCellule = aRemplirListe.length ? q.points / aRemplirListe.length : 0;
      const cellules = aRemplirListe.map(({ ligne, colonne, cellule }) => {
        const s = reponses[cleCellule(q.id, ligne, colonne)] ?? '';
        return { ligne, colonne, saisie: s, juste: celluleJuste(cellule, s), attendue: attendueCellule(cellule) };
      });
      const auto = arrondi(cellules.filter((c) => c.juste).length * parCellule);
      return { ...base, cellules, auto, autoMax: q.points, juste: cellules.every((c) => c.juste), attendue: null, obtenus: auto };
    }
  }
}

/** Note sur 20, au quart de point : 13,25 / 20. */
export function noteSur20(obtenus: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((obtenus / total) * 20 * 4) / 4;
}

export function somme(valeurs: readonly number[]): number {
  return arrondi(valeurs.reduce((t, v) => t + v, 0));
}

function arrondi(n: number): number {
  return Math.round(n * 1000) / 1000;
}

// --- Chronomètre et plan ---

/** 4360 → « 01:12:40 » */
export function chrono(secondes: number): string {
  const s = Math.max(0, Math.floor(secondes));
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, '0')).join(':');
}

/** 90 → « 1 h 30 », 120 → « 2 h », 45 → « 45 min » */
export function dureeCourte(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}

/** 120 → « 2 heures », 90 → « 1 h 30 », 45 → « 45 minutes » : pour les phrases. */
export function dureeLongue(minutes: number): string {
  if (minutes < 60) return `${minutes} minute${minutes > 1 ? 's' : ''}`;
  if (minutes % 60) return dureeCourte(minutes);
  const h = minutes / 60;
  return `${h} heure${h > 1 ? 's' : ''}`;
}

/** « 14:00:00 » + 95 s → « 14:01 » */
export function ajouterSecondes(heure: string, secondes: number): string {
  const [h, m, s = 0] = heure.split(':').map(Number);
  const total = (((h * 3600 + m * 60 + s + Math.floor(secondes)) % 86400) + 86400) % 86400;
  return `${String(Math.floor(total / 3600)).padStart(2, '0')}:${String(Math.floor((total % 3600) / 60)).padStart(2, '0')}`;
}

/** « Proposez **deux règles ECA** » → texte normal et passages en gras (sans HTML). */
export function enParties(texte: string): { texte: string; gras: boolean }[] {
  return texte
    .split('**')
    .map((t, i) => ({ texte: t, gras: i % 2 === 1 }))
    .filter((p) => p.texte);
}

export interface EtapePlan {
  heure: string;
  libelle: string;
  dureeMin: number;
}

/** Le plan couvre au plus une séance de 2 h : aucune étape de plus de 120 min, même avec 16 h devant soi. */
export const PLAN_MAX_MIN = 120;

/**
 * Plan du temps disponible : l'activité, une pause de 10 min, puis la correction et les points faibles.
 * 120 min d'annales de 90 min à 14:00 → 14:00 annales (90), 15:30 pause (10), 15:40 correction (20).
 * Au-delà de 2 h (979 min avant minuit), le plan s'arrête aux 2 prochaines heures.
 */
export function planDuTemps(debut: string, disponibleMin: number, activite: { libelle: string; dureeMin: number }, suite: string): EtapePlan[] {
  const tempsMin = Math.min(disponibleMin, PLAN_MAX_MIN);
  const plan: EtapePlan[] = [];
  let ecoule = 0;
  const ajouter = (libelle: string, dureeMin: number) => {
    plan.push({ heure: ajouterSecondes(debut, ecoule * 60), libelle, dureeMin });
    ecoule += dureeMin;
  };
  ajouter(activite.libelle, Math.min(activite.dureeMin, tempsMin));
  const reste = tempsMin - ecoule;
  if (reste >= 20) {
    ajouter('Pause', 10);
    ajouter(suite, reste - 10);
  } else if (reste > 0) {
    ajouter(suite, reste);
  }
  return plan;
}
