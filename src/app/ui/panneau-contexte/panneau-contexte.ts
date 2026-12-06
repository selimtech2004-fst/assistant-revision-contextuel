/**
 * Panneau « Contexte » de /app : simulateur de capteurs. Replié, une barre toujours visible résume le contexte
 * et porte la pastille du terminal et du mode actifs. Ouvert : la source (navigateur ou scénario), l'horloge
 * (réelle, réglée, ×10, ×60), et chaque variable P/U/E en « réel » ou « simulé », avec ses pannes simulables.
 * Outil du présentateur : couleurs de la console.
 */

import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';

import {
  LIBELLES_LIEUX,
  LIBELLES_RESEAUX,
  LIBELLES_TERMINAUX,
  LIEUX,
  Lieu,
  PLAGES,
  RESEAUX,
  ReferenceScenario,
  Reseau,
  TERMINAUX,
} from '../../modele';
import { enSecondes } from '../../context/horloge';
import { LecteurScenario } from '../../context/sources/lecteur-scenario';
import { EtatPosition, Localisation } from '../../context/sources/localisation';
import { MatiereCourante } from '../../context/sources/matiere-courante';
import { examensAVenir } from '../../context/sources/matieres';
import { confiancePosition, nomLieu, texteDistance } from '../../context/sources/mes-lieux';
import { ProfilEtudiant } from '../../context/sources/profil-etudiant';
import {
  CapteurReglable,
  PANNES_POSSIBLES,
  Panne,
  ValeursSimulees,
  coursAVenir,
  minutesDisponibles,
} from '../../context/sources/releve-navigateur';
import { ACCELERATIONS, Acceleration, SourceNavigateur } from '../../context/sources/source-navigateur';
import { pastilleEcran } from '../../demo/valeurs-pue';
import { AdaptationService } from '../../engine/adaptation/adaptation.service';
import { Icone } from '../icone/icone';
import { majuscule } from '../presentation';
import { LigneCapteur } from './ligne-capteur';

/** Vitesse maximale du curseur (km/h) : de la marche au train. Au-delà, la panne « hors plage ». */
const VITESSE_MAX = 90;
/** Temps disponible maximal du curseur (min). */
const TEMPS_MAX = 240;

const virgule = (x: number) => x.toFixed(2).replace('.', ',');

/** Ligne « Position » du panneau : lieu reconnu, ou pourquoi le lieu reste manuel. */
export function textePosition(etat: EtatPosition): string {
  switch (etat.statut) {
    case 'sans-lieu':
      return 'aucun lieu enregistré (Mon profil)';
    case 'attente':
      return 'en attente de la position…';
    case 'erreur':
      return {
        refusee: 'permission refusée · lieu manuel',
        indisponible: 'position introuvable · lieu manuel',
        delai: 'GPS trop lent · lieu manuel',
        'non-prise-en-charge': 'non disponible dans ce navigateur',
      }[etat.erreur];
    case 'position': {
      const r = etat.reconnu;
      const precision = Math.round(etat.position.precisionM);
      if (r) {
        const ambigu = r.ambigu ? ` · ${nomLieu(r.ambigu).toLowerCase()} trop proche` : '';
        return `${nomLieu(r.lieu)} à ${texteDistance(r.distanceM)} · ± ${precision} m · confiance ${virgule(r.confiance)}${ambigu}`;
      }
      if (confiancePosition(precision) <= 0) return `± ${precision} m : trop imprécise · lieu manuel`;
      const p = etat.plusProche;
      return p ? `hors de vos lieux (${nomLieu(p.lieu).toLowerCase()} à ${texteDistance(p.distanceM)}) · lieu manuel` : 'lieu manuel';
    }
  }
}

const date = (iso: string) => iso.split('-').reverse().slice(0, 2).join('/');

@Component({
  selector: 'app-panneau-contexte',
  imports: [Icone, LigneCapteur],
  templateUrl: './panneau-contexte.html',
  styleUrl: './panneau-contexte.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-mode': 'console' },
})
export class PanneauContexte {
  protected readonly navigateur = inject(SourceNavigateur);
  protected readonly lecteur = inject(LecteurScenario);
  private readonly profil = inject(ProfilEtudiant);
  private readonly matieres = inject(MatiereCourante);
  private readonly localisation = inject(Localisation);
  private readonly assistant = inject(AdaptationService);

  readonly references = input<ReferenceScenario[]>([]);
  /** « navigateur » ou l'identifiant du scénario rejoué. */
  readonly source = input('navigateur');
  readonly choisir = output<string>();

