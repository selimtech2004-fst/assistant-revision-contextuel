/**
 * Suivi de l'étudiant au-dessus du dépôt : flashcards (cours et « Mes flashcards »), réponses aux cartes, résultats
 * de QCM et d'annales, historique des séances, et les progrès qui en découlent (progres.ts).
 * Tout est rangé par matière : les signaux publics ne montrent que la matière en cours (ContenusRevision.matiere) ;
 * ce qui est enregistré porte sa matière. Les cartes du cours d'une matière entrent dans la base à sa première ouverture.
 * Les signaux sont à jour aussitôt ; l'écriture dans la base suit (une base refusée n'empêche pas de réviser).
 * Une séance enregistrée garde son contexte : mode de l'écran, lieu, terminal.
 */

import { Injectable, computed, inject, signal } from '@angular/core';

import {
  CarteEnregistree,
  EtatCarte,
  Matiere,
  ReponseQcmEnregistree,
  ResultatAnnales,
  ResultatQcm,
  SessionRevision,
  TypeActivite,
  matiereDe,
} from '../../modele';
import { ChargeurDonnees } from '../../context/sources/chargeur-donnees';
import { HorlogeApplication } from '../../context/horloge-application';
import { NAVIGATEUR } from '../../context/sources/navigateur';
import { Depot } from '../../donnees/depot';
import { horodatage } from '../../donnees/depot-stockage';
import { cartesDuCours } from '../../donnees/initialisation';
import { AdaptationService } from '../../engine/adaptation/adaptation.service';
import { ContenusRevision } from '../contenus-revision';
import { calculerProgres, cartesARevoir } from './progres';

/** Ce que l'étudiant saisit pour une carte. */
export interface BrouillonCarte {
  chapitre: number;
  question: string;
  reponse: string;
  exemple: string;
}

export const LONGUEUR_MAX_CARTE = { question: 200, reponse: 400, exemple: 200 } as const;

/** Erreurs lisibles d'un brouillon de carte (vide : la carte peut être enregistrée). */
export function erreursCarte(b: BrouillonCarte, chapitres: readonly number[]): string[] {
  const erreurs: string[] = [];
  if (!chapitres.includes(b.chapitre)) erreurs.push('Choisissez un chapitre.');
  if (!b.question.trim()) erreurs.push('La question est vide.');
  if (!b.reponse.trim()) erreurs.push('La réponse est vide.');
  for (const champ of ['question', 'reponse', 'exemple'] as const) {
    if (b[champ].trim().length > LONGUEUR_MAX_CARTE[champ]) {
      erreurs.push(`${champ === 'reponse' ? 'La réponse' : champ === 'question' ? 'La question' : "L'exemple"} dépasse ${LONGUEUR_MAX_CARTE[champ]} caractères.`);
    }
  }
  return erreurs;
}

/** Épreuve d'annales corrigée, telle que l'écran la transmet. */
export interface RenduAnnales {
  /** « Session principale 2025 · partie 1 » */
  titre: string;
  sujet: string;
  partie: number | null;
  questions: number;
  repondues: number;
  dureeS: number;
  debut: Date;
  points: number;
  total: number;
  note20: number;
}

/** Résultat et séance d'une épreuve d'annales, pour la rendre de nouveau sans doublon. */
export interface IdsEnregistrement {
  resultat: string;
  session: string;
}

let compteur = 0;

/** Identifiant unique (« perso-lr3k9a-1 »). */
export function nouvelIdentifiant(prefixe: string, maintenant = new Date()): string {
  compteur += 1;
  const hasard = Math.floor(Math.random() * 36 ** 4).toString(36);
  return `${prefixe}-${maintenant.getTime().toString(36)}-${hasard}${compteur}`;
}

