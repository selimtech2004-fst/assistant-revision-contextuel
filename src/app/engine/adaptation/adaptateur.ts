/**
 * Couche d'adaptation : relie le moteur de règles à l'écran et garde les réponses de l'étudiant.
 *
 * - Propositions : R2 (économie, initiative mixte) et R6 (reprise) attendent une réponse ; « Où êtes-vous ? »
 *   et « Lieu bruyant ? » viennent du contexte. Une seule proposition à la fois.
 * - R2 met la lecture de la frise en pause (`pause`) ; la réponse la relance (`reprendre`).
 * - Une proposition restée sans réponse quand la frise passe à l'état suivant vaut « Plus tard »
 *   (cas d'un saut dans la frise ; en lecture automatique, la frise attend la réponse).
 * - Annuler : retire l'effet d'une adaptation forte jusqu'à la fin de sa règle.
 * - Le mode économie accepté dure tant que R2 reste active.
 */

import {
  ActionEtudiant,
  CatalogueActivites,
  ContexteInterprete,
  Decision,
  Echantillon,
  EtapeAssistant,
  Evenement,
  FichierRegles,
  LIBELLES_SOURCES,
  LIEUX_ARTICLE,
  Lieu,
  Preferences,
  Proposition,
  TypeProposition,
} from '../../modele';
import { enSecondes } from '../../context/horloge';
import { MoteurRegles } from '../rules-engine/moteur-regles';
import { ACTIONS_ANNULABLES, configurer, regleParId } from './configuration';

type TypeAttente = 'economie' | 'reprise';

interface Attente {
  type: TypeAttente;
  regle: string;
  /** Heure simulée (s) où la proposition est apparue. */
  secondes: number;
}

const ATTENTE_PAR_ACTION: Partial<Record<string, TypeAttente>> = {
  'proposer-economie': 'economie',
  'sauvegarder-proposer-reprise': 'reprise',
};

export class Adaptateur {
  private readonly moteur: MoteurRegles;
  private contexte: ContexteInterprete | null = null;
  private decision: Decision | null = null;
  private derniere: EtapeAssistant | null = null;
  private readonly attentes = new Map<TypeAttente, Attente>();
  /** Règles dont la proposition a reçu une réponse (ou a expiré) : pas de nouvelle question avant leur fin. */
  private readonly repondues = new Set<string>();
  private economie = false;
  /** Clé de la confirmation que l'étudiant a choisi d'ignorer. */
  private ignoree: string | null = null;
  /** Heure (secondes) du dernier état visible de la frise traité. */
  private etatPrecedentS: number | null = null;

  constructor(
    private readonly regles: FichierRegles,
    catalogue: CatalogueActivites,
    private readonly preferences: Preferences,
  ) {
    this.moteur = new MoteurRegles(regles, catalogue, preferences);
  }

  get etape(): EtapeAssistant | null {
    return this.derniere;
  }

  /** Nouveau relevé interprété : décision, configuration, puis gestes de l'étudiant prévus par le scénario. */
  traiter(contexte: ContexteInterprete, echantillon: Echantillon | null = null): EtapeAssistant {
    return this.operer(() => {
      if (echantillon?.t !== undefined) {
        // Nouvel état de la frise : une proposition déjà là à l'état précédent est passée sans réponse (« Plus tard »).
        // Celle qui est apparue depuis (mesure cachée, heure qui avance pendant la lecture) reste affichée.
        if (this.etatPrecedentS !== null) this.expirer(this.etatPrecedentS);
        this.etatPrecedentS = enSecondes(contexte.heure);
      }
      this.contexte = contexte;
      this.evaluer();
      for (const action of echantillon?.actions ?? []) this.appliquer(action);
    });
  }

  /** Même instant, contexte mis à jour (correction de l'étudiant) : on réévalue sans rejouer les gestes. */
  retraiter(contexte: ContexteInterprete): EtapeAssistant {
    return this.operer(() => {
      this.contexte = contexte;
      this.evaluer();
    });
  }

  signaler(evenement: Evenement): EtapeAssistant {
    return this.operer(() => this.appliquer({ type: 'signaler', evenement }));
  }

  annuler(regle: string): EtapeAssistant {
    return this.operer(() => this.appliquer({ type: 'annuler', regle }));
  }

  /**
   * Réponse à une proposition. Économie : Activer (true) / Plus tard (false). Reprise : rappel (true) /
   * continuer (false). Confirmation : seulement Ignorer (false) ; pour confirmer, corriger le contexte.
   */
  repondre(proposition: TypeProposition, accepte: boolean): EtapeAssistant {
    return this.operer(() => this.appliquer({ type: 'repondre', proposition, accepte }));
  }

