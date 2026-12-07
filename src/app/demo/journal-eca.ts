/**
 * Journal des règles ECA de la console : ce qui s'est passé à chaque relevé (mesures cachées comprises)
 * et après chaque geste de l'étudiant. Le plus récent en premier.
 */

import {
  Anomalie,
  ContexteInterprete,
  EntreeJournal,
  EtapeAssistant,
  FichierRegles,
  GesteEtudiant,
  LIBELLES_ACTIONS,
  LIBELLES_EVENEMENTS,
  LIBELLES_SOURCES,
  LIBELLES_VARIABLES,
  MesureIgnoree,
  PARAMETRES_CONTEXTE,
  VARIABLES_BRUTES,
  texteCondition,
  texteDuree,
  texteValeur,
} from '../modele';
import { Publication } from '../engine/adaptation/adaptation.service';
import { regleParId } from '../engine/adaptation/configuration';
import { pourquoiRien } from './decision-resumee';
import {
  conditionChiffree,
  conditionsFausses,
  conjonction,
  deuxDecimales,
  heureCourte,
  texteConfiance,
  texteConflits,
  texteTypes,
  TITRES_ANOMALIE,
  titreSortie,
} from './textes-console';

export function construireJournal(deroulement: readonly Publication[], regles: FichierRegles): EntreeJournal[] {
  const entrees: EntreeJournal[] = [];
  let precedente: EtapeAssistant | null = null;

  for (const p of deroulement) {
    const heure = heureCourte(p.echantillon.heure);
    const ajouter = (e: Omit<EntreeJournal, 'heure'>) => entrees.push({ heure, ...e });
    const avant = entrees.length;
    const { contexte: ctx, decision: d } = p.etape;

    // Mesures écartées parce que l'étudiant a fixé la variable : notées une fois, quand elles changent.
    const ignorer = () => {
      const ignorees = ignoreesNouvelles(ctx, precedente?.contexte ?? null);
      if (ignorees) ajouter({ code: 'ETU', nature: 'etudiant', titre: 'Capteur ignoré', detail: ignorees });
    };
    if (p.geste) {
      ajouter(entreeGeste(p.geste, regles, ctx));
      ignorer();
    } else {
      for (const e of anomaliesNouvelles(ctx, precedente?.contexte ?? null)) ajouter(e);
      const liberees = (p.echantillon.deverrouiller ?? []).filter((v) => precedente?.contexte.verrou?.variables.includes(v));
      if (liberees.length) {
        ajouter({
          code: 'ETU',
          nature: 'etudiant',
          titre: 'Contexte déverrouillé',
          detail: `${liberees.map((v) => LIBELLES_VARIABLES[v].nom).join(' et ')} changé à la main → suit de nouveau le capteur`,
        });
      }
      ignorer();
      const corrigees = correctionsNouvelles(ctx, precedente?.contexte ?? null);
      if (corrigees) ajouter({ code: 'ETU', nature: 'etudiant', titre: "Réponse de l'étudiant", detail: corrigees });
    }

    const fiableAvant = precedente?.contexte.fiable ?? true;
    if (!ctx.fiable && fiableAvant) {
      ajouter({
        code: 'CONF',
        nature: 'alerte',
        titre: 'Contexte incertain',
        detail: [...texteConflits(ctx), `${texteConfiance(ctx, regles.seuilConfiance)} → confirmation`].join(' · '),
      });
    }
    if (ctx.fiable && !fiableAvant) {
      ajouter({
        code: 'CONF',
        nature: 'aucune',
        titre: 'Contexte fiable',
        detail: `${texteConfiance(ctx, regles.seuilConfiance)} → adaptations reprises`,
      });
    }

    // Après un geste, seules les règles qui changent à cause de lui (ex. R4 après l'appui, R1↓ après la correction).
    const dejaDeclenchees = p.geste ? (precedente?.decision.declenchees ?? []) : [];
    const dejaTerminees = p.geste ? (precedente?.decision.terminees ?? []) : [];

    for (const id of d.declenchees.filter((x) => !dejaDeclenchees.includes(x))) {
      const r = regleParId(regles, id);
      const pendant = r.pendantS ? ` pendant ${texteDuree(r.pendantS)}` : '';
      ajouter({
        code: r.id,
        nature: 'regle',
        titre: r.initiative === 'mixte' ? `${r.nom} proposé` : r.nom,
        detail: `${LIBELLES_EVENEMENTS[r.evenement]} : ${conjonction(r.conditions.map((c) => conditionChiffree(c, ctx.valeurs[c.variable])))}${pendant} → ${LIBELLES_ACTIONS[r.action].replace('J-n', p.etape.configuration.badgeExamen ?? 'J-n')}`,
      });
    }

    // Geste au même instant que l'entrée d'une règle (ex. « Campus » à 08:42, quand R1 vient d'entrer) : le relevé est
    // retraité et la règle n'entre plus. Pour le lecteur du journal, c'est une sortie due à la réponse de l'étudiant.
    const retirees = p.geste
      ? dejaDeclenchees.filter(
          (id) => !d.terminees.includes(id) && !ACTIVES.includes(d.traces.find((t) => t.regle === id)?.verdict ?? 'active'),
        )
      : [];
    for (const id of [...d.terminees.filter((x) => !dejaTerminees.includes(x)), ...retirees]) {
      const r = regleParId(regles, id);
      const trace = d.traces.find((t) => t.regle === id);
      const parReponse = retirees.includes(id) && r.confirmation;
      ajouter({
        code: `${id}↓`,
        nature: 'sortie',
        titre: titreSortie(r),
        detail: parReponse
          ? `contexte corrigé par l'étudiant (${r.confirmation!.map(texteCondition).join(' et ')} : non) : sortie immédiate, sans hystérésis`
          : r.sortie
            ? (trace?.motif ?? '')
            : conditionsFausses(r, ctx).join(' · ') || 'conditions devenues fausses',
      });
    }

    if (!p.geste && ctx.fiable) {
      for (const m of Object.values(ctx.maintenus)) {
        const r = regles.regles.find((x) => x.id === m.regle);
        if (!r) continue;
        if (r.sortie && m.actif && m.dureeSortieS !== null && !d.terminees.includes(r.id)) {
          const sortie = conjonction(r.sortie.conditions.map((c) => conditionChiffree(c, ctx.valeurs[c.variable])));
          ajouter({
            code: 'HYS',
            nature: 'sortie',
            titre: 'Mode maintenu',
            detail: `${sortie} depuis ${texteDuree(m.dureeSortieS)} < ${texteDuree(r.sortie.pendantS)} requises`,
          });
        }
        if (r.pendantS && !m.actif && !m.parEtudiant && m.dureeEntreeS !== null && r.active) {
          ajouter({
            code: 'DUR',
            nature: 'aucune',
            titre: `${r.nom} : durée en cours`,
            detail: `${conjonction(r.conditions.map((c) => conditionChiffree(c, ctx.valeurs[c.variable])))} depuis ${texteDuree(m.dureeEntreeS)} sur ${texteDuree(r.pendantS)}`,
          });
        }
      }
      for (const action of p.echantillon.actions ?? []) ajouter(entreeGeste(action, regles));
    }

    if (!p.geste && !p.echantillon.cachee && entrees.length === avant) {
      ajouter({ code: '—', nature: 'aucune', titre: 'Aucune règle', detail: pourquoiRien(p.etape, regles) });
    }
    precedente = p.etape;
  }
  return entrees.reverse();
}

