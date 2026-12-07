/**
 * Gestionnaire de contexte : transforme les mesures acquises en contexte interprété.
 *
 * - Dernier état fiable : une valeur rejetée ou un capteur muet est remplacé par la dernière valeur fiable,
 *   dont la confiance baisse de 10 % par minute. Un capteur refusé n'est jamais remplacé.
 * - Corrections de l'étudiant (lieu, ambiance) : confiance 1, et la variable est fixée (verrouillée) 10 minutes
 *   d'horloge simulée, ou jusqu'à « Déverrouiller » ; pendant ce temps, les mesures de ce capteur sont ignorées
 *   (`ignorees`, journal « valeur capteur ignorée »). Les autres variables (batterie, réseau, heure…) suivent leurs capteurs.
 *   Une correction qui contredit une règle maintenue (« Campus » en transport) la fait sortir tout de suite :
 *   l'hystérésis ne concerne que les capteurs.
 * - Durées : mesurées sur l'historique de l'horloge simulée (« pendant 30 s », « pendant 2 min »).
 * - États maintenus : les règles à durée ou à hystérésis (R1) n'entrent et ne sortent que si le contexte est fiable.
 *   Une confirmation de l'étudiant (« Bus ») les fait entrer tout de suite (champ `confirmation` de la règle) ;
 *   la durée de sortie (hystérésis) se compte au plus depuis l'entrée.
 * - Cohérence : GPS « bus » à vitesse nulle, ou lieu fixe (maison, salle…) à plus de 15 km/h : le lieu devient incertain.
 * - Sécurité : sous le seuil de confiance, affichage sûr ; bruit inconnu, pas d'audio ; questions à l'étudiant.
 */

import {
  Appareil,
  Conflit,
  ContexteInterprete,
  Correction,
  EtatMaintenu,
  FichierRegles,
  PARAMETRES_CONTEXTE,
  Question,
  RegleEca,
  Securite,
  Source,
  Transition,
  ValeurInterpretee,
  ValeurVariable,
  Variable,
  VARIABLES_BRUTES,
  VariableBrute,
  Anomalie,
  Condition,
  LIBELLES_LIEUX,
  LIEUX_FIXES,
  Lieu,
  MesureIgnoree,
  VerrouContexte,
} from '../../modele';
import { ContexteAcquis, MesureAcquise, nomSource } from '../acquisition/acquisition';
import { arrondir, enSecondes, versHeure } from '../horloge';
import { evaluerConditions } from './conditions';
import { etiqueter } from './interpretation';

interface Retenue {
  valeur: ValeurVariable;
  source: Source;
  confiance: number;
  secondes: number;
  heure: string;
}

/** Correction de l'étudiant : la variable est fixée (verrouillée) jusqu'à son terme. */
interface CorrectionRetenue extends Retenue {
  /** Temps déclaré : la valeur baisse d'une minute par minute simulée et tient jusqu'à zéro. */
  decompte?: boolean;
  /** « Jusqu'à ce que je change » : pas de limite de temps, jusqu'à « Déverrouiller » ou une nouvelle réponse. */
  manuel?: boolean;
}

/** Variables que l'étudiant peut fixer dans « Où êtes-vous ? ». */
const VARIABLES_VERROU: readonly VariableBrute[] = ['lieu', 'bruitDb'];

interface PointHistorique {
  secondes: number;
  valeurs: Record<Variable, ValeurVariable>;
}

const fr = (x: number) => x.toFixed(2).replace('.', ',');

export class GestionnaireContexte {
  private historique: PointHistorique[] = [];
  private readonly fiables = new Map<VariableBrute, Retenue>();
  private readonly corrections = new Map<VariableBrute, CorrectionRetenue>();
  private readonly maintenus = new Map<string, EtatMaintenu>();
  private readonly reglesMaintenues: RegleEca[];
  private dernierFiable: string | null = null;
  /** Mesures ignorées pendant le traitement en cours (variable fixée par l'étudiant). */
  private ignorees: MesureIgnoree[] = [];
  /** Dernier contexte calculé sur un vrai relevé : base des relevés « heure seule ». */
  private dernier: ContexteInterprete | null = null;

  constructor(
    private readonly regles: FichierRegles,
    private readonly appareil: Appareil,
  ) {
    this.reglesMaintenues = regles.regles.filter(
      (r) => r.active && (r.pendantS !== undefined || r.sortie !== undefined),
    );
    this.reinitialiser();
  }