@Injectable({ providedIn: 'root' })
export class SuiviRevision {
  private readonly depot = inject(Depot);
  private readonly assistant = inject(AdaptationService);
  private readonly navigateur = inject(NAVIGATEUR);
  /** Dates des réponses et des séances : l'heure de l'application (scénario, heure réglée et accélérée). */
  private readonly horloge = inject(HorlogeApplication);
  private readonly contenus = inject(ContenusRevision);
  private readonly chargeur = inject(ChargeurDonnees);

  /** Toutes les cartes de la base, toutes matières. */
  private readonly _cartes = signal<CarteEnregistree[]>([]);
  private readonly _etats = signal<Record<string, EtatCarte>>({});
  private readonly _qcm = signal<ResultatQcm[]>([]);
  private readonly _annales = signal<ResultatAnnales[]>([]);
  private readonly _sessions = signal<SessionRevision[]>([]);
  private readonly _charge = signal(false);
  private readonly _erreur = signal<string | null>(null);
  private chargement: Promise<void> | null = null;

  readonly espace = this.depot.espace;
  /** Matière en cours : celle des contenus servis. */
  readonly matiere = computed(() => this.contenus.matiere().id);
  /** Cartes de la matière en cours : celles du cours (ordre du fichier), puis celles de l'étudiant. */
  readonly cartes = computed(() => {
    const m = this.matiere();
    const deLaMatiere = this._cartes().filter((c) => matiereDe(c) === m);
    return [...deLaMatiere.filter((c) => c.origine === 'cours'), ...deLaMatiere.filter((c) => c.origine !== 'cours')];
  });
  readonly etats = this._etats.asReadonly();
  readonly resultatsQcm = computed(() => this._qcm().filter((r) => matiereDe(r) === this.matiere()));
  readonly resultatsAnnales = computed(() => this._annales().filter((r) => matiereDe(r) === this.matiere()));
  readonly sessions = computed(() => this._sessions().filter((s) => matiereDe(s) === this.matiere()));
  /** Les données sont lues (sinon : chargement en cours). */
  readonly charge = this._charge.asReadonly();
  /** Dernière erreur de la base (lecture ou écriture) ; null : tout va bien. */
  readonly erreur = this._erreur.asReadonly();

  /** Cartes de l'étudiant, la plus récente d'abord. */
  readonly mesCartes = computed(() =>
    this.cartes()
      .filter((c) => c.origine === 'etudiant')
      .sort((a, b) => (b.modifieeLe ?? '').localeCompare(a.modifieeLe ?? '')),
  );
  readonly cartesARevoir = computed(() => cartesARevoir(this.cartes(), this._etats()));
  readonly progres = computed(() =>
    calculerProgres({
      espace: this.espace,
      chapitres: this.assistant.catalogue()?.chapitres ?? [],
      cartes: this.cartes(),
      etats: this._etats(),
      questionsQcm: this.contenus.qcm()?.questions ?? [],
      resultatsQcm: this.resultatsQcm(),
    }),
  );

  get persistant(): boolean {
    return this.depot.persistant;
  }

  /** Lit tout dans la base (une fois) ; le QCM (questions par chapitre) est demandé pour les progrès. */
  charger(): Promise<void> {
    this.contenus.chargerQcm();
    this.chargement ??= this.lire().catch((e: unknown) => {
      this.chargement = null;
      this._erreur.set(`Base locale illisible : ${e instanceof Error ? e.message : String(e)}`);
      throw e;
    });
    return this.chargement;
  }

  /**
   * Cartes du cours d'une matière : ajoutées à la base à sa première ouverture (et celles qu'une nouvelle version du
   * fichier apporte). Une carte déjà présente garde ses réponses ; rien n'est retiré.
   */
  async ajouterCartesDuCours(matiere: Matiere): Promise<void> {
    const paquet = await this.chargeur.flashcards(matiere.fichiers.flashcards);
    await this.charger();
    const presentes = new Set(this._cartes().map((c) => c.id));
    const nouvelles = cartesDuCours(paquet, matiere.id).filter((c) => !presentes.has(c.id));
    if (!nouvelles.length) return;
    this._cartes.update((c) => [...c, ...nouvelles]);
    await this.ecrire(Promise.all(nouvelles.map((c) => this.depot.flashcards.enregistrer(c))));
  }

