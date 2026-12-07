/**
 * Moteur de règles ECA : lit rules.json, décide quelles règles s'appliquent, classe les activités.
 *
 * - Règle sans durée : se déclenche quand son événement survient et que ses conditions sont vraies ;
 *   reste active tant que ses conditions restent vraies.
 * - Règle à durée ou à hystérésis (R1) : son état vient du gestionnaire de contexte (durées sur l'horloge simulée).
 * - Contexte incertain (confiance < seuil) : rien ne se déclenche ni ne s'arrête (état gelé), aucune adaptation
 *   n'est appliquée ; seules les exclusions de sécurité restent (audio, hors ligne, durée).
 * - Ouverture de l'accueil : l'application s'ouvre en affichage sûr si le contexte est incertain ; l'accueil
 *   n'est adapté (événement « ouverture-accueil ») qu'au premier contexte fiable.
 * - Annuler : l'effet d'une règle est retiré jusqu'à ce qu'elle s'arrête d'elle-même. Pour une règle qui met des
 *   activités en tête (ACTIONS_EN_TETE, R5), ces activités passent en plus après les autres tant qu'aucune autre règle
 *   appliquée ne les soutient : sur ordinateur, le bonus de terminal (+20 annales) ne les ramène pas en tête.
 * - Score : poids des règles appliquées + bonus du terminal + bonus de la préférence du profil (/app) ; égalité : une activité soutenue par une règle
 *   passe devant un simple bonus de terminal, puis l'ordre de activites.json départage.
 */

import {
  ACTIONS_EN_TETE,
  Activite,
  CatalogueActivites,
  ConditionEvaluee,
  ContexteInterprete,
  Decision,
  DetailScore,
  Evenement,
  FichierRegles,
  LIBELLES_EVENEMENTS,
  Preferences,
  RegleEca,
  ScoreActivite,
  TraceRegle,
  Verdict,
  texteCondition,
  texteDuree,
  texteValeur,
} from '../../modele';
import { evaluerCondition, evaluerConditions } from '../../context/context-manager/conditions';
import { enSecondes } from '../../context/horloge';
import { deduireEvenements } from './evenements';

export interface OptionsEvaluation {
  /** Gestes de l'étudiant à cet instant (ex. « appui-peu-de-temps », « ouverture-accueil »). */
  evenements?: Evenement[];
  /** Mode économie accepté : l'audio est masqué. */
  economie?: boolean;
}

interface EtatMoteur {
  precedent: ContexteInterprete | null;
  /** Règle active → heure de son déclenchement. */
  actives: Map<string, string>;
  /** L'accueil a déjà été adapté depuis l'ouverture. */
  accueilAdapte: boolean;
}

const etatInitial = (): EtatMoteur => ({ precedent: null, actives: new Map(), accueilAdapte: false });
const copier = (e: EtatMoteur): EtatMoteur => ({ ...e, actives: new Map(e.actives) });

const PREFERENCES_PAR_DEFAUT: Preferences = { audio: true, animations: true };

/**
 * Début des raisons d'exclusion propres au son (bloc `if (a.audio)` de `exclusions`) : le lecteur audio
 * de l'étudiant s'arrête pour les mêmes raisons (bruit fort ou inconnu, contexte incertain, économie).
 */
export const RAISONS_AUDIO = ['bruit trop fort', 'bruit inconnu', 'contexte incertain', 'audio désactivé', 'mode économie'] as const;

export function estRaisonAudio(raison: string): boolean {
  return RAISONS_AUDIO.some((debut) => raison.startsWith(debut));
}

export class MoteurRegles {
  private etat: EtatMoteur = etatInitial();
  /** État avant l'instant en cours : réévaluer le même instant (correction, Annuler) repart de là. */
  private avant: EtatMoteur | null = null;
  private instant: number | null = null;
  private readonly evenementsInstant = new Set<Evenement>();
  private readonly _annulees = new Set<string>();

  constructor(
    private readonly regles: FichierRegles,
    private readonly catalogue: CatalogueActivites,
    private readonly preferences: Preferences = PREFERENCES_PAR_DEFAUT,
  ) {}

  reinitialiser(): void {
    this.etat = etatInitial();
    this.avant = null;
    this.instant = null;
    this.evenementsInstant.clear();
    this._annulees.clear();
  }