  private appliquer(action: ActionEtudiant): void {
    switch (action.type) {
      case 'signaler':
        this.evaluer([action.evenement]);
        return;
      case 'annuler':
        if (!this.estAnnulable(action.regle)) {
          throw new Error(`Rien à annuler : la règle ${action.regle} n'a pas d'effet annulable en cours.`);
        }
        this.moteur.annuler(action.regle);
        this.evaluer();
        return;
      case 'repondre':
        this.enregistrerReponse(action.proposition, action.accepte);
        this.evaluer();
        return;
    }
  }

  /** Enveloppe chaque opération : compose l'étape et dit si la frise doit s'arrêter ou reprendre. */
  private operer(operation: () => void): EtapeAssistant {
    const avant = this.attenteBloquante();
    operation();
    const apres = this.attenteBloquante();
    const proposition = this.choisirProposition();
    const etape: EtapeAssistant = {
      contexte: this.contexte!,
      decision: this.decision!,
      configuration: configurer({
        regles: this.regles,
        contexte: this.contexte!,
        decision: this.decision!,
        preferences: this.preferences,
        economie: this.economie,
        proposition,
      }),
      pause: apres && apres !== avant ? this.messagePause(apres) : null,
      reprendre: avant !== null && apres === null,
    };
    this.derniere = etape;
    return etape;
  }

  private evaluer(evenements: Evenement[] = []): void {
    if (!this.contexte) throw new Error('Aucun contexte à évaluer.');
    const economieAvant = this.economie;
    let decision = this.moteur.evaluer(this.contexte, { evenements, economie: this.economie });
    this.suivre(decision);
    // R2 vient de s'arrêter : l'audio n'est plus masqué par l'économie, on réévalue le même instant.
    if (this.economie !== economieAvant) decision = this.moteur.evaluer(this.contexte, { economie: this.economie });
    this.decision = decision;
  }

  /** Ouvre ou ferme les propositions selon les règles qui démarrent ou s'arrêtent. */
  private suivre(d: Decision): void {
    for (const id of d.terminees) {
      this.repondues.delete(id);
      const type = ATTENTE_PAR_ACTION[regleParId(this.regles, id).action];
      if (type) this.attentes.delete(type);
      if (type === 'economie') this.economie = false;
    }
    for (const id of d.declenchees) {
      const type = ATTENTE_PAR_ACTION[regleParId(this.regles, id).action];
      if (type && !this.repondues.has(id) && !this.attentes.has(type)) {
        this.attentes.set(type, { type, regle: id, secondes: enSecondes(d.heure) });
      }
    }
  }

  /** La frise est passée à un état suivant sans réponse : « Plus tard ». */
  /** Propositions ouvertes à l'état `etatS` ou avant : sans réponse, elles valent « Plus tard ». */
  private expirer(etatS: number): void {
    for (const [type, a] of this.attentes) {
      if (a.secondes <= etatS) {
        this.attentes.delete(type);
        this.repondues.add(a.regle);
      }
    }
  }

  private enregistrerReponse(type: TypeProposition, accepte: boolean): void {
    if (type === 'economie' || type === 'reprise') {
      const a = this.attentes.get(type);
      if (!a) throw new Error(`Aucune proposition « ${type} » en attente.`);
      this.attentes.delete(type);
      this.repondues.add(a.regle);
      if (type === 'economie') this.economie = accepte;
      return;
    }
    const affichee = this.choisirProposition();
    if (!affichee || affichee.type !== type) throw new Error(`Aucune proposition « ${type} » affichée.`);
    if (accepte) throw new Error('Pour confirmer, envoyer la réponse comme correction du contexte (lieu, ambiance).');
    this.ignoree = cle(affichee);
  }

  /** Évalué sur la décision en cours (et non sur l'écran précédent) : un geste peut suivre le relevé au même instant. */
  private estAnnulable(id: string): boolean {
    const d = this.decision;
    return !!d && !d.bloquee && d.actives.includes(id) && ACTIONS_ANNULABLES.includes(regleParId(this.regles, id).action);
  }

  private attenteBloquante(): Attente | null {
    for (const a of this.attentes.values()) {
      if (regleParId(this.regles, a.regle).initiative === 'mixte') return a;
    }
    return null;
  }

  private messagePause(a: Attente): string {
    const p = this.proposer(a);
    return `Pause sur ${a.regle} : en attente de la réponse de l’étudiant (${p.accepter} ou ${p.refuser}).`;
  }

