/**
 * Carte « Décision du moteur » de la console et code de chaque état de la frise.
 * Priorité : contexte incertain (CONF) > règle déclenchée > hystérésis (HYS) > fin de règle (R1↓)
 * > durée en cours (DUR) > anomalie de capteur (ACQ) > contexte confirmé par l'étudiant (ETU) > rien (—).
 * Une règle qui s'arrête parce que sa valeur est devenue inconnue ou a été rejetée (micro refusé : fin de R1b)
 * laisse la place à l'anomalie (ACQ), la fin de règle passe dans « autres ».
 */

import {
  Anomalie,
  EtapeAssistant,
  FichierRegles,
  LIBELLES_VARIABLES,
  NatureJournal,
  RegleEca,
  VARIABLES_BRUTES,
  texteDuree,
  texteValeur,
} from '../modele';
import { PRIORITE, regleParId } from '../engine/adaptation/configuration';
import {
  INITIATIVES_COURTES,
  conditionChiffree,
  conditionsFausses,
  conjonction,
  deuxDecimales,
  effetVisible,
  texteConfiance,
  texteConflits,
  texteTypes,
  TITRES_ANOMALIE,
  titreSortie,
} from './textes-console';

export interface DecisionResumee {
  /** « R1 », « CONF », « HYS », « R1↓ », « DUR », « ACQ », « ETU », « — » */
  code: string;
  /** Couleur du badge : regle (jaune), alerte (orange), sortie et aucune (gris). */
  nature: NatureJournal;
  titre: string;
  /** Conditions avec leurs valeurs : « vitesse 25 > 15 km/h ∧ bruit 82 ≥ 70 dB · stable 30 s ». */
  condition: string;
  initiative: string;
  type: string;
  action: string;
  /** Autres règles déclenchées au même instant. */
  autres: string[];
}

export function resumerDecision(etape: EtapeAssistant, regles: FichierRegles): DecisionResumee {
  const { contexte: ctx, decision: d, configuration: c } = etape;

  if (d.bloquee) {
    return {
      code: 'CONF',
      nature: 'alerte',
      titre: 'Contexte incertain',
      condition: [...texteConflits(ctx), texteConfiance(ctx, regles.seuilConfiance)].join(' · '),
      initiative: INITIATIVES_COURTES.mixte,
      type: 'Contenu + interaction',
      action: "Pas d'adaptation risquée : affichage sûr et demande de confirmation",
      autres: [],
    };
  }

  const declenchees = trier(d.declenchees.map((id) => regleParId(regles, id)));
  if (declenchees.length) {
    const [r, ...autres] = declenchees;
    const valeurs = r.conditions.map((x) => conditionChiffree(x, ctx.valeurs[x.variable]));
    const duree = ctx.maintenus[r.id]?.dureeEntreeS;
    const stable = r.pendantS && duree !== null && duree !== undefined ? ` · stable ${texteDuree(duree)}` : '';
    return {
      code: r.id,
      nature: 'regle',
      titre: r.nom,
      condition: conjonction(valeurs) + stable,
      initiative: INITIATIVES_COURTES[r.initiative],
      type: texteTypes(r.typesAdaptation),
      action: d.annulees.includes(r.id)
        ? "Annulé par l'étudiant : l'effet disparaît jusqu'à la fin de la règle"
        : effetVisible(r, c),
      autres: autres.map((x) => x.id),
    };
  }

  const terminees = trier(d.terminees.map((id) => regleParId(regles, id)));
  const hysteresis = regleMaintenueEnSortie(etape, regles);
  if (hysteresis?.sortie) {
    const m = ctx.maintenus[hysteresis.id];
    const sortie = conjonction(hysteresis.sortie.conditions.map((x) => conditionChiffree(x, ctx.valeurs[x.variable])));
    return {
      code: 'HYS',
      nature: 'sortie',
      titre: 'Hystérésis : pas de sortie',
      condition: `sortie ${hysteresis.id} si ${sortie} pendant ${texteDuree(hysteresis.sortie.pendantS)} · ici ${texteDuree(m.dureeSortieS ?? 0)}`,
      initiative: '—',
      type: '—',
      action: "Aucun changement : pas d'oscillation de l'écran",
      autres: terminees.map((x) => `${x.id}↓`),
    };
  }

  // Une anomalie réglée par la réponse de l'étudiant (micro refusé, puis « Calme ») ne compte plus.
  const anomalies = ctx.anomalies.filter((x) => ctx.details[x.variable].statut !== 'corrigee');
  const anomalie = anomalies[0];
  const finParAnomalie =
    anomalie && terminees.length > 0 && terminees.every((r) => r.conditions.some((c) => anomalies.some((a) => a.variable === c.variable)));
  if (anomalie && finParAnomalie) return resumeAnomalie(anomalies, etape, terminees.map((x) => `${x.id}↓`));

  if (terminees.length) {
    const [r, ...autres] = terminees;
    const trace = d.traces.find((t) => t.regle === r.id);
    return {
      code: `${r.id}↓`,
      nature: 'sortie',
      titre: titreSortie(r),
      condition: r.sortie ? (trace?.motif ?? '') : conditionsFausses(r, ctx).join(' · ') || 'conditions devenues fausses',
      initiative: INITIATIVES_COURTES[r.initiative],
      type: texteTypes(r.typesAdaptation),
      action: "Retour à l'écran sans cette adaptation",
      autres: autres.map((x) => `${x.id}↓`),
    };
  }

  const enCours = regleEnAttenteDeDuree(etape, regles);
  if (enCours?.pendantS) {
    const duree = ctx.maintenus[enCours.id].dureeEntreeS ?? 0;
    return {
      code: 'DUR',
      nature: 'aucune',
      titre: `${enCours.nom} : durée en cours`,
      condition: `${conjonction(enCours.conditions.map((x) => conditionChiffree(x, ctx.valeurs[x.variable])))} · depuis ${texteDuree(duree)} sur ${texteDuree(enCours.pendantS)}`,
      initiative: '—',
      type: '—',
      action: `Pas encore : il faut ${texteDuree(enCours.pendantS)} de suite pour ne pas basculer sur un pic`,
      autres: [],
    };
  }

  if (anomalie) return resumeAnomalie(anomalies, etape, []);

  const corrigees = VARIABLES_BRUTES.filter((v) => ctx.details[v].statut === 'corrigee');
  if (corrigees.length) {
    return {
      code: 'ETU',
      nature: 'etudiant',
      titre: "Contexte confirmé par l'étudiant",
      condition: corrigees.map((v) => `${LIBELLES_VARIABLES[v].nom} = ${texteValeur(v, ctx.valeurs[v])}`).join(' · '),
      initiative: INITIATIVES_COURTES.utilisateur,
      type: '—',
      action: ctx.verrou
        ? `Confiance 1, fixé ${ctx.verrou.jusqua ? `jusqu'à ${ctx.verrou.jusqua}` : "jusqu'à « Déverrouiller »"} : appliqué tout de suite`
        : 'Confiance 1 : adaptation normale',
      autres: [],
    };
  }

  return {
    code: '—',
    nature: 'aucune',
    titre: 'Aucune règle déclenchée',
    condition: pourquoiRien(etape, regles),
    initiative: '—',
    type: '—',
    action: "Variation non significative : l'écran reste stable",
    autres: [],
  };
}