  /** Oublie tout : historique, derniers états fiables, corrections, états maintenus. */
  reinitialiser(): void {
    this.historique = [];
    this.fiables.clear();
    this.corrections.clear();
    this.dernierFiable = null;
    this.dernier = null;
    this.maintenus.clear();
    for (const r of this.reglesMaintenues) {
      this.maintenus.set(r.id, { regle: r.id, actif: false, depuis: null, dureeEntreeS: null, dureeSortieS: null });
    }
  }

  /** Enregistre la réponse de l'étudiant ; elle s'applique au prochain traitement. */
  corriger(correction: Correction, heure: string): void {
    const secondes = enSecondes(heure);
    if (Number.isNaN(secondes)) throw new Error(`Heure invalide : « ${heure} »`);
    const manuel = correction.verrou === 'jusqu-a-changement';
    if (correction.lieu) {
      this.corrections.set('lieu', { valeur: correction.lieu, source: 'etudiant', confiance: 1, secondes, heure, manuel });
    }
    if (correction.ambiance) {
      const s = this.regles.seuils;
      const bruit = correction.ambiance === 'calme' ? s.bruitCalmeDb : s.bruitBruyantDb;
      this.corrections.set('bruitDb', { valeur: bruit, source: 'etudiant', confiance: 1, secondes, heure, manuel });
    }
    if (correction.tempsDisponibleMin !== undefined) {
      this.corrections.set('tempsDisponibleMin', {
        valeur: correction.tempsDisponibleMin,
        source: 'etudiant',
        confiance: 1,
        secondes,
        heure,
        decompte: true,
      });
    }
  }

  /**
   * « Déverrouiller » : le lieu et l'ambiance suivent de nouveau leurs capteurs (au prochain traitement).
   * `variables` : seulement celles-là (l'étudiant a changé le lieu à la main dans le panneau de /app).
   */
  deverrouiller(variables: readonly VariableBrute[] = VARIABLES_VERROU): void {
    for (const v of variables) if (VARIABLES_VERROU.includes(v)) this.corrections.delete(v);
  }

  traiter(acquis: ContexteAcquis): ContexteInterprete {
    const s = acquis.secondes;
    this.ignorees = [];
    const precedent = this.historique.at(-1);
    if (precedent && s < precedent.secondes) this.reinitialiser();
    else if (precedent && s === precedent.secondes) this.historique.pop();
    this.expirerCorrections(s);

    const seuil = this.regles.seuilConfiance;
    const anomalies: Anomalie[] = [...acquis.anomalies];
    const conflits: Conflit[] = [];
    const details = {} as Record<Variable, ValeurInterpretee>;

    for (const v of VARIABLES_BRUTES) {
      details[v] = this.interpreter(v, acquis.mesures[v], acquis.heure, s);
      const m = acquis.mesures[v];
      if (m.conflit && details[v].statut === 'mesuree') {
        conflits.push({
          variable: v,
          motif: `${nomSource(m.source)} et ${nomSource(m.conflit.source)} ne sont pas d'accord`,
          lectures: [{ variable: v, source: m.source, valeur: m.valeur }, m.conflit],
        });
      }
    }
    this.verifierCoherence(details, conflits, anomalies);

    details.heure = { valeur: acquis.heure, source: 'systeme', confiance: 1, statut: 'mesuree', mesureeA: acquis.heure };
    details.minutesAvantCours = this.minutesAvantCours(details.prochainCours, s);

    const valeurs = Object.fromEntries(
      Object.entries(details).map(([v, d]) => [v, d.valeur]),
    ) as Record<Variable, ValeurVariable>;

    const connues = Object.values(details).filter((d) => d.statut !== 'inconnue');
    const confianceGlobale = connues.length ? arrondir(Math.min(...connues.map((d) => d.confiance))) : 0;
    const fiable = confianceGlobale >= seuil;

    for (const v of VARIABLES_BRUTES) {
      const d = details[v];
      if ((d.statut === 'mesuree' || d.statut === 'corrigee') && d.valeur !== null && d.confiance >= seuil) {
        this.fiables.set(v, { valeur: d.valeur, source: d.source, confiance: d.confiance, secondes: s, heure: acquis.heure });
      }
    }
    if (fiable) this.dernierFiable = acquis.heure;

    this.historique.push({ secondes: s, valeurs });
    this.historique = this.historique.filter((p) => s - p.secondes <= PARAMETRES_CONTEXTE.historiqueMaxS);
    const transitions = this.mettreAJourMaintenus(fiable, acquis.heure, details, s);

    const enTransport = this.reglesMaintenues.some(
      (r) => r.action === 'mode-transport' && this.maintenus.get(r.id)?.actif,
    );
    const verrou = this.verrou();

    return (this.dernier = {
      heure: acquis.heure,
      terminal: this.appareil.terminal,
      details,
      valeurs,
      confianceGlobale,
      fiable,
      dernierFiable: this.dernierFiable,
      etiquettes: etiqueter({ details, conflits, fiable, enTransport }, this.regles.seuils),
      anomalies,
      conflits,
      securite: this.securite(details, conflits, fiable, confianceGlobale),
      maintenus: Object.fromEntries([...this.maintenus].map(([id, e]) => [id, { ...e }])),
      transitions,
      ...(verrou ? { verrou } : {}),
      ...(this.ignorees.length ? { ignorees: this.ignorees } : {}),
    });
  }