  /** Règle par identifiant (erreur si elle n'existe pas). */
  regle(id: string): RegleEca {
    const r = this.regles.regles.find((x) => x.id === id);
    if (!r) throw new Error(`Règle inconnue : « ${id} »`);
    return r;
  }

  /**
   * Retire l'effet d'une règle active jusqu'à ce qu'elle s'arrête d'elle-même (« Ne plus proposer pendant ce trajet »).
   * Renvoie false si la règle n'est pas active. Prend effet à la prochaine évaluation.
   */
  annuler(id: string): boolean {
    this.regle(id);
    if (!this.etat.actives.has(id)) return false;
    this._annulees.add(id);
    return true;
  }

  evaluer(contexte: ContexteInterprete, options: OptionsEvaluation = {}): Decision {
    this.commencerInstant(enSecondes(contexte.heure));
    for (const e of options.evenements ?? []) this.evenementsInstant.add(e);
    const bloquee = !contexte.fiable;
    const ouverture: Evenement[] = !this.etat.accueilAdapte && !bloquee ? ['ouverture-accueil'] : [];
    const evenements = [
      ...new Set([...deduireEvenements(this.etat.precedent, contexte), ...ouverture, ...this.evenementsInstant]),
    ];

    // 1. État de chaque règle à cet instant.
    const actives = new Map<string, string>();
    for (const r of this.regles.regles) {
      const etaitActive = this.etat.actives.has(r.id);
      if (this.estActive(r, contexte, evenements, etaitActive)) {
        actives.set(r.id, this.etat.actives.get(r.id) ?? contexte.heure);
      }
    }
    for (const id of this._annulees) if (!actives.has(id)) this._annulees.delete(id);

    // 2. Traces, fronts.
    const declenchees: string[] = [];
    const terminees: string[] = [];
    const traces = this.regles.regles.map((r) => {
      const etaitActive = this.etat.actives.has(r.id);
      const active = actives.has(r.id);
      if (active && !etaitActive) declenchees.push(r.id);
      if (!active && etaitActive) terminees.push(r.id);
      return this.tracer(r, contexte, evenements, etaitActive, actives.get(r.id) ?? null);
    });

    this.etat = { precedent: contexte, actives, accueilAdapte: this.etat.accueilAdapte || !bloquee };

    // 3. Effets appliqués et classement.
    const effectives = this.regles.regles.filter((r) => actives.has(r.id) && !this._annulees.has(r.id));
    const appliquees = bloquee ? [] : effectives;
    const annulees = this.regles.regles.filter((r) => actives.has(r.id) && this._annulees.has(r.id) && ACTIONS_EN_TETE.includes(r.action));
    const classement = this.classer(contexte, appliquees, annulees, options);
    const retenues = classement.filter((s) => !s.exclue);

    return {
      heure: contexte.heure,
      evenements,
      declenchees,
      terminees,
      actives: effectives.map((r) => r.id),
      annulees: this.regles.regles.filter((r) => this._annulees.has(r.id)).map((r) => r.id),
      traces,
      classement,
      recommandee: retenues[0]?.activiteId ?? null,
      alternative: retenues[1]?.activiteId ?? null,
      bloquee,
    };
  }

  private commencerInstant(secondes: number): void {
    if (this.instant !== null && secondes === this.instant && this.avant) {
      this.etat = copier(this.avant);
      return;
    }
    if (this.instant !== null && secondes < this.instant) this.reinitialiser();
    this.avant = copier(this.etat);
    this.evenementsInstant.clear();
    this.instant = secondes;
  }

  private estActive(r: RegleEca, ctx: ContexteInterprete, evenements: Evenement[], etaitActive: boolean): boolean {
    if (!r.active) return false;
    const maintenu = ctx.maintenus[r.id];
    if (maintenu) return maintenu.actif;
    if (!ctx.fiable) return etaitActive;
    const vraies = evaluerConditions(r.conditions, ctx.valeurs);
    return etaitActive ? vraies : vraies && evenements.includes(r.evenement);
  }

