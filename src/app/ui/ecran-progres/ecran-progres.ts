/**
 * Progrès : les vraies données de l'étudiant, lues dans le dépôt (SuiviRevision).
 * Progression par chapitre (cartes sues et questions de QCM justes), scores des QCM, cartes à revoir (avec
 * « Revoir ces cartes »), épreuves d'annales, historique des séances par jour avec leur contexte.
 * Dans /demo, la progression par chapitre est celle de l'étudiant fictif des scénarios (activites.json).
 */

import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { CatalogueActivites, LIBELLES_LIEUX, LIBELLES_TERMINAUX, Lieu } from '../../modele';
import { HorlogeApplication } from '../../context/horloge-application';
import { ContenusRevision } from '../contenus-revision';
import { Icone } from '../icone/icone';
import { historiqueParJour, scoresQcm, texteAnnales } from '../suivi/progres';
import { SuiviRevision } from '../suivi/suivi-revision';

const MODES: Record<string, string> = { standard: 'Standard', transport: 'Transport', soir: 'Soir' };

/** « 2026-12-06T08:42:10 » → « 08:42 » */
const heure = (iso: string) => iso.slice(11, 16);
/** « 2026-12-06T08:42:10 » → « 06/12 » */
const jour = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

@Component({
  selector: 'app-ecran-progres',
  imports: [Icone],
  templateUrl: './ecran-progres.html',
  styleUrls: ['../feuille-commune.css', './ecran-progres.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranProgres {
  protected readonly suivi = inject(SuiviRevision);
  /** L'horloge de l'application (simulée et accélérée dans /demo et dans le panneau Contexte). */
  private readonly horlogeApp = inject(HorlogeApplication);
  private readonly contenus = inject(ContenusRevision);
  /** Les progrès sont ceux de la matière en cours : son nom est dans l'en-tête. */
  protected readonly matiere = computed(() => this.contenus.matiere().nom.toLocaleUpperCase('fr'));

  readonly catalogue = input<CatalogueActivites | null>(null);
  /** Papier Seyès et bristol (mode standard) ; le soir garde son fond sombre. */
  readonly papier = input(true);
  readonly fermer = output<void>();
  /** « Revoir ces cartes » : séance de flashcards, cartes à revoir en premier. */
  readonly reviser = output<void>();
  readonly mesCartes = output<void>();

  protected readonly heure = heure;
  protected readonly jour = jour;
  protected readonly progres = this.suivi.progres;
  protected readonly demonstration = this.suivi.espace === 'demonstration';
  protected readonly persistant = this.suivi.persistant;

  /** Le détail en morceaux (« 07/12 16:44 », « 1/2 », « 50 % ») : la ligne ne se coupe qu'entre deux morceaux. */
  protected readonly qcm = computed(() =>
    scoresQcm(this.suivi.resultatsQcm()).map((s) => ({ ...s, detail: [`${jour(s.le)} ${heure(s.le)}`, `${s.bonnes}/${s.total}`, `${s.pourcentage} %`] })),
  );
  protected readonly meilleurQcm = computed(() => this.qcm().reduce<number | null>((m, s) => Math.max(m ?? 0, s.pourcentage), null));
  protected readonly annales = computed(() =>
    [...this.suivi.resultatsAnnales()]
      .sort((a, b) => b.le.localeCompare(a.le))
      .map((r) => ({ ...r, detail: [`${jour(r.le)} ${heure(r.le)}`, ...texteAnnales(r).split(' · ')] })),
  );
  protected readonly aRevoir = computed(() =>
    this.suivi.cartesARevoir().map((c) => ({ ...c, titreChapitre: this.titreChapitre(c.chapitre) })),
  );
  protected readonly historique = computed(() => historiqueParJour(this.suivi.sessions(), this.horlogeApp.maintenant()));
  /** « 12 éléments maîtrisés sur 20 » */
  protected readonly bilan = computed(() => {
    const p = this.progres();
    if (p.source === 'scenario') return 'progression de l’étudiant des scénarios';
    const m = p.chapitres.reduce((s, c) => s + (c.maitrises ?? 0), 0);
    const t = p.chapitres.reduce((s, c) => s + (c.total ?? 0), 0);
    return `${m} élément${m > 1 ? 's' : ''} maîtrisé${m > 1 ? 's' : ''} sur ${t}`;
  });

  constructor() {
    void this.suivi.charger().catch(() => undefined);
  }

  /** « Standard · maison · téléphone », « Transport · téléphone » (« en transport » redirait le mode) */
  protected contexte(mode: string, lieu: string | null, terminal: string | null): string {
    return [
      MODES[mode] ?? mode,
      lieu && !(lieu === 'bus' && mode === 'transport') ? (LIBELLES_LIEUX[lieu as Lieu] ?? lieu).toLowerCase() : null,
      terminal ? (LIBELLES_TERMINAUX[terminal as keyof typeof LIBELLES_TERMINAUX] ?? terminal).toLowerCase() : null,
    ]
      .filter(Boolean)
      .join(' · ');
  }

  private titreChapitre(numero: number): string {
    return this.catalogue()?.chapitres.find((c) => c.numero === numero)?.titre ?? '';
  }
}
