/** Données d'affichage partagées par les écrans de l'étudiant (calculées à partir de l'étape courante). */

import {
  Action,
  CatalogueActivites,
  ConfigurationInterface,
  ContexteInterprete,
  EtapeAssistant,
  LIBELLES_LIEUX,
  LIBELLES_RESEAUX,
  Lieu,
  Reseau,
  ScoreActivite,
  TypeActivite,
  nombre,
} from '../modele';
import { estRaisonAudio } from '../engine/rules-engine/moteur-regles';

export interface ActiviteAffichee {
  id: string;
  type: TypeActivite;
  titre: string;
  /** « Flashcards », « QCM rapide », « Annales 2025 » : pour les colonnes étroites. */
  titreCourt: string;
  /** « Ch. 11 · 12 questions » */
  detail: string;
  /** Détail sans chapitre, pour la carte recommandée : « 10 cartes ». */
  contenu: string;
  dureeMin: number;
  score: number;
  /** « R1 +40 · mobile +20 » */
  points: string;
  exclue: boolean;
  /** « 20 min > 18 min · hors ligne » */
  raisons: string;
  /** Exclue parce que le réseau manque : affichée hachurée. */
  horsLigne: boolean;
}

export interface ActivitesEcran {
  recommandee: ActiviteAffichee | null;
  alternative: ActiviteAffichee | null;
  /** Toutes les autres, dans l'ordre du classement (exclues à la fin). */
  autres: ActiviteAffichee[];
  /** Tout le classement, pour « Pourquoi ? ». */
  classement: ActiviteAffichee[];
}

export function activitesEcran(etape: EtapeAssistant, catalogue: CatalogueActivites | null): ActivitesEcran {
  const c = etape.configuration;
  const classement = etape.decision.classement.map((s) => afficher(s, catalogue));
  const trouver = (id: string | null) => classement.find((a) => a.id === id) ?? null;
  return {
    recommandee: trouver(c.activiteRecommandee),
    alternative: trouver(c.alternative),
    autres: classement.filter((a) => a.id !== c.activiteRecommandee && a.id !== c.alternative),
    classement,
  };
}

function afficher(s: ScoreActivite, catalogue: CatalogueActivites | null): ActiviteAffichee {
  const a = catalogue?.activites.find((x) => x.id === s.activiteId);
  const contenu = (s.version === 'courte' ? a?.versionCourte?.detail : a?.detail) ?? '';
  return {
    id: s.activiteId,
    type: s.type,
    titre: s.titre,
    titreCourt: titreCourt(s.titre),
    detail: a?.chapitre ? `Ch. ${a.chapitre} · ${contenu}` : contenu,
    contenu,
    dureeMin: s.dureeMin,
    score: s.score,
    points: s.details.map((d) => `${d.origine} +${d.points}`).join(' · '),
    exclue: s.exclue,
    raisons: s.raisonsExclusion.join(' · '),
    horsLigne: s.raisonsExclusion.includes('hors ligne'),
  };
}

/**
 * Pourquoi le son est interdit maintenant (bruit fort ou inconnu, contexte incertain, mode économie) : la raison
 * d'exclusion de l'activité audio donnée par le moteur ; null : la lecture à voix haute est permise.
 */
export function interdictionAudio(etape: EtapeAssistant): string | null {
  const audio = etape.decision.classement.find((s) => s.type === 'audio');
  return audio?.raisonsExclusion.find(estRaisonAudio) ?? null;
}

/** « QCM ciblé · points faibles » → « QCM ciblé » ; « Annales 2025 — partie 1 » → « Annales 2025 ». */
export function titreCourt(titre: string): string {
  return titre.split(/ · | — /)[0];
}

/** « adaptation dynamique » pour « Flashcards · adaptation dynamique ». */
export function sousTitre(titre: string): string {
  return titre.split(/ · | — /).slice(1).join(' · ');
}

const COMMENCER: Record<TypeActivite, string> = {
  annales: 'Commencer les annales',
  qcm: 'Commencer le QCM',
  flashcards: 'Commencer les flashcards',
  audio: 'Écouter le résumé',
  resume: 'Lire le résumé',
};

export function libelleCommencer(type: TypeActivite): string {
  return COMMENCER[type];
}

const TYPES: Record<TypeActivite, string> = {
  annales: 'Annales',
  qcm: 'QCM',
  flashcards: 'Flashcards',
  audio: 'Audio',
  resume: 'Résumé',
};

export function libelleType(type: TypeActivite): string {
  return TYPES[type];
}

/** Bouton « Réessayer » de l'écran hors ligne (/app seulement) : vérification en cours, puis son résultat. */
export interface EtatReessai {
  enCours: boolean;
  /** « Toujours hors ligne · vérifié à 14:32 » */
  message: string | null;
}

/** Bouton Annuler d'une adaptation forte : la règle et son libellé. */
export interface Annulation {
  regle: string;
  action: Action | null;
  texte: string;
}

/** Libellé du bouton Annuler de chaque adaptation forte. */
export const LIBELLES_ANNULER: Partial<Record<Action, string>> = {
  'mode-transport': 'Affichage standard',
  'couper-son': 'Remettre le son',
  'mode-soir': 'Affichage standard',
  'seance-courte': 'Séance normale',
  'annales-en-tete': 'Ne plus mettre les annales en tête',
  'affichage-complet': 'Affichage simple',
};

