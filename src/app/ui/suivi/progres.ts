/**
 * Progrès de l'étudiant, calculé sur ses vraies données (fonctions pures, testées) :
 * - un chapitre compte ses flashcards (du cours et les siennes) et ses questions de QCM ;
 * - une carte est maîtrisée si sa dernière réponse est « Je sais », une question si sa dernière réponse est juste ;
 * - progression du chapitre = éléments maîtrisés / éléments du chapitre ;
 * - progression globale = tous les éléments maîtrisés / tous les éléments (le même calcul que « N éléments maîtrisés sur M »).
 * Dans /demo (espace « demonstration »), la progression par chapitre reste celle de l'étudiant fictif des
 * scénarios (activites.json), comme avant ; ses séances, QCM et cartes viennent de la démonstration en cours.
 */

import type {
  CarteEnregistree,
  Chapitre,
  EtatCarte,
  QuestionQcm,
  ResultatAnnales,
  ResultatQcm,
  SessionRevision,
} from '../../modele';
import type { EspaceDonnees } from '../../donnees/depot';

export interface ProgresChapitre {
  numero: number;
  titre: string;
  /** Éléments maîtrisés et éléments du chapitre ; null dans /demo (progression des scénarios). */
  maitrises: number | null;
  total: number | null;
  pourcentage: number;
}

export interface Progres {
  /** `reel` : calculé sur les réponses de l'étudiant ; `scenario` : activites.json (/demo). */
  source: 'reel' | 'scenario';
  chapitres: ProgresChapitre[];
  /** En pourcentage : éléments maîtrisés / éléments (réel), moyenne des chapitres (scénario). */
  global: number;
}

export interface EntreeProgres {
  espace: EspaceDonnees;
  chapitres: Chapitre[];
  cartes: CarteEnregistree[];
  etats: Record<string, EtatCarte>;
  questionsQcm: QuestionQcm[];
  resultatsQcm: ResultatQcm[];
}

const pourcent = (part: number, total: number) => (total ? Math.round((100 * part) / total) : 0);

/** Dernière réponse à chaque question de QCM (résultats pris du plus ancien au plus récent). */
export function dernieresReponsesQcm(resultats: ResultatQcm[]): Map<string, boolean> {
  const dernieres = new Map<string, boolean>();
  for (const r of [...resultats].sort((a, b) => a.le.localeCompare(b.le))) {
    for (const rep of r.reponses) dernieres.set(rep.question, rep.juste);
  }
  return dernieres;
}

export function calculerProgres(e: EntreeProgres): Progres {
  if (e.espace === 'demonstration') {
    const chapitres = e.chapitres.map((c) => ({ numero: c.numero, titre: c.titre, maitrises: null, total: null, pourcentage: c.progression }));
    return { source: 'scenario', chapitres, global: moyenne(chapitres) };
  }
  const qcm = dernieresReponsesQcm(e.resultatsQcm);
  const chapitres = e.chapitres.map((c) => {
    const cartes = e.cartes.filter((x) => x.chapitre === c.numero);
    const questions = e.questionsQcm.filter((q) => q.chapitre === c.numero);
    const maitrises = cartes.filter((x) => e.etats[x.id]?.su === true).length + questions.filter((q) => qcm.get(q.id) === true).length;
    const total = cartes.length + questions.length;
    return { numero: c.numero, titre: c.titre, maitrises, total, pourcentage: pourcent(maitrises, total) };
  });
  const somme = (cle: 'maitrises' | 'total') => chapitres.reduce((s, c) => s + c[cle], 0);
  return { source: 'reel', chapitres, global: pourcent(somme('maitrises'), somme('total')) };
}

function moyenne(chapitres: { pourcentage: number }[]): number {
  return chapitres.length ? Math.round(chapitres.reduce((s, c) => s + c.pourcentage, 0) / chapitres.length) : 0;
}

export interface ScoreQcm {
  id: string;
  le: string;
  titre: string;
  bonnes: number;
  total: number;
  pourcentage: number;
}

