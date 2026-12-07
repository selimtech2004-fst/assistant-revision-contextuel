/**
 * Carte de « Mes lieux » (Mon profil) : OpenStreetMap avec Leaflet, sans clé.
 *
 * - Choisir le lieu à placer (Maison, Campus, Bibliothèque), puis cliquer sur la carte, glisser son repère,
 *   « Placer au centre de la carte » (clavier : flèches pour déplacer la carte, + et − pour zoomer) ou chercher une
 *   adresse (Nominatim) : le lieu est enregistré aussitôt, dans ce navigateur.
 * - Chaque lieu est dessiné avec le cercle de son rayon de reconnaissance (réglé dans la liste en dessous).
 * - Hors ligne : un message remplace la carte et la recherche ; « Utiliser ma position actuelle » reste possible.
 *   Tuiles qui n'arrivent pas (réseau lent) : un bandeau le dit, la carte reste cliquable.
 */

import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  ViewEncapsulation,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';

import { Localisation } from '../../context/sources/localisation';
import { LIEUX_PERSONNELS, LieuPersonnel, nomLieu, rayonDe } from '../../context/sources/mes-lieux';
import { RECHERCHE_MAX, RechercheAdresse, ResultatAdresse } from '../../context/sources/recherche-adresse';
import { Icone } from '../icone/icone';
import { CENTRE_PAR_DEFAUT, Coordonnees, FABRIQUE_CARTE, PointCarte, VueCarte, ZOOM_LIEU, ZOOM_PAR_DEFAUT } from './moteur-carte';

const LETTRES: Record<LieuPersonnel, string> = { maison: 'M', campus: 'C', bibliotheque: 'B' };

/** « Maison placée », « Campus placé ». */
export function participe(lieu: LieuPersonnel, verbe: 'placé' | 'déplacé'): string {
  return `${nomLieu(lieu)} ${verbe}${lieu === 'campus' ? '' : 'e'}`;
}

@Component({
  selector: 'app-carte-lieux',
  imports: [Icone],
  templateUrl: './carte-lieux.html',
  styleUrl: './carte-lieux.css',
  // Les éléments de Leaflet sont créés hors du gabarit : styles globaux, tous préfixés par .carte-lieux.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'carte-lieux' },
})
export class CarteLieux {
  private readonly localisation = inject(Localisation);
  private readonly recherche = inject(RechercheAdresse);
  private readonly fabrique = inject(FABRIQUE_CARTE);

  /** Réseau coupé (réel ou simulé) : pas de carte ni de recherche. */
  readonly horsLigne = input(false);

  protected readonly lieux = LIEUX_PERSONNELS.map((lieu) => ({ lieu, nom: nomLieu(lieu) }));
  protected readonly rechercheMax = RECHERCHE_MAX;

  /** Lieu que le prochain clic (ou la recherche) placera : le premier non enregistré, sinon Maison. */
  protected readonly aPlacer = signal<LieuPersonnel>(
    LIEUX_PERSONNELS.find((l) => !this.localisation.lieux()[l]) ?? 'maison',
  );
  protected readonly nomAPlacer = computed(() => nomLieu(this.aPlacer()));

  protected readonly etat = signal<'chargement' | 'prete' | 'erreur'>('chargement');
  /** Des tuiles n'arrivent pas : bandeau sur la carte. */
  protected readonly tuilesMuettes = signal(false);
  protected readonly message = signal('');

  protected readonly texteRecherche = signal('');
  protected readonly rechercheEnCours = signal(false);
  protected readonly resultats = signal<ResultatAdresse[]>([]);
  protected readonly messageRecherche = signal('');

  private readonly points = computed<PointCarte[]>(() => {
    const lieux = this.localisation.lieux();
    return LIEUX_PERSONNELS.flatMap((lieu) => {
      const p = lieux[lieu];
      return p ? [{ lieu, nom: nomLieu(lieu), lettre: LETTRES[lieu], latitude: p.latitude, longitude: p.longitude, rayonM: rayonDe(p) }] : [];
    });
  });
  protected readonly aDesLieux = computed(() => this.points().length > 0);
  private readonly ici = computed(() => {
    const e = this.localisation.etat();
    return e.statut === 'position' ? e.position : null;
  });