  private tracer(
    r: RegleEca,
    ctx: ContexteInterprete,
    evenements: Evenement[],
    etaitActive: boolean,
    depuis: string | null,
  ): TraceRegle {
    const conditions: ConditionEvaluee[] = r.conditions.map((c) => ({
      texte: texteCondition(c),
      variable: c.variable,
      valeur: ctx.valeurs[c.variable],
      vraie: evaluerCondition(c, ctx.valeurs),
    }));
    const evenementSurvenu = evenements.includes(r.evenement);
    const [verdict, motif] = this.verdict(r, ctx, conditions, evenementSurvenu, etaitActive, depuis !== null);
    return { regle: r.id, nom: r.nom, evenement: r.evenement, evenementSurvenu, conditions, verdict, motif, depuis };
  }

  private verdict(
    r: RegleEca,
    ctx: ContexteInterprete,
    conditions: ConditionEvaluee[],
    evenementSurvenu: boolean,
    etaitActive: boolean,
    active: boolean,
  ): [Verdict, string] {
    const maintenu = ctx.maintenus[r.id];
    const vraies = conditions.length > 0 && conditions.every((c) => c.vraie);
    const sortie = r.sortie ? r.sortie.conditions.map(texteCondition).join(' et ') : null;

    if (!r.active) return ['desactivee', 'désactivée dans rules.json'];
    if (active && this._annulees.has(r.id)) return ['annulee', "effet annulé par l'étudiant jusqu'à la fin de la règle"];
    if (active && !etaitActive) {
      if (maintenu?.parEtudiant && r.confirmation) {
        return ['declenchee', `confirmé par l'étudiant (${r.confirmation.map(texteCondition).join(' et ')}), sans attendre ${texteDuree(r.pendantS ?? 0)}`];
      }
      if (maintenu) return ['declenchee', `conditions vraies depuis ${texteDuree(maintenu.dureeEntreeS ?? 0)}`];
      return ['declenchee', `${LIBELLES_EVENEMENTS[r.evenement]} et conditions vraies`];
    }
    if (active) {
      if (!ctx.fiable) return ['active', 'contexte incertain : état gelé'];
      if (maintenu && r.sortie && sortie) {
        const ecoule = maintenu.dureeSortieS === null ? 'non' : `depuis ${texteDuree(maintenu.dureeSortieS)}`;
        return ['active', `maintenue : sortie si ${sortie} pendant ${texteDuree(r.sortie.pendantS)} (${ecoule})`];
      }
      return ['active', 'conditions toujours vraies'];
    }
    const fixe = r.confirmation ? r.confirmation.map(texteCondition).join(' et ') : null;
    if (etaitActive) {
      if (maintenu?.parEtudiant && fixe) return ['terminee', `contexte corrigé par l'étudiant (${fixe} : non) : sortie immédiate, sans hystérésis`];
      if (maintenu && r.sortie && sortie) {
        return ['terminee', `${sortie} depuis ${texteDuree(maintenu.dureeSortieS ?? 0)}`];
      }
      return ['terminee', 'conditions devenues fausses'];
    }
    if (!ctx.fiable && vraies) return ['gelee', 'contexte incertain : aucune nouvelle adaptation'];
    if (maintenu?.parEtudiant && fixe) return ['inactive', `tenue à l'écart : contexte fixé par l'étudiant (${fixe} : non)`];
    if (maintenu && vraies && r.pendantS) {
      return ['en-attente', `conditions vraies depuis ${texteDuree(maintenu.dureeEntreeS ?? 0)} sur ${texteDuree(r.pendantS)}`];
    }
    if (vraies && !evenementSurvenu) {
      return ['sans-evenement', `conditions vraies, en attente de l'événement : ${LIBELLES_EVENEMENTS[r.evenement]}`];
    }
    const fausse = conditions.find((c) => !c.vraie);
    return ['inactive', fausse ? `${fausse.texte} : non (${texteValeur(fausse.variable, fausse.valeur)})` : 'aucune condition'];
  }