  /** Lieu et ambiance fixés par l'étudiant : depuis quand, jusqu'à quand (null : jusqu'à « Déverrouiller »). */
  private verrou(): VerrouContexte | undefined {
    const fixees = VARIABLES_VERROU.filter((v) => this.corrections.has(v));
    if (!fixees.length) return undefined;
    const corrections = fixees.map((v) => this.corrections.get(v)!);
    const temporaires = corrections.filter((c) => !c.manuel);
    const fin = temporaires.length ? Math.max(...temporaires.map((c) => c.secondes)) + PARAMETRES_CONTEXTE.dureeCorrectionMin * 60 : null;
    return {
      variables: fixees,
      depuis: corrections.reduce((a, c) => (c.secondes > a.secondes ? c : a)).heure,
      jusqua: fin === null ? null : versHeure(fin).slice(0, 5),
    };
  }

  /**
   * Relevé « heure seule » (lecture de /demo, entre deux états) : le dernier contexte, à une heure plus tardive.
   * Seuls l'heure et les minutes avant le cours changent : rien dans l'historique, aucune durée ni décroissance,
   * puisqu'aucun capteur n'a répondu. Le moteur y voit seulement « heure mise à jour » (R7 à 22:00 pile).
   */
  avancerHeure(heure: string): ContexteInterprete {
    const d = this.dernier;
    const s = enSecondes(heure);
    if (!d) throw new Error('Aucun relevé avant ce relevé « heure seule ».');
    if (Number.isNaN(s)) throw new Error(`Heure invalide : « ${heure} »`);
    const details = {
      ...d.details,
      heure: { valeur: heure, source: 'systeme' as const, confiance: 1, statut: 'mesuree' as const, mesureeA: heure },
      minutesAvantCours: this.minutesAvantCours(d.details.prochainCours, s),
    };
    const valeurs = { ...d.valeurs, heure, minutesAvantCours: details.minutesAvantCours.valeur };
    return { ...d, heure, details, valeurs, transitions: [], horlogeSeule: true };
  }

  /** Depuis combien de secondes (horloge simulée) les conditions sont vraies sans interruption ; null si fausses. */
  dureeVraie(conditions: Condition[]): number | null {
    let debut: number | null = null;
    for (let i = this.historique.length - 1; i >= 0; i--) {
      if (!evaluerConditions(conditions, this.historique[i].valeurs)) break;
      debut = this.historique[i].secondes;
    }
    const dernier = this.historique.at(-1);
    return debut === null || !dernier ? null : dernier.secondes - debut;
  }

  private interpreter(v: VariableBrute, m: MesureAcquise, heure: string, s: number): ValeurInterpretee {
    const correction = this.corrections.get(v);
    if (correction) {
      // Variable fixée par l'étudiant : une mesure valide qui dit autre chose est ignorée (et notée pour le journal).
      if (!correction.decompte && m.statut === 'valide' && m.valeur !== correction.valeur) {
        this.ignorees.push({ variable: v, valeur: m.valeur, source: m.source, gardee: correction.valeur });
      }
      const valeur =
        correction.decompte && typeof correction.valeur === 'number'
          ? Math.max(0, correction.valeur - Math.floor((s - correction.secondes) / 60))
          : correction.valeur;
      return { valeur, source: 'etudiant', confiance: 1, statut: 'corrigee', mesureeA: correction.heure };
    }
    if (m.statut === 'valide') {
      return { valeur: m.valeur, source: m.source, confiance: m.confiance, statut: 'mesuree', mesureeA: heure };
    }
    if (m.statut !== 'refusee') {
      const retenue = this.fiables.get(v);
      if (retenue) {
        const ageMin = (s - retenue.secondes) / 60;
        const facteur = Math.max(0, 1 - PARAMETRES_CONTEXTE.decroissanceParMinute * ageMin);
        const confiance = arrondir(retenue.confiance * facteur);
        if (confiance > 0) {
          return { valeur: retenue.valeur, source: retenue.source, confiance, statut: 'estimee', mesureeA: retenue.heure };
        }
      }
    }
    return { valeur: null, source: m.source, confiance: 0, statut: 'inconnue', mesureeA: null };
  }