function entreeGeste(geste: GesteEtudiant, regles: FichierRegles, ctx?: ContexteInterprete): Omit<EntreeJournal, 'heure'> {
  const etudiant = (titre: string, detail: string) => ({ code: 'ETU', nature: 'etudiant' as const, titre, detail });
  switch (geste.type) {
    case 'corriger':
      if (geste.correction.tempsDisponibleMin !== undefined) {
        return etudiant(
          `Temps disponible : ${geste.correction.tempsDisponibleMin} min`,
          'réponse à « Combien de temps avez-vous ? » → décompté avec l’horloge, activités reclassées',
        );
      }
    {
      const { verrou, ...valeurs } = geste.correction;
      const jusqua = ctx?.verrou?.jusqua;
      const duree =
        verrou === 'jusqu-a-changement'
          ? 'fixé jusqu’à « Déverrouiller »'
          : `fixé ${PARAMETRES_CONTEXTE.dureeCorrectionMin} min${jusqua ? ` (jusqu’à ${jusqua})` : ''}`;
      return etudiant(
        "Réponse de l'étudiant",
        `${Object.entries(valeurs)
          .map(([k, v]) => `${k} = ${k === 'lieu' ? texteValeur('lieu', v) : v}`)
          .join(' · ')} → confiance 1, ${duree}, appliqué tout de suite`,
      );
    }
    case 'deverrouiller':
      return etudiant('Contexte déverrouillé', 'lieu et ambiance suivent de nouveau les capteurs');
    case 'signaler':
      return etudiant(LIBELLES_EVENEMENTS[geste.evenement].replace(/^./, (x) => x.toUpperCase()), 'événement envoyé au moteur');
    case 'annuler': {
      const r = regleParId(regles, geste.regle);
      return etudiant(`Annuler : ${r.nom}`, `${texteTypes(r.typesAdaptation)} retirée jusqu'à la fin de ${r.id}`);
    }
    case 'repondre':
      return etudiant(...REPONSES[geste.proposition][geste.accepte ? 0 : 1]);
  }
}