function resumeAnomalie(anomalies: readonly Anomalie[], etape: EtapeAssistant, fins: string[]): DecisionResumee {
  const [a, ...suite] = anomalies;
  return {
    code: 'ACQ',
    nature: 'alerte',
    titre: TITRES_ANOMALIE[a.code],
    condition: a.detail,
    initiative: '—',
    type: '—',
    action: consequence(a, etape),
    autres: [...fins, ...suite.map((x) => TITRES_ANOMALIE[x.code])],
  };
}

function consequence(a: Anomalie, etape: EtapeAssistant): string {
  const d = etape.contexte.details[a.variable];
  switch (a.code) {
    case 'hors-plage':
      return `${texteValeur(a.variable, d.valeur)} repris (dernier état fiable, confiance ${deuxDecimales(d.confiance)}) : l'écran ne bouge pas`;
    case 'capteur-muet':
      return d.statut === 'estimee' ? 'Dernier état fiable conservé, confiance en baisse' : 'Valeur abandonnée : confiance tombée à 0';
    case 'refus': {
      const question = etape.configuration.proposition?.titre;
      return `Valeur jamais estimée : pas d'audio par sécurité${question ? `, question « ${question} »` : ''}`;
    }
    case 'contradiction':
      return `Confiance du ${LIBELLES_VARIABLES[a.variable].nom} baissée à ${deuxDecimales(d.confiance)}`;
  }
}

/** Règle maintenue (R1) dont les conditions de sortie sont vraies mais pas encore assez longtemps. */
export function regleMaintenueEnSortie(etape: EtapeAssistant, regles: FichierRegles): RegleEca | null {
  const { contexte: ctx, decision: d } = etape;
  if (!ctx.fiable) return null;
  for (const m of Object.values(ctx.maintenus)) {
    if (m.actif && m.dureeSortieS !== null && !d.terminees.includes(m.regle)) {
      const r = regles.regles.find((x) => x.id === m.regle);
      if (r?.sortie) return r;
    }
  }
  return null;
}

/** Règle à durée (R1) dont les conditions d'entrée sont vraies, mais pas encore assez longtemps. */
export function regleEnAttenteDeDuree(etape: EtapeAssistant, regles: FichierRegles): RegleEca | null {
  const { contexte: ctx } = etape;
  if (!ctx.fiable) return null;
  for (const m of Object.values(ctx.maintenus)) {
    const r = regles.regles.find((x) => x.id === m.regle);
    if (r?.active && r.pendantS && !m.actif && !m.parEtudiant && m.dureeEntreeS !== null) return r;
  }
  return null;
}

/** Conditions fausses de la première règle dont l'événement est survenu : « vitesse 5 ≤ 15 km/h · bruit 65 < 70 dB ». */
export function pourquoiRien(etape: EtapeAssistant, regles: FichierRegles): string {
  const { contexte: ctx, decision: d } = etape;
  // Les deux premières règles concernées (R1 et R1b à 08:38 : « vitesse 5 ≤ 15 km/h · bruit 65 < 70 dB »).
  const textes: string[] = [];
  for (const t of d.traces) {
    if (t.verdict !== 'inactive' || !t.evenementSurvenu) continue;
    const fausses = conditionsFausses(regleParId(regles, t.regle), ctx);
    if (fausses.length) textes.push(fausses.join(' · '));
    if (textes.length === 2) break;
  }
  return textes.length ? textes.join(' · ') : 'aucune règle concernée par les événements de cet instant';
}

function trier(regles: RegleEca[]): RegleEca[] {
  return [...regles].sort((a, b) => PRIORITE.indexOf(a.action) - PRIORITE.indexOf(b.action));
}