  protected readonly ouvert = signal(false);
  /** Heure tapée dans « Aller à » : pas liée à l'horloge, qui la réécrirait à chaque seconde. */
  protected readonly heureVisee = signal('');
  /** Valeur d'un curseur pendant qu'on le fait glisser (le relevé part au relâchement). */
  protected readonly apercu = signal<Partial<ValeursSimulees>>({});
  protected readonly lieux = LIEUX.map((l) => ({ valeur: l, texte: majuscule(LIBELLES_LIEUX[l]) }));
  protected readonly terminaux = TERMINAUX.map((t) => ({ valeur: t, texte: LIBELLES_TERMINAUX[t] }));
  protected readonly reseaux = RESEAUX.map((r) => ({ valeur: r, texte: r === 'aucun' ? 'Aucun' : LIBELLES_RESEAUX[r] }));
  protected readonly accelerations = ACCELERATIONS;
  protected readonly pannesPossibles = PANNES_POSSIBLES;
  protected readonly plages = { bruit: PLAGES.bruitDb, vitesseMax: VITESSE_MAX, tempsMax: TEMPS_MAX };

  protected readonly reglages = this.navigateur.reglages;
  protected readonly reels = computed(() => this.reglages().reels);
  protected readonly pannes = computed(() => this.reglages().pannes);
  protected readonly nombrePannes = computed(() => Object.keys(this.pannes()).length);
  protected readonly valeurs = computed(() => ({ ...this.reglages().valeurs, ...this.apercu() }));
  protected readonly horloge = this.navigateur.horloge;
  protected readonly enScenario = computed(() => this.source() !== 'navigateur');
  /** Lieu reconnu par la position : il remplace le lieu manuel quand le lieu est sur « réel ». */
  protected readonly reconnu = computed(() => {
    const r = this.localisation.reconnu();
    return r ? nomLieu(r.lieu) : null;
  });
  protected readonly position = computed(() => textePosition(this.localisation.etat()));

  /** Heure de l'horloge, au dernier relevé. */
  protected readonly heure = computed(() => this.navigateur.courant()?.heure ?? '--:--:--');
  protected readonly texteHorloge = computed(() => {
    const h = this.horloge();
    const vitesse = h.acceleration > 1 ? ` · accélérée ×${h.acceleration}` : '';
    return `${this.heure()} · ${h.reel ? 'heure du système' : 'heure simulée'}${vitesse}`;
  });

  /** Ce que lit chaque capteur réel (navigateur ou Mon profil). */
  protected readonly lectures = computed(() => {
    const lu = this.navigateur.lu();
    const profil = this.profil.profil();
    const s = enSecondes(this.heure());
    const micro = this.navigateur.micro();
    const vitesse = this.localisation.vitesseKmh();
    const erreurGps = this.localisation.erreur();
    const cours = Number.isNaN(s) ? null : coursAVenir(this.reglages().reels.cours ? profil.prochainCours : this.reglages().valeurs.prochainCours, s);
    const a = lu?.appareil;
    const b = lu?.batterie;
    const reseau = lu?.reseau;
    // Examen de la matière en cours (choisie dans Activités, sinon l'examen le plus proche).
    const enCours = this.matieres.enCours(this.navigateur.maintenant());
    const nomMatiere = this.matieres.matiere(enCours.id).nom;
    return {
      terminal: a ? `${LIBELLES_TERMINAUX[a.terminal]} · ${a.largeur} × ${a.hauteur}` : '…',
      batterie: b ? `${b.niveau} %${b.enCharge ? ' · en charge' : ''}` : 'non disponible dans ce navigateur',
      reseau: !reseau
        ? '…'
        : reseau.valeur === 'aucun'
          ? 'Hors ligne'
          : `${LIBELLES_RESEAUX[reseau.valeur]}${reseau.confiance < 1 ? ' (supposé)' : ''}`,
      lieu: this.position(),
      bruit:
        micro?.etat === 'mesure'
          ? `${micro.db} dB · micro (estimation, confiance 0,7)`
          : micro?.etat === 'erreur'
            ? { refusee: 'micro refusé : bruit inconnu', indisponible: 'aucun micro trouvé', 'non-prise-en-charge': 'micro non disponible dans ce navigateur' }[micro.erreur]
            : 'en attente du micro (autorisez-le)',
      vitesse:
        vitesse !== null
          ? `${vitesse} km/h · GPS`
          : erreurGps === 'refusee'
            ? 'position refusée : vitesse inconnue'
            : 'pas de vitesse GPS (ordinateur, ou à l’arrêt)',
      temps: Number.isNaN(s) ? '…' : `${minutesDisponibles(cours, s)} min · jusqu’${cours ? `au cours de ${cours}` : 'à minuit'}`,
      cours: profil.prochainCours ? `${profil.prochainCours}${cours ? '' : ' (passé)'}` : 'aucun',
      examen: enCours.examen
        ? `${nomMatiere} · le ${date(enCours.examen)}${enCours.jours !== null ? ` · J-${enCours.jours}` : ' (passé)'}`
        : `${nomMatiere} · aucune date`,
    };
  });