  /** Priorité : « Où êtes-vous ? », puis reprise, économie, « Lieu bruyant ? ». */
  private choisirProposition(): Proposition | null {
    const ctx = this.contexte!;
    const questions = ctx.securite.questions;
    const candidates: Proposition[] = [];
    if (this.decision!.bloquee || questions.includes('lieu')) candidates.push(confirmationLieu(ctx));
    for (const type of ['reprise', 'economie'] as const) {
      const a = this.attentes.get(type);
      if (a) candidates.push(this.proposer(a));
    }
    if (questions.includes('ambiance') && !questions.includes('lieu') && !this.decision!.bloquee) {
      candidates.push(confirmationAmbiance());
    }
    if (this.ignoree && !candidates.some((p) => cle(p) === this.ignoree)) this.ignoree = null;
    return candidates.find((p) => cle(p) !== this.ignoree) ?? null;
  }

  private proposer(a: Attente): Proposition {
    const ctx = this.contexte!;
    const regle = regleParId(this.regles, a.regle);
    const bloquante = regle.initiative === 'mixte';
    if (a.type === 'economie') {
      // Le pourcentage et ce qui change sont affichés à part (maquette EcranEconomie).
      const temps = ctx.valeurs.tempsDisponibleMin;
      const vitesse = ctx.valeurs.vitesseKmh;
      const trajet = typeof vitesse === 'number' && vitesse > this.regles.seuils.vitesseDeplacementKmh ? ' de trajet' : '';
      const suite = typeof temps === 'number' ? ` et il vous reste environ ${temps} minutes${trajet}` : '';
      return {
        type: 'economie',
        regle: a.regle,
        titre: 'Activer le mode économie ?',
        message: `Votre téléphone n'est pas en charge${suite}.`,
        questions: [],
        affichage: 'bandeau',
        accepter: 'Activer',
        refuser: 'Plus tard',
        bloquante,
      };
    }
    const minutes = ctx.valeurs.minutesAvantCours;
    return {
      type: 'reprise',
      regle: a.regle,
      titre: typeof minutes === 'number' ? `Votre cours commence dans ${minutes} min` : 'Votre cours commence bientôt',
      message: 'Progression sauvegardée automatiquement. On reprend plus tard ?',
      questions: [],
      affichage: 'ecran',
      accepter: 'Me le rappeler plus tard',
      refuser: 'Continuer encore 2 min',
      bloquante,
    };
  }
}

function confirmationLieu(ctx: ContexteInterprete): Proposition {
  const motifs = ctx.conflits.filter((c) => c.variable === 'lieu').map(desaccordLieu);
  const debut = motifs.length ? motifs.join(' ; ') : 'le contexte est incertain';
  return {
    type: 'confirmation-lieu',
    regle: null,
    titre: 'Où êtes-vous ?',
    message: `${debut.charAt(0).toUpperCase()}${debut.slice(1)}. Plutôt que de deviner, on vous demande.`,
    questions: ctx.securite.questions.length ? [...ctx.securite.questions] : ['lieu'],
    affichage: 'ecran',
    accepter: 'Confirmer',
    refuser: "Ignorer et garder l'affichage sûr",
    bloquante: false,
  };
}

/** « le GPS indique le campus, mais le Wi-Fi indique la maison » ; sinon le motif du gestionnaire de contexte. */
function desaccordLieu(c: ContexteInterprete['conflits'][number]): string {
  const [a, b] = c.lectures;
  const lieu = (l: typeof a) => (l?.variable === 'lieu' && typeof l.valeur === 'string' ? LIEUX_ARTICLE[l.valeur as Lieu] : null);
  if (!a || !b || !lieu(a) || !lieu(b)) return c.motif;
  return `le ${LIBELLES_SOURCES[a.source]} indique ${lieu(a)}, mais le ${LIBELLES_SOURCES[b.source]} indique ${lieu(b)}`;
}

function confirmationAmbiance(): Proposition {
  return {
    type: 'confirmation-ambiance',
    regle: null,
    titre: 'Lieu bruyant ?',
    message: "Le micro n'est pas autorisé : dites-nous si l'endroit est calme ou bruyant. En attendant, pas d'audio.",
    questions: ['ambiance'],
    affichage: 'bandeau',
    accepter: 'Confirmer',
    refuser: 'Ignorer',
    bloquante: false,
  };
}

function cle(p: Proposition): string {
  return `${p.type}:${p.questions.join(',')}`;
}