  /**
   * Après un import ou un effacement. Une sauvegarde sans les cartes du cours de la matière en cours les retrouve ;
   * si leur fichier est injoignable, elles reviendront à la prochaine ouverture de la matière.
   */
  async recharger(): Promise<void> {
    this.chargement = null;
    await this.charger();
    await this.ajouterCartesDuCours(this.contenus.matiere()).catch(() => undefined);
  }

  /** « Je sais » ou « À revoir » pour une carte. */
  repondreCarte(id: string, su: boolean): Promise<void> {
    const avant = this._etats()[id];
    const etat: EtatCarte = { id, su, le: this.maintenant(), vues: (avant?.vues ?? 0) + 1 };
    this._etats.update((e) => ({ ...e, [id]: etat }));
    return this.ecrire(this.depot.etatsCartes.enregistrer(etat));
  }

  async ajouterCarte(b: BrouillonCarte): Promise<CarteEnregistree> {
    const carte: CarteEnregistree = {
      id: nouvelIdentifiant('perso', this.navigateur.maintenant()),
      matiere: this.matiere(),
      ...propre(b),
      origine: 'etudiant',
      modifieeLe: this.maintenant(),
    };
    await this.depot.flashcards.ajouter(carte);
    this._cartes.update((c) => [...c, carte]);
    return carte;
  }

  /** Seulement une carte de l'étudiant (celles du cours ne se modifient pas). */
  async modifierCarte(id: string, b: BrouillonCarte): Promise<CarteEnregistree> {
    const avant = this._cartes().find((c) => c.id === id && c.origine === 'etudiant');
    if (!avant) throw new Error('Seules vos propres cartes se modifient.');
    const carte: CarteEnregistree = { ...avant, ...propre(b), modifieeLe: this.maintenant() };
    await this.depot.flashcards.modifier(carte);
    this._cartes.update((c) => c.map((x) => (x.id === id ? carte : x)));
    return carte;
  }

  async supprimerCarte(id: string): Promise<void> {
    if (!this._cartes().some((c) => c.id === id && c.origine === 'etudiant')) throw new Error('Seules vos propres cartes se suppriment.');
    await this.depot.flashcards.supprimer(id);
    await this.depot.etatsCartes.supprimer(id);
    this._cartes.update((c) => c.filter((x) => x.id !== id));
    this._etats.update(({ [id]: _, ...reste }) => reste);
  }

  /** Fin d'une séance de flashcards. */
  async terminerCartes(su: number, total: number, debut: Date): Promise<void> {
    await this.enregistrerSession('flashcards', 'Flashcards', `${su}/${total} cartes retenues`, debut);
  }

  async terminerQcm(titre: string, courte: boolean, reponses: ReponseQcmEnregistree[], debut: Date): Promise<void> {
    const resultat: ResultatQcm = {
      id: nouvelIdentifiant('qcm', this.navigateur.maintenant()),
      matiere: this.matiere(),
      le: this.maintenant(),
      titre,
      courte,
      reponses,
    };
    this._qcm.update((r) => [...r, resultat]);
    await this.ecrire(this.depot.resultatsQcm.ajouter(resultat));
    const bonnes = reponses.filter((r) => r.juste).length;
    await this.enregistrerSession('qcm', titre, `${bonnes}/${reponses.length} bonnes réponses`, debut);
  }

