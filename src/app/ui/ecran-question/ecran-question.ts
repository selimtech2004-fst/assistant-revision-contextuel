/**
 * « Où êtes-vous ? » (maquette EcranIncertain) : feuille posée sur l'affichage sûr, lieu et ambiance.
 * Sert aussi à « Modifier le contexte détecté » (sans proposition : l'étudiant corrige de lui-même).
 *
 * Présélection d'après les mesures : l'ambiance suit le bruit mesuré (« Bruyant » à partir de 70 dB, « Calme »
 * en dessous, rien si le bruit est inconnu) ; le lieu mesuré est présélectionné s'il est sûr (pas de contradiction,
 * confiance ≥ 0,60), ou toujours pour une correction demandée par l'étudiant. Un choix de l'étudiant l'emporte
 * jusqu'à la question suivante. Une ambiance présélectionnée et non touchée n'est pas envoyée : la mesure suffit.
 *
 * « Pendant » : la réponse fixe le lieu et l'ambiance 10 min (défaut) ou « jusqu'à ce que je change » (Déverrouiller).
 * Elle s'applique tout de suite, sans hystérésis : « Campus » dans le bus fait sortir du transport aussitôt.
 */

import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output, signal } from '@angular/core';

import {
  AMBIANCES,
  Ambiance,
  Correction,
  DureeVerrou,
  EtapeAssistant,
  LIBELLES_LIEUX,
  PRECISIONS_LIEUX,
  LIBELLES_SOURCES,
  LIEUX,
  Lieu,
  PARAMETRES_CONTEXTE,
  Proposition,
  Question,
  nombre,
} from '../../modele';
import { confiance, majuscule } from '../presentation';

const AMBIANCES_TEXTE: Record<Ambiance, string> = { calme: 'Calme', bruyant: 'Bruyant' };
/** Lieux les plus probables d'un étudiant en déplacement, après ceux qu'ont lus les capteurs. */
const ORDRE_PROPOSITION: readonly Lieu[] = ['bus', 'campus', 'bibliotheque', 'maison', 'cafeteria', 'salle', 'rue'];
const LIEUX_VISIBLES = 4;
const SEUIL_LIEU = 0.6;

/** Choix de l'étudiant ; `undefined` : pas encore touché, la présélection s'applique. */
type Choix<T> = T | null | undefined;