  /**
   * Lieu et vitesse doivent aller ensemble :
   * - le GPS déduit « bus » d'un déplacement : avec une vitesse nulle, sans être déjà dans le bus, ce n'est pas crédible ;
   * - à plus de 15 km/h, on n'est pas dans un lieu fixe (maison, salle de cours, bibliothèque, cafétéria).
   * Le lieu, seul à pouvoir se tromper ainsi, perd sa confiance (× 0,6, toujours sous le seuil) : « Où êtes-vous ? ».
   */
  private verifierCoherence(
    details: Record<Variable, ValeurInterpretee>,
    conflits: Conflit[],
    anomalies: Anomalie[],
  ): void {
    const lieu = details.lieu;
    const vitesse = details.vitesseKmh;
    const douteux = (confiance: number) =>
      Math.min(arrondir(confiance * PARAMETRES_CONTEXTE.penaliteConflit), arrondir(this.regles.seuilConfiance - 0.01));
    const enMouvement =
      typeof vitesse.valeur === 'number' &&
      vitesse.statut === 'mesuree' &&
      vitesse.valeur > this.regles.seuils.vitesseDeplacementKmh;
    if (lieu.statut === 'mesuree' && LIEUX_FIXES.includes(lieu.valeur as Lieu) && enMouvement) {
      const kmh = vitesse.valeur as number;
      details.lieu = { ...lieu, confiance: douteux(lieu.confiance) };
      const texte = `${nomSource(lieu.source)} indique « ${LIBELLES_LIEUX[lieu.valeur as Lieu]} » alors que la vitesse est de ${kmh} km/h`;
      conflits.push({
        variable: 'lieu',
        motif: texte,
        lectures: [
          { variable: 'lieu', source: lieu.source, valeur: lieu.valeur },
          { variable: 'vitesseKmh', source: vitesse.source, valeur: kmh },
        ],
      });
      anomalies.push({ variable: 'lieu', code: 'contradiction', detail: texte });
      return;
    }
    if (
      lieu.statut === 'mesuree' &&
      lieu.source === 'gps' &&
      lieu.valeur === 'bus' &&
      vitesse.valeur === 0 &&
      this.fiables.get('lieu')?.valeur !== 'bus'
    ) {
      details.lieu = { ...lieu, confiance: douteux(lieu.confiance) };
      conflits.push({
        variable: 'lieu',
        motif: `le GPS indique « ${LIBELLES_LIEUX.bus} » alors que la vitesse est nulle`,
        lectures: [
          { variable: 'lieu', source: lieu.source, valeur: 'bus' },
          { variable: 'vitesseKmh', source: vitesse.source, valeur: 0 },
        ],
      });
      anomalies.push({ variable: 'lieu', code: 'contradiction', detail: `le GPS indique « ${LIBELLES_LIEUX.bus} » mais la vitesse est nulle` });
    }
  }

  /**
   * Minutes entières avant le cours, arrondies au-dessus comme sur un téléphone (2 min 57 s → « dans 3 min ») :
   * avec l'heure réelle de /app, l'écart tombe rarement sur une minute ronde. « ≤ 3 » reste vrai au même instant.
   */
  private minutesAvantCours(cours: ValeurInterpretee, s: number): ValeurInterpretee {
    let valeur: number | null = null;
    if (typeof cours.valeur === 'string') {
      const ecart = (enSecondes(cours.valeur) - s) / 60;
      valeur = Number.isNaN(ecart) || ecart < 0 ? null : Math.ceil(ecart);
    }
    return { ...cours, valeur };
  }

  /** Fin des corrections : à leur terme (10 min, ou le temps déclaré écoulé) ; jamais pour « jusqu'à ce que je change ». */
  private expirerCorrections(s: number): void {
    for (const [v, c] of this.corrections) {
      const dureeS = c.decompte && typeof c.valeur === 'number' ? c.valeur * 60 : PARAMETRES_CONTEXTE.dureeCorrectionMin * 60;
      if (s < c.secondes || (!c.manuel && s - c.secondes > dureeS)) this.corrections.delete(v);
    }
  }

  /**
   * L'étudiant a fixé une valeur qui rend fausses les conditions de `confirmation` d'une règle maintenue (« Campus »
   * alors que R1 demande « Bus ») : la règle sort tout de suite et n'entre pas tant que la valeur reste fixée.
   */
  private contredite(r: RegleEca, details: Record<Variable, ValeurInterpretee>): boolean {
    if (!r.confirmation?.length) return false;
    if (!r.confirmation.some((c) => details[c.variable].statut === 'corrigee')) return false;
    const valeurs = Object.fromEntries(Object.entries(details).map(([v, d]) => [v, d.valeur])) as Record<Variable, ValeurVariable>;
    return !evaluerConditions(r.confirmation, valeurs);
  }