  /**
   * Épreuve d'annales corrigée : note sur 20 et séance. Corrigée de nouveau dans la même ouverture : `ids` remplace
   * le résultat et la séance d'avant au lieu d'en ajouter.
   */
  async terminerAnnales(rendu: RenduAnnales, ids?: IdsEnregistrement): Promise<IdsEnregistrement> {
    const id = ids?.resultat ?? nouvelIdentifiant('annales', this.navigateur.maintenant());
    const resultat: ResultatAnnales = {
      id,
      matiere: this.matiere(),
      le: this.maintenant(),
      titre: rendu.titre,
      courte: rendu.partie !== null,
      questions: rendu.questions,
      repondues: rendu.repondues,
      dureeS: Math.round(rendu.dureeS),
      sujet: rendu.sujet,
      partie: rendu.partie,
      points: rendu.points,
      total: rendu.total,
      note20: rendu.note20,
    };
    this._annales.update((r) => [...r.filter((x) => x.id !== id), resultat]);
    await this.ecrire(this.depot.resultatsAnnales.enregistrer(resultat));
    const traitees = `${rendu.repondues}/${rendu.questions} questions traitées`;
    const note = `${String(rendu.note20).replace('.', ',')}/20`;
    const session = await this.enregistrerSession('annales', rendu.titre, `${note} · ${traitees}`, rendu.debut, ids?.session);
    return { resultat: id, session };
  }

  /** Lecture ou écoute d'un résumé : enregistrée si au moins une page a été lue. */
  async terminerLecture(titre: string, ecoute: boolean, pages: number, debut: Date): Promise<void> {
    if (pages < 1) return;
    const texte = `${pages} page${pages > 1 ? 's' : ''} ${ecoute ? 'écoutée' : 'lue'}${pages > 1 ? 's' : ''}`;
    await this.enregistrerSession(ecoute ? 'audio' : 'resume', titre, texte, debut);
  }

  private async enregistrerSession(activite: TypeActivite, titre: string, resultat: string, debut: Date, id?: string): Promise<string> {
    const etape = this.assistant.etape();
    const lieu = etape?.contexte.valeurs.lieu;
    const session: SessionRevision = {
      id: id ?? nouvelIdentifiant('session', this.navigateur.maintenant()),
      matiere: this.matiere(),
      debut: horodatage(debut),
      fin: this.maintenant(),
      activite,
      titre,
      resultat,
      mode: etape?.configuration.mode ?? 'standard',
      lieu: typeof lieu === 'string' ? lieu : null,
      terminal: etape?.configuration.terminal ?? null,
    };
    this._sessions.update((s) => [...s.filter((x) => x.id !== session.id), session]);
    await this.ecrire(this.depot.sessions.enregistrer(session));
    return session.id;
  }

  private async lire(): Promise<void> {
    const [cartes, etats, qcm, annales, sessions] = await Promise.all([
      this.depot.flashcards.lister(),
      this.depot.etatsCartes.lister(),
      this.depot.resultatsQcm.lister(),
      this.depot.resultatsAnnales.lister(),
      this.depot.sessions.lister(),
    ]);
    // Cartes du cours dans l'ordre de flashcards.json (la base les rend triées par identifiant).
    const cours = cartes.filter((c) => c.origine === 'cours');
    this._cartes.set([...cours, ...cartes.filter((c) => c.origine !== 'cours')]);
    this._etats.set(Object.fromEntries(etats.map((e) => [e.id, e])));
    this._qcm.set(qcm);
    this._annales.set(annales);
    this._sessions.set(sessions);
    this._erreur.set(null);
    this._charge.set(true);
  }

  /** Écriture en arrière-plan : une erreur est signalée, la révision continue. */
  private async ecrire(ecriture: Promise<unknown>): Promise<void> {
    try {
      await ecriture;
    } catch (e) {
      this._erreur.set(`Enregistrement impossible : ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  private maintenant(): string {
    return horodatage(this.horloge.maintenant());
  }
}

function propre(b: BrouillonCarte): BrouillonCarte {
  return { chapitre: b.chapitre, question: b.question.trim(), reponse: b.reponse.trim(), exemple: b.exemple.trim() };
}
