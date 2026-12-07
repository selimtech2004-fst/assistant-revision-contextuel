/** Mode transport (maquettes EcranTransport et EcranHorsLigne) : signalétique noir et jaune, une seule action, cibles larges. */

import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { CatalogueActivites, EtapeAssistant, LIEUX_ARTICLE, Lieu } from '../../modele';
import { SeanceFlashcards } from '../flashcards/seance-flashcards';
import { Icone, NomIcone } from '../icone/icone';
import { Logo } from '../logo/logo';
import { Annulation, EtatReessai, activitesEcran, confiance, libelleType, ligneTransport, sousTitre } from '../presentation';

@Component({
  selector: 'app-ecran-transport',
  imports: [Icone, Logo],
  templateUrl: './ecran-transport.html',
  styleUrl: './ecran-transport.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranTransport {
  private readonly seance = inject(SeanceFlashcards);

  readonly etape = input.required<EtapeAssistant>();
  /** « Me le rappeler après le cours » (sans cours connu : « plus tard »). */
  protected readonly libelleRappel = computed(() =>
    typeof this.etape().contexte.valeurs.prochainCours === 'string' ? 'Me le rappeler après le cours' : 'Me le rappeler plus tard',
  );
  readonly catalogue = input<CatalogueActivites | null>(null);
  readonly annulations = input<Annulation[]>([]);
  /** /app : « Réessayer » dans le panneau HORS LIGNE (null : pas de bouton, réseau simulé). */
  readonly reessai = input<EtatReessai | null>(null);

  readonly pourquoi = output<void>();
  readonly annuler = output<string>();
  readonly commencer = output<string>();
  /** Ouvre « Combien de temps avez-vous ? ». */
  readonly demanderTemps = output<void>({ alias: 'temps' });
  /** « Corriger » : lieu et ambiance (« Calme » retire R1b, un autre lieu que le bus fait sortir du mode). */
  readonly contexte = output<void>();
  readonly reessayer = output<void>();
  /** « Rien ne tient dans le temps restant » : « Me le rappeler après le cours ». */
  readonly rappeler = output<void>();
  /** « Rien ne tient » : micro-activité d'une minute (une flashcard). */
  readonly micro = output<void>();

  protected readonly configuration = computed(() => this.etape().configuration);
  /** Seul le mode lui-même s'annule depuis cet écran (les autres adaptations restent dans « Pourquoi ? »). */
  protected readonly annulationMode = computed(() => this.annulations().find((a) => a.action === 'mode-transport') ?? null);
  protected readonly heure = computed(() => this.etape().contexte.heure.slice(0, 5));
  protected readonly ligne = computed(() => ligneTransport(this.etape().contexte));
  protected readonly activites = computed(() => activitesEcran(this.etape(), this.catalogue()));
  /** Lettres du mot le plus long du grand titre : sa taille suit la largeur de l'écran. */
  protected readonly lettresGrand = computed(() => Math.max(1, ...this.grand().split(/\s+/).map((m) => m.length)));
  protected readonly grand = computed(() => {
    const r = this.activites().recommandee;
    return r ? libelleType(r.type).toUpperCase() : '';
  });
  /** « 10 cartes · adaptation dynamique » */
  protected readonly sousTitre = computed(() => {
    const r = this.activites().recommandee;
    return r ? [r.contenu, sousTitre(r.titre)].filter(Boolean).join(' · ') : '';
  });
  protected readonly prochainCours = computed(() => {
    const c = this.etape().contexte.valeurs.prochainCours;
    return typeof c === 'string' ? c.slice(0, 5) : null;
  });
  /** Activités retirées faute de réseau : hachurées. */
  protected readonly indisponibles = computed(() => this.activites().classement.filter((a) => a.horsLigne));
  /** « Depuis 08:48 » : heure du relevé qui a signalé la perte du réseau. */
  protected readonly horsLigneDepuis = computed(() => this.etape().contexte.details.reseau.mesureeA?.slice(0, 5) ?? null);
  /** Lieu repris du dernier état fiable (GPS muet dans le tunnel). */
  protected readonly lieuEstime = computed(() => {
    const d = this.etape().contexte.details.lieu;
    if (d.statut !== 'estimee' || typeof d.valeur !== 'string') return null;
    return `GPS perdu : dernier état fiable conservé, toujours dans ${LIEUX_ARTICLE[d.valeur as Lieu]} (confiance ${confiance(d.confiance)}).`;
  });
  /** Hors ligne : une séance de cartes commencée se reprend où elle s'était arrêtée. */
  protected readonly reprise = computed(
    () => this.activites().recommandee?.type === 'flashcards' && this.seance.index() > 0 && !this.seance.terminee(),
  );
  /** « Flashcards · carte 5 / 10 » ou « Flashcards · 10 cartes » */
  protected readonly detailRecommandee = computed(() => {
    const r = this.activites().recommandee;
    if (!r) return '';
    if (this.reprise()) return `${libelleType(r.type)} · carte ${this.seance.index() + 1} / ${this.seance.total()}`;
    return [libelleType(r.type), r.contenu].filter(Boolean).join(' · ');
  });
  /** Réponses données pendant la séance : elles partiront au retour du réseau. */
  protected readonly synchro = computed(() => {
    const n = this.seance.su() + this.seance.aRevoir();
    return n ? `${n} réponse${n > 1 ? 's' : ''} en attente d'envoi` : 'reprendra au retour du réseau';
  });
  /** Barre du bas : l'état réel du son (haut-parleur, ou barré avec les sous-titres), l'économie, le hors ligne. */
  protected readonly bandeau = computed<{ icone: NomIcone; texte: string }[]>(() => {
    const c = this.configuration();
    return [
      ...(c.son
        ? [{ icone: 'son' as NomIcone, texte: 'Son actif' }]
        : [
            { icone: 'son-coupe' as NomIcone, texte: 'Son coupé' },
            { icone: 'sous-titres' as NomIcone, texte: 'Sous-titres' },
          ]),
      c.economie ? { icone: 'batterie', texte: 'Économie' } : { icone: 'texte', texte: 'Texte agrandi' },
      c.horsLigne ? { icone: 'local', texte: 'Local' } : { icone: 'main', texte: 'Cibles larges' },
    ];
  });
}
