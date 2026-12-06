/** Cartes P / U / E de la console, contexte interprété et pastille du mode affiché sur le téléphone. */

import {
  Appareil,
  ConfigurationInterface,
  ContexteInterprete,
  LIBELLES_LIEUX,
  LIBELLES_RESEAUX,
  LIBELLES_SOURCES,
  Lieu,
  Reseau,
  ValeurInterpretee,
  VariableBrute,
  texteValeur,
} from '../modele';
import { deuxDecimales, heureCourte, texteConflits } from './textes-console';

export interface LigneValeur {
  libelle: string;
  valeur: string;
  /** Remplissage de la jauge, 0 à 100. */
  jauge: number;
  /** Capteur, état de la mesure et confiance. */
  source: string;
  /** La valeur affichée a changé depuis l'état précédent de la frise. */
  change: boolean;
  /** Confiance sous le seuil d'adaptation. */
  faible: boolean;
}

export interface DimensionContexte {
  lettre: 'P' | 'U' | 'E';
  nom: string;
  lignes: LigneValeur[];
}

const borne = (x: number) => Math.round(Math.max(0, Math.min(100, x)));
const majuscule = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

export function dimensionsContexte(
  ctx: ContexteInterprete,
  appareil: Appareil,
  precedent: ContexteInterprete | null,
  seuil: number,
): DimensionContexte[] {
  const lignes = (c: ContexteInterprete) => calculer(c, appareil, seuil);
  const courantes = lignes(ctx);
  const avant = precedent ? lignes(precedent) : null;
  const marquer = (groupe: LigneValeur[], i: number) =>
    groupe.map((l, j) => ({ ...l, change: avant !== null && avant[i][j].valeur !== l.valeur }));
  return [
    { lettre: 'P', nom: 'Plateforme', lignes: marquer(courantes[0], 0) },
    { lettre: 'U', nom: 'Utilisateur', lignes: marquer(courantes[1], 1) },
    { lettre: 'E', nom: 'Environnement', lignes: marquer(courantes[2], 2) },
  ];
}

function calculer(ctx: ContexteInterprete, appareil: Appareil, seuil: number): LigneValeur[][] {
  const d = ctx.details;
  const n = (v: VariableBrute) => (typeof d[v].valeur === 'number' ? (d[v].valeur as number) : null);
  const ligne = (libelle: string, v: VariableBrute, valeur: string, jauge: number, source: string): LigneValeur => ({
    libelle,
    valeur: d[v].statut === 'estimee' ? `≈ ${valeur}` : valeur,
    jauge: borne(jauge),
    source: origine(d[v], source, ctx.anomalies.find((a) => a.variable === v)?.code === 'hors-plage'),
    change: false,
    faible: d[v].statut !== 'inconnue' && d[v].confiance < seuil,
  });

  const batterie = n('batterie');
  const reseau = d.reseau.valeur as Reseau | null;
  const temps = n('tempsDisponibleMin');
  const examen = n('examenJours');
  const minutes = typeof ctx.valeurs.minutesAvantCours === 'number' ? ctx.valeurs.minutesAvantCours : null;
  const lieu = d.lieu.valeur as Lieu | null;
  const bruit = n('bruitDb');
  const vitesse = n('vitesseKmh');
  const conflitLieu = ctx.conflits.some((c) => c.variable === 'lieu');

  const plateforme: LigneValeur[] = [
    {
      libelle: 'Terminal',
      valeur: { mobile: 'Smartphone', tablette: 'Tablette', pc: 'PC' }[appareil.terminal],
      jauge: 100,
      source: `système · écran ${appareil.largeur} px · ${appareil.terminal === 'pc' ? 'clavier et souris' : 'tactile'}`,
      change: false,
      faible: false,
    },
    ligne('Batterie', 'batterie', texteValeur('batterie', batterie), batterie ?? 0, `système · ${d.enCharge.valeur ? 'en charge' : 'non chargé'}`),
    ligne('Réseau', 'reseau', reseau ? LIBELLES_RESEAUX[reseau] : 'inconnu', reseau === 'wifi' ? 100 : reseau === '4g' ? 70 : 0, 'système · connexion'),
  ];

  const utilisateur: LigneValeur[] = [
    ligne('Temps disponible', 'tempsDisponibleMin', texteValeur('tempsDisponibleMin', temps), ((temps ?? 0) / 30) * 100, 'agenda · avant le cours'),
    ligne('Examen', 'examenJours', examen === null ? 'aucun' : `J-${examen}`, examen === null ? 0 : 100 - examen * 7, "profil · date d'examen"),
    ligne(
      'Prochain cours',
      'prochainCours',
      d.prochainCours.valeur ? texteValeur('prochainCours', d.prochainCours.valeur) : 'aucun',
      minutes === null ? 0 : 100 - (minutes / 60) * 100,
      minutes === null ? 'agenda · pas de cours avant demain' : `agenda · dans ${Math.round(minutes)} min`,
    ),
  ];

  const sourceLieu = conflitLieu
    ? `${texteConflits(ctx).find((t) => t.includes('≠')) ?? 'sources en désaccord'} · confiance ${deuxDecimales(d.lieu.confiance)}`
    : `${LIBELLES_SOURCES[d.lieu.source]} · confiance ${deuxDecimales(d.lieu.confiance)}`;
  const environnement: LigneValeur[] = [
    ligne('Lieu', 'lieu', lieu ? majuscule(LIBELLES_LIEUX[lieu] ?? lieu) : 'inconnu', d.lieu.confiance * 100, sourceLieu),
    ligne(
      'Bruit',
      'bruitDb',
      bruit === null ? (ctx.anomalies.some((a) => a.variable === 'bruitDb' && a.code === 'refus') ? '— micro refusé' : 'inconnu') : texteValeur('bruitDb', bruit),
      ((bruit ?? 0) / 110) * 100,
      'micro · plage 30–110 dB',
    ),
    ligne('Vitesse', 'vitesseKmh', vitesse === null ? '— GPS perdu' : texteValeur('vitesseKmh', vitesse), ((vitesse ?? 0) / 40) * 100, `GPS · confiance ${deuxDecimales(d.vitesseKmh.confiance)}`),
  ];

  return [plateforme, utilisateur, environnement];
}