/** Scores des QCM terminés, du plus récent au plus ancien. */
export function scoresQcm(resultats: ResultatQcm[]): ScoreQcm[] {
  return [...resultats]
    .sort((a, b) => b.le.localeCompare(a.le))
    .map((r) => {
      const bonnes = r.reponses.filter((x) => x.juste).length;
      return { id: r.id, le: r.le, titre: r.titre, bonnes, total: r.reponses.length, pourcentage: pourcent(bonnes, r.reponses.length) };
    });
}

/** Cartes dont la dernière réponse est « À revoir », la plus anciennement vue d'abord. */
export function cartesARevoir(cartes: CarteEnregistree[], etats: Record<string, EtatCarte>): CarteEnregistree[] {
  return cartes
    .filter((c) => etats[c.id]?.su === false)
    .sort((a, b) => etats[a.id].le.localeCompare(etats[b.id].le));
}

/**
 * Ordre des cartes d'une séance : à revoir (la plus ancienne d'abord), puis jamais vues (celles de l'étudiant
 * d'abord, puis le cours dans l'ordre de flashcards.json), puis sues (la plus anciennement vue d'abord).
 * Sans aucune réponse (/demo à l'ouverture), c'est l'ordre du fichier, comme avant.
 */
export function ordreDeSeance(cartes: CarteEnregistree[], etats: Record<string, EtatCarte>): CarteEnregistree[] {
  const rang = new Map(cartes.map((c, i) => [c.id, i]));
  const parDate = (a: CarteEnregistree, b: CarteEnregistree) => etats[a.id].le.localeCompare(etats[b.id].le);
  const nouvelles = cartes.filter((c) => !etats[c.id]);
  return [
    ...cartesARevoir(cartes, etats),
    ...nouvelles.filter((c) => c.origine === 'etudiant').sort((a, b) => (b.modifieeLe ?? '').localeCompare(a.modifieeLe ?? '')),
    ...nouvelles.filter((c) => c.origine === 'cours').sort((a, b) => rang.get(a.id)! - rang.get(b.id)!),
    ...cartes.filter((c) => etats[c.id]?.su === true).sort(parDate),
  ];
}

export interface JourHistorique {
  /** « Aujourd'hui », « Hier », « Jeudi 3 décembre ». */
  titre: string;
  sessions: SessionRevision[];
}

const JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

function dateDe(iso: string): Date {
  const [a, m, j] = iso.slice(0, 10).split('-').map(Number);
  return new Date(a, m - 1, j);
}

export function titreJour(iso: string, aujourdhui: Date): string {
  const d = dateDe(iso);
  const jour0 = new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), aujourdhui.getDate());
  const ecart = Math.round((jour0.getTime() - d.getTime()) / 86_400_000);
  if (ecart === 0) return 'Aujourd’hui';
  if (ecart === 1) return 'Hier';
  return `${JOURS[d.getDay()]} ${d.getDate()} ${MOIS[d.getMonth()]}`;
}

/** Séances groupées par jour, la plus récente d'abord. */
export function historiqueParJour(sessions: SessionRevision[], aujourdhui: Date): JourHistorique[] {
  const jours: JourHistorique[] = [];
  for (const s of [...sessions].sort((a, b) => b.debut.localeCompare(a.debut))) {
    const titre = titreJour(s.debut, aujourdhui);
    const dernier = jours.at(-1);
    if (dernier?.titre === titre) dernier.sessions.push(s);
    else jours.push({ titre, sessions: [s] });
  }
  return jours;
}

/** « 13,5/20 · 7/9 questions traitées · 52 min » ; sans note (épreuve d'avant la correction) : « 4/6 questions traitées · 18 min » */
export function texteAnnales(r: ResultatAnnales): string {
  const minutes = Math.max(1, Math.round(r.dureeS / 60));
  const traitees = `${r.repondues}/${r.questions} question${r.questions > 1 ? 's' : ''} traitée${r.repondues > 1 ? 's' : ''} · ${minutes} min`;
  if (typeof r.note20 !== 'number') return traitees;
  const points = typeof r.points === 'number' && typeof r.total === 'number' && r.total !== 20 ? ` (${nombre(r.points)}/${nombre(r.total)} pts)` : '';
  return `${nombre(r.note20)}/20${points} · ${traitees}`;
}

function nombre(n: number): string {
  return String(Math.round(n * 100) / 100).replace('.', ',');
}