/** Titre de l'écran « Pourquoi ? ». */
export const QUESTIONS_POURQUOI: Record<Action, string> = {
  'mode-transport': 'Pourquoi le mode transport ?',
  'couper-son': 'Pourquoi le son coupé ?',
  'proposer-economie': 'Pourquoi le mode économie ?',
  'contenus-hors-ligne': 'Pourquoi le mode hors ligne ?',
  'seance-courte': 'Pourquoi une séance courte ?',
  'annales-en-tete': 'Pourquoi les annales en tête ?',
  'sauvegarder-proposer-reprise': 'Pourquoi la fin de session ?',
  'mode-soir': 'Pourquoi le mode soir ?',
  'affichage-complet': "Pourquoi l'affichage complet ?",
};

export interface PuceContexte {
  texte: string;
  icone: 'maison' | 'bus' | 'lieu' | 'aucune';
}

/** Puces de l'en-tête standard : lieu, bruit, réseau, batterie. */
export function pucesContexte(ctx: ContexteInterprete): PuceContexte[] {
  const v = ctx.valeurs;
  const lieu = v.lieu as Lieu | null;
  const reseau = v.reseau as Reseau | null;
  const puces: PuceContexte[] = [
    {
      texte: lieu ? majuscule(LIBELLES_LIEUX[lieu]) : 'Lieu inconnu',
      icone: lieu === 'maison' ? 'maison' : lieu === 'bus' ? 'bus' : 'lieu',
    },
    { texte: typeof v.bruitDb === 'number' ? `${nombre(v.bruitDb)} dB` : 'Bruit inconnu', icone: 'aucune' },
    { texte: reseau ? (reseau === 'aucun' ? 'Hors ligne' : LIBELLES_RESEAUX[reseau]) : 'Réseau ?', icone: 'aucune' },
  ];
  if (typeof v.batterie === 'number') puces.push({ texte: `${nombre(v.batterie)} %`, icone: 'aucune' });
  return puces;
}

/**
 * Écran PC à deux colonnes (maquette BureauBibliotheque) : terminal ordinateur (ou affichage complet) en mode standard.
 * Le soir garde son accueil ; un contexte incertain garde l'affichage sûr.
 */
export function affichageBureau(c: ConfigurationInterface | null | undefined): boolean {
  return !!c && c.mode === 'standard' && c.miseEnPage === 'deux-colonnes' && !c.affichageSur;
}

/** « BUS · 25 KM/H · 82 dB · 4G · 20 % » */
export function ligneTransport(ctx: ContexteInterprete): string {
  const v = ctx.valeurs;
  const lieu = v.lieu as Lieu | null;
  const reseau = v.reseau as Reseau | null;
  const morceaux = [
    lieu ? LIBELLES_LIEUX[lieu].toUpperCase() : 'LIEU ?',
    typeof v.vitesseKmh === 'number' ? `${nombre(v.vitesseKmh)} KM/H` : 'VITESSE ?',
    typeof v.bruitDb === 'number' ? `${nombre(v.bruitDb)} dB` : 'BRUIT ?',
    reseau ? (reseau === 'aucun' ? 'HORS LIGNE' : LIBELLES_RESEAUX[reseau].toUpperCase()) : 'RÉSEAU ?',
  ];
  if (typeof v.batterie === 'number') morceaux.push(`${nombre(v.batterie)} %`);
  return morceaux.join(' · ');
}

/** Progression moyenne des chapitres, en pourcentage. */
export function progression(catalogue: CatalogueActivites | null): number {
  const chapitres = catalogue?.chapitres ?? [];
  if (!chapitres.length) return 0;
  return Math.round(chapitres.reduce((s, c) => s + c.progression, 0) / chapitres.length);
}

/** 0,92 → « 0,92 » */
export function confiance(x: number): string {
  return x.toFixed(2).replace('.', ',');
}

export function majuscule(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/** Durées proposées par « Combien de temps avez-vous ? ». */
export const TEMPS_PROPOSES = [5, 10, 15, 20] as const;

/** Raison d'exclusion « durée > temps disponible » du moteur : « 20 min > 18 min ». */
const TROP_LONGUE = /^\d+ min > \d+ min$/;

/**
 * Retour affiché après « Combien de temps avez-vous ? » : toujours une phrase, même quand rien ne change.
 * « Avec 10 min : Flashcards (10 min) en tête · séance courte de 10 cartes · 3 activités trop longues mises de côté. »
 * « Avec 20 min : rien ne change, Flashcards (10 min) reste en tête. »
 */
export function retourTemps(avant: EtapeAssistant | null, apres: EtapeAssistant, minutes: number): string {
  const enTete = (e: EtapeAssistant | null) =>
    e?.decision.classement.find((s) => s.activiteId === e.configuration.activiteRecommandee) ?? null;
  const tropLongues = (e: EtapeAssistant | null) =>
    e ? e.decision.classement.filter((s) => s.raisonsExclusion.some((r) => TROP_LONGUE.test(r))).length : 0;
  const tete = enTete(apres);
  const debut = `Avec ${minutes} min`;
  if (!tete) return `${debut} : aucune activité ne tient dans ce temps.`;
  const activite = `${tete.titre} (${tete.dureeMin} min)`;
  const nouvelles = Math.max(0, tropLongues(apres) - tropLongues(avant));
  const courte = apres.configuration.seanceCourte && !avant?.configuration.seanceCourte;
  if (enTete(avant)?.activiteId === tete.activiteId && !nouvelles && !courte) {
    return `${debut} : rien ne change, ${activite} reste en tête.`;
  }
  const suites = [`${activite} en tête`];
  if (courte) suites.push('séance courte de 10 cartes');
  if (nouvelles) {
    const s = nouvelles > 1 ? 's' : '';
    suites.push(`${nouvelles} activité${s} trop longue${s} mise${s} de côté`);
  }
  return `${debut} : ${suites.join(' · ')}.`;
}