  /**
   * L'étudiant vient de confirmer (à cet instant) des valeurs qui rendent vraies les conditions de `confirmation`
   * d'une règle : elle entre sans attendre sa durée.
   */
  private confirmee(r: RegleEca, details: Record<Variable, ValeurInterpretee>, s: number): boolean {
    if (!r.confirmation?.length) return false;
    const valeurs = Object.fromEntries(Object.entries(details).map(([v, d]) => [v, d.valeur])) as Record<Variable, ValeurVariable>;
    const fraiches = r.confirmation.every((c) => {
      const correction = this.corrections.get(c.variable as VariableBrute);
      return details[c.variable].statut === 'corrigee' && correction?.secondes === s;
    });
    return fraiches && evaluerConditions(r.confirmation, valeurs);
  }

  private mettreAJourMaintenus(
    fiable: boolean,
    heure: string,
    details: Record<Variable, ValeurInterpretee>,
    s: number,
  ): Transition[] {
    const transitions: Transition[] = [];
    for (const r of this.reglesMaintenues) {
      const etat = this.maintenus.get(r.id)!;
      const dureeEntreeS = this.dureeVraie(r.conditions);
      const brute = r.sortie ? this.dureeVraie(r.sortie.conditions) : null;
      // L'hystérésis se compte depuis l'entrée : une règle confirmée à l'arrêt du bus ne ressort pas aussitôt.
      const depuisEntreeS = etat.actif && etat.depuis ? s - enSecondes(etat.depuis) : null;
      const dureeSortieS = brute !== null && depuisEntreeS !== null ? Math.min(brute, depuisEntreeS) : brute;
      let { actif, depuis } = etat;
      let parEtudiant = etat.parEtudiant ?? false;
      let sortieNormale = false;

      const contredite = this.contredite(r, details);
      const sortieCapteurs = r.sortie ? dureeSortieS !== null && dureeSortieS >= r.sortie.pendantS : dureeEntreeS === null;
      if (fiable && actif && contredite && !sortieCapteurs) {
        // Réponse de l'étudiant : sortie immédiate, sans hystérésis (sauf si les capteurs la permettaient déjà).
        actif = false;
        depuis = heure;
        parEtudiant = true;
        transitions.push({ regle: r.id, sens: 'sortie', heure, parEtudiant: true });
      } else if (fiable) {
        if (!actif && !contredite && ((dureeEntreeS !== null && dureeEntreeS >= (r.pendantS ?? 0)) || this.confirmee(r, details, s))) {
          parEtudiant = !(dureeEntreeS !== null && dureeEntreeS >= (r.pendantS ?? 0));
          actif = true;
          depuis = heure;
          transitions.push({ regle: r.id, sens: 'entree', heure });
        } else if (actif) {
          if (sortieCapteurs) {
            actif = false;
            depuis = heure;
            sortieNormale = true;
            transitions.push({ regle: r.id, sens: 'sortie', heure });
          }
        }
      }
      // Règle arrêtée : `parEtudiant` dit qu'elle est tenue à l'écart par la réponse de l'étudiant.
      if (!actif) parEtudiant = contredite && !sortieNormale;
      this.maintenus.set(r.id, { regle: r.id, actif, depuis, dureeEntreeS, dureeSortieS, ...(parEtudiant ? { parEtudiant } : {}) });
    }
    return transitions;
  }

  private securite(
    details: Record<Variable, ValeurInterpretee>,
    conflits: Conflit[],
    fiable: boolean,
    confianceGlobale: number,
  ): Securite {
    const seuil = this.regles.seuilConfiance;
    const questions: Question[] = [];
    const raisons: string[] = [];
    const lieu = details.lieu;
    const bruitInconnu = details.bruitDb.statut === 'inconnue';

    if (!fiable) raisons.push(`confiance ${fr(confianceGlobale)} sous le seuil ${fr(seuil)} : pas d'adaptation`);
    if (lieu.statut === 'inconnue' || lieu.confiance < seuil || conflits.some((c) => c.variable === 'lieu')) {
      questions.push('lieu');
    }
    if (bruitInconnu) {
      questions.push('ambiance');
      raisons.push("bruit inconnu : pas d'audio par sécurité");
    }
    return { affichageSur: !fiable, audioInterdit: !fiable || bruitInconnu, questions, raisons };
  }
}