  private classer(ctx: ContexteInterprete, appliquees: RegleEca[], annulees: RegleEca[], options: OptionsEvaluation): ScoreActivite[] {
    const transport = appliquees.some((r) => r.action === 'mode-transport');
    const scores = this.catalogue.activites.map((a) => {
      const score = this.noter(a, ctx, appliquees, transport, options);
      // L'étudiant a refusé que la règle mette cette activité en tête : seule une autre règle peut l'y ramener.
      const ecartee = score.soutenue ? undefined : annulees.find((r) => r.poids.some((p) => p.type === a.type));
      return ecartee ? { ...score, ecarteePar: ecartee.id } : score;
    });
    const ordre = new Map(this.catalogue.activites.map((a, i) => [a.id, i]));
    const rang = (s: ScoreActivite) => ordre.get(s.activiteId)!;
    return scores.sort((a, b) => {
      if (a.exclue !== b.exclue) return a.exclue ? 1 : -1;
      if (a.exclue) return rang(a) - rang(b);
      if (!!a.ecarteePar !== !!b.ecarteePar) return a.ecarteePar ? 1 : -1;
      return b.score - a.score || Number(b.soutenue) - Number(a.soutenue) || rang(a) - rang(b);
    });
  }

  private noter(
    a: Activite,
    ctx: ContexteInterprete,
    appliquees: RegleEca[],
    transport: boolean,
    options: OptionsEvaluation,
  ): ScoreActivite {
    const details: DetailScore[] = [];
    for (const r of appliquees) {
      for (const p of r.poids) {
        if (p.type === a.type) details.push({ origine: r.id, libelle: r.nom, nature: 'regle', points: p.points });
      }
    }
    for (const b of this.regles.bonusTerminal) {
      if (b.terminal === ctx.terminal && b.type === a.type) {
        details.push({ origine: b.terminal, libelle: b.terminal, nature: 'terminal', points: b.points });
      }
    }
    const style = this.preferences.style;
    for (const b of this.regles.bonusPreference ?? []) {
      if (style && b.style === style && b.type === a.type) {
        details.push({ origine: b.style, libelle: `préférence ${b.style}`, nature: 'preference', points: b.points });
      }
    }

    const temps = typeof ctx.valeurs.tempsDisponibleMin === 'number' ? ctx.valeurs.tempsDisponibleMin : null;
    const courte = a.versionCourte !== undefined && (transport || (temps !== null && a.dureeMin > temps));
    const dureeMin = courte && a.versionCourte ? a.versionCourte.dureeMin : a.dureeMin;
    const raisons = this.exclusions(a, ctx, appliquees, temps, options);

    return {
      activiteId: a.id,
      titre: courte && a.versionCourte ? a.versionCourte.titre : a.titre,
      type: a.type,
      version: courte ? 'courte' : 'complete',
      dureeMin,
      score: details.reduce((total, d) => total + d.points, 0),
      details,
      soutenue: details.some((d) => d.nature === 'regle'),
      exclue: raisons.length > 0,
      raisonsExclusion: raisons,
    };
  }

  private exclusions(
    a: Activite,
    ctx: ContexteInterprete,
    appliquees: RegleEca[],
    temps: number | null,
    options: OptionsEvaluation,
  ): string[] {
    const ex = this.regles.exclusions;
    const raisons: string[] = [];
    if (ex.enLigneSiHorsLigne && a.enLigne && ctx.valeurs.reseau === 'aucun') raisons.push('hors ligne');
    if (a.audio) {
      const bruit = typeof ctx.valeurs.bruitDb === 'number' ? ctx.valeurs.bruitDb : null;
      if (bruit !== null && bruit >= ex.audioSiBruitDbAuMoins) raisons.push(`bruit trop fort (${bruit} dB)`);
      else if (ctx.details.bruitDb.statut === 'inconnue') raisons.push("bruit inconnu : pas d'audio par sécurité");
      else if (ctx.securite.audioInterdit) raisons.push("contexte incertain : pas d'audio");
      if (!this.preferences.audio) raisons.push('audio désactivé dans les préférences');
      if (options.economie) raisons.push('mode économie : audio masqué');
    }
    const plusCourte = Math.min(a.dureeMin, a.versionCourte?.dureeMin ?? a.dureeMin);
    if (ex.dureeSuperieureAuTemps && temps !== null && plusCourte > temps) {
      raisons.push(`${plusCourte} min > ${temps} min`);
    }
    for (const r of appliquees) {
      if (r.exclut?.includes(a.type)) raisons.push(`${r.id} : ${r.nom.toLowerCase()}`);
    }
    return raisons;
  }
}