/** Verdicts d'une règle qui agit encore. */
const ACTIVES: readonly string[] = ['declenchee', 'active', 'annulee'];

const REPONSES: Record<string, [[string, string], [string, string]]> = {
  economie: [
    ['Mode économie activé', 'Activer → animations coupées, audio et vidéo masqués'],
    ['Mode économie refusé', 'Plus tard → pas de nouvelle question tant que R2 reste active'],
  ],
  reprise: [
    ['Rappel programmé', 'Me le rappeler plus tard → progression sauvegardée'],
    ['Session prolongée', 'Continuer encore 2 min'],
  ],
  'confirmation-lieu': [
    ['Lieu confirmé', 'correction envoyée au gestionnaire de contexte'],
    ['Question ignorée', "l'affichage sûr reste en place"],
  ],
  'confirmation-ambiance': [
    ['Ambiance confirmée', 'correction envoyée au gestionnaire de contexte'],
    ['Question ignorée', "pas d'audio tant que le bruit est inconnu"],
  ],
};

/** Anomalies apparues à cet instant ; les capteurs muets d'une même source sont regroupés (« GPS perdu »). */
function anomaliesNouvelles(ctx: ContexteInterprete, avant: ContexteInterprete | null): Omit<EntreeJournal, 'heure'>[] {
  const cle = (a: Anomalie) => `${a.variable}:${a.code}`;
  const connues = new Set((avant?.anomalies ?? []).map(cle));
  const nouvelles = ctx.anomalies.filter((a) => !connues.has(cle(a)));
  const entrees: Omit<EntreeJournal, 'heure'>[] = [];
  const muets = new Map<string, Anomalie[]>();

  for (const a of nouvelles) {
    const d = ctx.details[a.variable];
    if (a.code === 'capteur-muet') {
      const source = LIBELLES_SOURCES[d.source];
      muets.set(source, [...(muets.get(source) ?? []), a]);
      continue;
    }
    const nom = LIBELLES_VARIABLES[a.variable].nom;
    const suite: Record<Anomalie['code'], string> = {
      'hors-plage': `${texteValeur(a.variable, d.valeur)} repris, confiance ${deuxDecimales(d.confiance)}`,
      'capteur-muet': '',
      refus: `${nom} inconnu, jamais estimé : pas d'audio, question « Lieu bruyant ? »`,
      contradiction: `confiance du ${nom} ${deuxDecimales(d.confiance)}`,
    };
    entrees.push({ code: 'ACQ', nature: 'alerte', titre: TITRES_ANOMALIE[a.code], detail: `${a.detail} → ${suite[a.code]}` });
  }
  for (const [source, liste] of muets) {
    const estimees = liste.every((a) => ctx.details[a.variable].statut === 'estimee');
    const noms = liste.map((a) => LIBELLES_VARIABLES[a.variable].nom).join(', ');
    entrees.unshift({
      code: 'ACQ',
      nature: 'alerte',
      titre: `${source} perdu`,
      detail: `${noms} = null → ${estimees ? 'dernier état fiable conservé' : 'valeur abandonnée'}`,
    });
  }
  return entrees;
}

/**
 * Mesures valides écartées parce que l'étudiant a fixé la variable (nouvelles depuis le relevé précédent) :
 * « valeur capteur ignorée : contexte fixé par l'utilisateur (GPS : salle de cours ; lieu gardé : campus) ».
 */
function ignoreesNouvelles(ctx: ContexteInterprete, avant: ContexteInterprete | null): string | null {
  const cle = (m: MesureIgnoree) => `${m.variable}:${m.valeur}`;
  const connues = new Set((avant?.ignorees ?? []).map(cle));
  const nouvelles = (ctx.ignorees ?? []).filter((m) => !connues.has(cle(m)));
  if (!nouvelles.length) return null;
  const textes = nouvelles.map(
    (m) => `${LIBELLES_SOURCES[m.source]} : ${texteValeur(m.variable, m.valeur)} ; ${LIBELLES_VARIABLES[m.variable].nom} gardé : ${texteValeur(m.variable, m.gardee)}`,
  );
  return `valeur capteur ignorée : contexte fixé par l'utilisateur (${textes.join(' · ')})`;
}

/** Corrections de l'étudiant écrites dans le scénario (ex. S4 à 12:14) : « lieu = cafétéria · bruit = 45 dB ». */
function correctionsNouvelles(ctx: ContexteInterprete, avant: ContexteInterprete | null): string | null {
  const nouvelles = VARIABLES_BRUTES.filter(
    (v) => ctx.details[v].statut === 'corrigee' && avant?.details[v].statut !== 'corrigee',
  );
  if (!nouvelles.length) return null;
  return nouvelles.map((v) => `${LIBELLES_VARIABLES[v].nom} = ${texteValeur(v, ctx.valeurs[v])}`).join(' · ');
}
