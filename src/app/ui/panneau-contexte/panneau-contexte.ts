/**
 * Panneau « Contexte » de /app, replié par défaut : une ligne qui résume le contexte, et en dessous
 * le choix de la source (navigateur réel ou scénario), ce que le navigateur a lu (dont la position et le lieu
 * reconnu parmi « Mes lieux »), et les capteurs simulés (lieu hors de vos lieux, bruit, vitesse) qu'un navigateur
 * ne mesure pas. Outil du présentateur : couleurs de la console.
 */

import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';

import {
  LIBELLES_LIEUX,
  LIBELLES_RESEAUX,
  LIEUX,
  Lieu,
  PLAGES,
  ReferenceScenario,
  Reseau,
} from '../../modele';
import { LecteurScenario } from '../../context/sources/lecteur-scenario';
import { EtatPosition, Localisation } from '../../context/sources/localisation';
import { confiancePosition, nomLieu, texteDistance } from '../../context/sources/mes-lieux';
import { ProfilEtudiant } from '../../context/sources/profil-etudiant';
import { CapteursSimules } from '../../context/sources/releve-navigateur';
import { SourceNavigateur } from '../../context/sources/source-navigateur';
import { Icone } from '../icone/icone';
import { majuscule } from '../presentation';

/** Vitesse maximale du curseur (km/h) : de la marche au bus. */
const VITESSE_MAX = 60;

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

@Component({
  selector: 'app-panneau-contexte',
  imports: [Icone],
  templateUrl: './panneau-contexte.html',
  styleUrl: './panneau-contexte.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-mode': 'console' },
})
export class PanneauContexte {
  protected readonly navigateur = inject(SourceNavigateur);
  protected readonly lecteur = inject(LecteurScenario);
  private readonly profil = inject(ProfilEtudiant);
  private readonly localisation = inject(Localisation);

  readonly references = input<ReferenceScenario[]>([]);
  /** « navigateur » ou l'identifiant du scénario rejoué. */
  readonly source = input('navigateur');
  readonly choisir = output<string>();

  protected readonly ouvert = signal(false);
  /** Valeur d'un curseur pendant qu'on le fait glisser (le relevé part au relâchement). */
  protected readonly apercu = signal<Partial<CapteursSimules>>({});
  protected readonly lieux = LIEUX.map((l) => ({ valeur: l, texte: majuscule(LIBELLES_LIEUX[l]) }));
  protected readonly plages = { bruit: PLAGES.bruitDb, vitesseMax: VITESSE_MAX };

  protected readonly capteurs = computed(() => ({ ...this.navigateur.capteurs(), ...this.apercu() }));
  protected readonly enScenario = computed(() => this.source() !== 'navigateur');
  /** Lieu reconnu par la position : il remplace le choix manuel. */
  protected readonly reconnu = computed(() => {
    const r = this.localisation.reconnu();
    return r ? nomLieu(r.lieu) : null;
  });
  protected readonly position = computed(() => textePosition(this.localisation.etat()));

  /** Ce que le navigateur a lu, dans le dernier relevé. */
  protected readonly lectures = computed(() => {
    const e = this.navigateur.courant();
    const a = this.navigateur.appareil();
    if (!e || !a) return null;
    const p = e.plateforme;
    const reseau = p.reseau.valeur as Reseau;
    const batterie = p.batterie.valeur;
    return {
      terminal: `${a.terminal === 'pc' ? 'Ordinateur' : 'Téléphone'} · ${a.largeur} × ${a.hauteur}`,
      heure: e.heure,
      reseau: reseau === 'aucun' ? 'Hors ligne' : `${LIBELLES_RESEAUX[reseau]}${p.reseau.confiance < 1 ? ' (supposé)' : ''}`,
      batterie:
        typeof batterie === 'number'
          ? `${batterie} %${p.enCharge.valeur ? ' · en charge' : ''}`
          : 'non disponible dans ce navigateur',
    };
  });

  protected readonly resumeProfil = computed(() => {
    const p = this.profil.profil();
    return [
      p.prochainCours ? `cours à ${p.prochainCours}` : 'pas de cours',
      p.dateExamen ? `examen le ${p.dateExamen.split('-').reverse().join('/')}` : "pas de date d'examen",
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
    const l = this.lectures();
    const e = this.navigateur.courant();
    if (!l) return 'Navigateur';
    const lieu = LIBELLES_LIEUX[(e?.environnement.lieu.valeur as Lieu | null) ?? this.navigateur.capteurs().lieu];
    return [l.heure.slice(0, 5), l.terminal.split(' · ')[0], l.reseau, lieu].join(' · ');
  });

  protected regler(modifs: Partial<CapteursSimules>): void {
    this.apercu.set({});
    this.navigateur.regler(modifs);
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