/** Source affichée selon l'état de la valeur (mesurée, estimée, corrigée, inconnue). */
function origine(d: ValeurInterpretee, mesuree: string, rejetee: boolean): string {
  const source = LIBELLES_SOURCES[d.source];
  switch (d.statut) {
    case 'mesuree':
      return mesuree;
    case 'estimee':
      return `${source} ${rejetee ? 'hors plage, rejeté' : 'muet'} · estimé (${heureCourte(d.mesureeA ?? '')}) · confiance ${deuxDecimales(d.confiance)}`;
    case 'corrigee':
      return `réponse de l'étudiant · confiance ${deuxDecimales(d.confiance)}`;
    case 'inconnue':
      return `${source} · aucune valeur, jamais estimée`;
  }
}

export interface Pastille {
  texte: string;
  /** Couleurs de la pastille : celles du mode affiché. */
  ton: 'standard' | 'transport' | 'soir' | 'sur';
}

/** « Transport · éco proposé », « Transport (maintenu) », « Affichage sûr », « Standard · fin de session »… */
export function pastilleEcran(c: ConfigurationInterface, maintenu: boolean, question = false, etroit = false): Pastille {
  // « Où êtes-vous ? » à l'écran (proposé, ou ouvert par l'étudiant : `question`) : « Affichage sûr », comme l'écran.
  if (c.affichageSur || question || c.proposition?.type === 'confirmation-lieu') return { texte: 'Affichage sûr', ton: 'sur' };
  const base = { standard: 'Standard', transport: 'Transport', soir: 'Soir' }[c.mode];
  const suites: string[] = [];
  if (c.proposition?.type === 'economie') suites.push('éco proposé');
  else if (c.economie) suites.push('éco');
  if (c.horsLigne) suites.push('hors ligne');
  if (c.seanceCourte) suites.push('séance courte');
  if (c.proposition?.type === 'reprise') suites.push('fin de session');
  if (c.miseEnPage === 'deux-colonnes' && !etroit) suites.push('deux colonnes');
  const titre = c.mode === 'transport' && maintenu ? `${base} (maintenu)` : base;
  return { texte: [titre, ...suites].join(' · '), ton: c.mode };
}