@Component({
  selector: 'app-ecran-question',
  templateUrl: './ecran-question.html',
  styleUrl: './ecran-question.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranQuestion {
  readonly etape = input.required<EtapeAssistant>();
  /** null : correction demandée par l'étudiant (bouton « Modifier le contexte détecté »). */
  readonly proposition = input<Proposition | null>(null);

  readonly confirmer = output<Correction>();
  readonly refuser = output<void>();

  /** Nouvelle question (autre proposition) : les choix repartent des mesures. */
  private readonly question = computed(() => `${this.proposition()?.type ?? 'correction'}|${this.proposition()?.titre ?? ''}`);
  private readonly choixLieu = linkedSignal<string, Choix<Lieu>>({ source: this.question, computation: () => undefined });
  private readonly choixAmbiance = linkedSignal<string, Choix<Ambiance>>({ source: this.question, computation: () => undefined });

  /** « Où êtes-vous ? » montre 4 lieux (maquette EcranIncertain) ; « Autre lieu » affiche les autres. */
  protected readonly tousLesLieux = signal(false);
  protected readonly ambiances = AMBIANCES.map((a) => ({ valeur: a, texte: AMBIANCES_TEXTE[a] }));
  protected readonly durees: { valeur: DureeVerrou; texte: string }[] = [
    { valeur: '10-min', texte: `${PARAMETRES_CONTEXTE.dureeCorrectionMin} min` },
    { valeur: 'jusqu-a-changement', texte: 'Jusqu’à ce que je change' },
  ];
  /** Combien de temps la réponse tient : 10 min par défaut, à chaque nouvelle question. */
  protected readonly dureeChoisie = linkedSignal<string, DureeVerrou>({ source: this.question, computation: () => '10-min' });
  protected readonly texteDuree = computed(() =>
    this.dureeChoisie() === '10-min'
      ? `Les capteurs reprennent la main dans ${PARAMETRES_CONTEXTE.dureeCorrectionMin} min.`
      : 'Jusqu’à « Déverrouiller » : les capteurs de lieu et de bruit sont ignorés.',
  );

  private readonly lieuDouteux = computed(() => {
    const ctx = this.etape().contexte;
    return ctx.conflits.some((c) => c.variable === 'lieu') || ctx.details.lieu.confiance < SEUIL_LIEU;
  });

  /** Lieu mesuré, s'il est sûr (ou toujours, pour une correction demandée par l'étudiant). */
  private readonly lieuMesure = computed<Lieu | null>(() => {
    const d = this.etape().contexte.details.lieu;
    const lieu = typeof d.valeur === 'string' && d.statut !== 'inconnue' ? (d.valeur as Lieu) : null;
    return lieu && (!this.proposition() || !this.lieuDouteux()) ? lieu : null;
  });
  /** Ambiance d'après le bruit mesuré (« Bruyant » dès 70 dB) ; null si le bruit est inconnu. */
  private readonly ambianceMesuree = computed<Ambiance | null>(() => {
    const ctx = this.etape().contexte;
    if (typeof ctx.details.bruitDb.valeur !== 'number' || ctx.details.bruitDb.statut === 'inconnue') return null;
    return ctx.etiquettes.includes('Bruyant') ? 'bruyant' : 'calme';
  });

  protected readonly lieuChoisi = computed(() => {
    const c = this.choixLieu();
    return c === undefined ? this.lieuMesure() : c;
  });
  protected readonly ambianceChoisie = computed(() => {
    const c = this.choixAmbiance();
    return c === undefined ? this.ambianceMesuree() : c;
  });

  protected readonly titre = computed(() => this.proposition()?.titre ?? 'Où êtes-vous ?');
  protected readonly message = computed(
    () => this.proposition()?.message ?? 'Corrigez ce que les capteurs ont détecté : votre réponse s’applique tout de suite.',
  );
  protected readonly accepter = computed(() => this.proposition()?.accepter ?? 'Confirmer');
  protected readonly refus = computed(() => this.proposition()?.refuser ?? 'Retour');
  protected readonly questions = computed<Question[]>(() => this.proposition()?.questions ?? ['lieu', 'ambiance']);
  /** « Autour de vous » accompagne toujours « Où êtes-vous ? » ; la réponse n'est exigée que si le micro manque. */
  protected readonly ambianceVisible = computed(
    () => this.questions().includes('ambiance') || this.proposition()?.type === 'confirmation-lieu',
  );
  /** « CONTEXTE INCERTAIN · CONFIANCE 0,42 » */
  protected readonly etiquette = computed(() => {
    const ctx = this.etape().contexte;
    if (!this.proposition()) return 'CORRECTION DU CONTEXTE';
    return ctx.fiable ? 'CONFIRMATION DEMANDÉE' : `CONTEXTE INCERTAIN · CONFIANCE ${confiance(ctx.confianceGlobale)}`;
  });
  /** « Mesuré : 39 dB » sous les boutons d'ambiance. */
  protected readonly mesureBruit = computed(() => {
    const d = this.etape().contexte.details.bruitDb;
    if (typeof d.valeur !== 'number' || d.statut === 'inconnue') return 'Bruit non mesuré : à vous de dire.';
    return `${d.statut === 'corrigee' ? 'Votre réponse' : 'Mesuré'} : ${nombre(d.valeur)} dB`;
  });

  /** Colonne de gauche sur ordinateur : chaque capteur, sa source et sa confiance. */
  protected readonly capteurs = computed(() => {
    const ctx = this.etape().contexte;
    const d = ctx.details;
    const source = (v: 'lieu' | 'bruitDb' | 'vitesseKmh') =>
      d[v].statut === 'inconnue'
        ? `${LIBELLES_SOURCES[d[v].source]} · aucune valeur`
        : `${LIBELLES_SOURCES[d[v].source]} · confiance ${confiance(d[v].confiance)}`;
    const lieu = typeof d.lieu.valeur === 'string' ? majuscule(LIBELLES_LIEUX[d.lieu.valeur as Lieu] ?? d.lieu.valeur) : 'inconnu';
    return [
      { nom: 'Lieu', valeur: lieu, detail: source('lieu'), doute: this.lieuDouteux() },
      {
        nom: 'Bruit',
        valeur: typeof d.bruitDb.valeur === 'number' ? `${nombre(d.bruitDb.valeur)} dB` : 'inconnu',
        detail: source('bruitDb'),
        doute: d.bruitDb.statut === 'inconnue',
      },
      {
        nom: 'Vitesse',
        valeur: typeof d.vitesseKmh.valeur === 'number' ? `${nombre(d.vitesseKmh.valeur)} km/h` : 'inconnue',
        detail: source('vitesseKmh'),
        doute: false,
      },
      {
        nom: 'Confiance',
        valeur: confiance(ctx.confianceGlobale),
        detail: 'minimum des valeurs connues · seuil 0,60',
        doute: !ctx.fiable,
      },
    ];
  });
  /** Pourquoi le doute : « GPS indique « maison » alors que la vitesse est de 77 km/h ». */
  protected readonly motifs = computed(() => this.etape().contexte.conflits.map((c) => majuscule(c.motif) + '.'));

  /** Les lieux lus par les capteurs en désaccord viennent d'abord, avec leur source. */
  protected readonly lieux = computed(() => {
    const suggestions = new Map<Lieu, string>();
    for (const c of this.etape().contexte.conflits) {
      for (const l of c.lectures) {
        if (l.variable === 'lieu' && typeof l.valeur === 'string' && !suggestions.has(l.valeur as Lieu)) {
          suggestions.set(l.valeur as Lieu, `suggéré par le ${LIBELLES_SOURCES[l.source]}`);
        }
      }
    }
    const tous = [...new Set([...suggestions.keys(), ...(this.proposition() ? ORDRE_PROPOSITION : LIEUX)])].map((l) => ({
      valeur: l,
      texte: majuscule(LIBELLES_LIEUX[l]),
      precision: PRECISIONS_LIEUX[l] ?? null,
      suggestion: suggestions.get(l) ?? null,
    }));
    if (!this.proposition() || this.tousLesLieux()) return tous;
    const visibles = tous.slice(0, LIEUX_VISIBLES);
    const choisi = tous.find((l) => l.valeur === this.lieuChoisi());
    return choisi && !visibles.includes(choisi) ? [...visibles, choisi] : visibles;
  });
  protected readonly lieuxMasques = computed(() => !!this.proposition() && !this.tousLesLieux() && this.lieux().length < LIEUX.length);

  protected readonly pret = computed(
    () =>
      (!this.questions().includes('lieu') || this.lieuChoisi() !== null) &&
      (!this.questions().includes('ambiance') || this.ambianceChoisie() !== null) &&
      (this.lieuChoisi() !== null || this.ambianceChoisie() !== null),
  );

  protected choisirLieu(lieu: Lieu): void {
    this.choixLieu.set(lieu);
  }

  protected choisirAmbiance(ambiance: Ambiance): void {
    this.choixAmbiance.set(ambiance);
  }

  protected envoyer(): void {
    const lieu = this.lieuChoisi();
    const ambiance = this.ambianceChoisie();
    // Ambiance présélectionnée d'après la mesure et non touchée : rien à corriger (sauf correction demandée).
    const envoyerAmbiance =
      ambiance !== null && (this.choixAmbiance() !== undefined || this.questions().includes('ambiance') || !this.proposition());
    this.confirmer.emit({
      ...(lieu ? { lieu } : {}),
      ...(envoyerAmbiance && ambiance ? { ambiance } : {}),
      verrou: this.dureeChoisie(),
    });
    this.choixLieu.set(undefined);
    this.choixAmbiance.set(undefined);
    this.dureeChoisie.set('10-min');
    this.tousLesLieux.set(false);
  }
}