  private readonly conteneur = viewChild<ElementRef<HTMLElement>>('conteneur');
  private vue: VueCarte | null = null;
  private element: HTMLElement | null = null;
  private readonly prete = signal(false);

  constructor() {
    // La carte suit son conteneur : créée quand il apparaît (en ligne), détruite quand il disparaît.
    effect(() => {
      const element = this.conteneur()?.nativeElement ?? null;
      untracked(() => this.brancher(element));
    });
    effect(() => {
      const points = this.points();
      const ici = this.ici();
      if (this.prete()) untracked(() => this.vue?.afficher(points, ici));
    });
    inject(DestroyRef).onDestroy(() => this.brancher(null));
  }

  protected choisirLieu(lieu: LieuPersonnel): void {
    this.aPlacer.set(lieu);
    const p = this.points().find((x) => x.lieu === lieu);
    if (p) this.vue?.centrer(p);
  }

  protected placerAuCentre(): void {
    if (this.vue) this.placer(this.aPlacer(), this.vue.centre(), 'placé');
  }

  protected toutVoir(): void {
    this.vue?.cadrer(this.points());
  }

  protected saisir(evenement: Event): void {
    this.texteRecherche.set((evenement.target as HTMLInputElement).value);
  }

  protected async chercher(evenement: Event): Promise<void> {
    evenement.preventDefault();
    if (this.rechercheEnCours()) return;
    this.rechercheEnCours.set(true);
    this.messageRecherche.set('Recherche…');
    const r = await this.recherche.chercher(this.texteRecherche());
    this.rechercheEnCours.set(false);
    if (r.ok) {
      this.resultats.set(r.resultats);
      const n = r.resultats.length;
      this.messageRecherche.set(`${n} adresse${n > 1 ? 's' : ''} trouvée${n > 1 ? 's' : ''} : choisissez celle de votre ${this.nomAPlacer().toLowerCase()}.`);
    } else {
      this.resultats.set([]);
      this.messageRecherche.set(r.message);
    }
  }

  protected choisirAdresse(r: ResultatAdresse): void {
    const lieu = this.aPlacer();
    void this.localisation.placer(lieu, r, r.nom).catch(() => undefined);
    this.vue?.centrer(r, ZOOM_LIEU);
    this.resultats.set([]);
    this.messageRecherche.set('');
    this.message.set(`${participe(lieu, 'placé')} à l’adresse choisie : reconnu${lieu === 'campus' ? '' : 'e'} dans un rayon de ${this.rayon(lieu)} m.`);
  }

  private placer(lieu: LieuPersonnel, point: Coordonnees, verbe: 'placé' | 'déplacé'): void {
    void this.localisation.placer(lieu, point).catch(() => undefined);
    this.message.set(`${participe(lieu, verbe)} sur la carte : reconnu${lieu === 'campus' ? '' : 'e'} dans un rayon de ${this.rayon(lieu)} m.`);
  }

  private rayon(lieu: LieuPersonnel): number {
    const p = this.localisation.lieux()[lieu];
    return p ? rayonDe(p) : rayonDe({});
  }

  private brancher(element: HTMLElement | null): void {
    if (element === this.element) return;
    this.vue?.detruire();
    this.vue = null;
    this.prete.set(false);
    this.element = element;
    if (!element) return;
    this.etat.set('chargement');
    this.tuilesMuettes.set(false);
    const points = this.points();
    const depart = this.ici() ?? CENTRE_PAR_DEFAUT;
    this.fabrique(element, {
      centre: depart,
      zoom: this.ici() ? ZOOM_LIEU : ZOOM_PAR_DEFAUT,
      surClic: (p) => this.placer(this.aPlacer(), p, 'placé'),
      surDeplacement: (lieu, p) => {
        this.aPlacer.set(lieu);
        this.placer(lieu, p, 'déplacé');
      },
      surTuiles: (ok) => this.tuilesMuettes.set(!ok),
    }).then(
      (vue) => {
        if (this.element !== element) {
          vue.detruire();
          return;
        }
        this.vue = vue;
        vue.ajuster();
        if (points.length) vue.cadrer(points);
        this.etat.set('prete');
        this.prete.set(true);
      },
      () => {
        if (this.element === element) this.etat.set('erreur');
      },
    );
  }
}