  protected readonly resumeProfil = computed(() => {
    const p = this.profil.profil();
    const proche = examensAVenir(p, this.navigateur.maintenant())[0];
    return [
      p.prochainCours ? `cours à ${p.prochainCours}` : 'pas de cours',
      proche ? `examen ${this.matieres.matiere(proche.matiere).nom} le ${date(proche.date)}` : "pas de date d'examen",
      p.style === 'visuel' ? 'visuel' : 'texte',
    ].join(' · ');
  });

  protected readonly etatScenario = computed(() => {
    const etats = this.lecteur.etats();
    const i = this.lecteur.etat();
    const e = etats[i];
    return e ? { texte: `${e.heure.slice(0, 5)} · ${e.libelle}`, position: `État ${i + 1} / ${etats.length}` } : null;
  });

  /** Ligne visible quand le panneau est replié. */
  protected readonly resume = computed(() => {
    if (this.enScenario()) {
      const e = this.etatScenario();
      return `Scénario ${this.source()}${e ? ' · ' + e.texte : ''}`;
    }
    const e = this.navigateur.courant();
    const a = this.navigateur.appareil();
    if (!e || !a) return 'Navigateur';
    const reseau = e.plateforme.reseau.valeur as Reseau | null;
    const lieu = e.environnement.lieu.valeur as Lieu | null;
    const h = this.horloge();
    return [
      e.heure.slice(0, 5) + (h.acceleration > 1 ? ` ×${h.acceleration}` : ''),
      LIBELLES_TERMINAUX[a.terminal],
      reseau === 'aucun' ? 'Hors ligne' : reseau && reseau in LIBELLES_RESEAUX ? LIBELLES_RESEAUX[reseau] : 'réseau ?',
      lieu && lieu in LIBELLES_LIEUX ? LIBELLES_LIEUX[lieu] : 'lieu ?',
      ...(this.nombrePannes() ? [`${this.nombrePannes()} panne${this.nombrePannes() > 1 ? 's' : ''}`] : []),
    ].join(' · ');
  });

  /** Pastille toujours visible : terminal et mode actifs de l'écran. */
  protected readonly pastille = computed(() => {
    const etape = this.assistant.etape();
    if (!etape) return null;
    const terminal = LIBELLES_TERMINAUX[etape.configuration.terminal];
    const simule = !this.enScenario() && !this.reels().terminal ? ' (simulé)' : '';
    // Mode maintenu par l'hystérésis : une règle active dont la sortie est en cours (R1 après l'arrêt du bus).
    const ctx = etape.contexte;
    const maintenu =
      ctx.fiable &&
      Object.values(ctx.maintenus).some((m) => m.actif && m.dureeSortieS !== null && !etape.decision.terminees.includes(m.regle));
    const ecran = pastilleEcran(etape.configuration, maintenu, this.assistant.correctionOuverte(), this.assistant.ecranEtroit());
    return { texte: `${terminal}${simule} · ${ecran.texte}`, ton: ecran.ton };
  });

  protected regler(modifs: Partial<ValeursSimulees>): void {
    this.apercu.set({});
    this.navigateur.regler(modifs);
  }

  protected basculer(capteur: CapteurReglable, reel: boolean): void {
    this.apercu.set({});
    this.navigateur.basculer(capteur, reel);
  }

  protected panne(capteur: CapteurReglable, panne: Panne | null): void {
    this.navigateur.simulerPanne(capteur, panne);
  }

  protected accelerer(a: Acceleration): void {
    this.navigateur.accelerer(a);
  }

  /** Horloge sur « simulé » : elle part de l'heure affichée ; sur « réel » : retour à l'heure du système. */
  protected horlogeReelle(reel: boolean): void {
    if (reel) this.navigateur.heureReelle();
    else if (this.horloge().reel) {
      this.heureVisee.set(this.heure().slice(0, 5));
      this.navigateur.reglerHeure(this.heureVisee());
    }
  }

  protected reglerHeure(): void {
    if (this.heureVisee()) this.navigateur.reglerHeure(this.heureVisee());
  }

  protected basculerLecture(): void {
    if (this.lecteur.enLecture()) this.lecteur.pause();
    else this.lecteur.lecture();
  }

  /** En avant, les réponses de l'étudiant restent ; en arrière, le scénario est rejoué (comme dans /demo). */
  protected aller(pas: 1 | -1): void {
    const cible = this.lecteur.etat() + pas;
    if (cible < 0 || cible >= this.lecteur.etats().length) return;
    this.lecteur.pause();
    if (pas > 0) this.lecteur.suivant();
    else this.lecteur.allerA(cible);
  }
}
