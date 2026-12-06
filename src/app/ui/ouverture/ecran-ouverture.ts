/**
 * Premier lancement de /app : trois écrans courts de présentation, création du profil (nom, photo, prochain cours,
 * date d'examen), puis les permissions expliquées avant d'être demandées : position (enregistrer l'endroit où l'on
 * est comme maison, campus ou bibliothèque) et micro (mesurer le bruit). Chaque permission est facultative ;
 * rien n'est demandé au navigateur sans un appui sur le bouton qui l'annonce.
 */

import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, output, signal, viewChild } from '@angular/core';

import { Localisation } from '../../context/sources/localisation';
import { LIEUX_PERSONNELS, LieuPersonnel, nomLieu } from '../../context/sources/mes-lieux';
import { ErreurMicro, NAVIGATEUR } from '../../context/sources/navigateur';
import { NOM_MAX, ProfilEtudiant, estDate } from '../../context/sources/profil-etudiant';
import { joursJusqua } from '../../context/sources/releve-navigateur';
import { SourceNavigateur } from '../../context/sources/source-navigateur';
import { Avatar } from '../avatar/avatar';
import { ERREURS_POSITION, messageEnregistrement } from '../ecran-profil/ecran-profil';
import { Icone, NomIcone } from '../icone/icone';
import { MESSAGES_PHOTO, REDUCTEUR_PHOTO, preparerPhoto } from '../photo/photo';

export const DIAPOSITIVES: readonly { icone: NomIcone; titre: string; texte: string }[] = [
  {
    icone: 'contexte',
    titre: 'Vos révisions suivent votre journée',
    texte:
      'Dans le bus, à la bibliothèque ou le soir : l’écran s’adapte au lieu, au bruit, au temps libre avant le cours et à l’échéance de l’examen.',
  },
  {
    icone: 'main',
    titre: 'Vous gardez la main',
    texte:
      'Chaque adaptation a son « Pourquoi ? » et son « Annuler ». Quand le contexte est incertain, l’application vous demande au lieu de deviner.',
  },
  {
    icone: 'local',
    titre: 'Tout reste sur cet appareil',
    texte:
      'Profil, cartes, résultats et lieux sont gardés dans ce navigateur. Rien n’est envoyé ; vous pouvez tout exporter ou effacer depuis Mon profil.',
  },
];

/** 0 à 2 : présentation ; 3 : profil ; 4 : permissions. */
const ETAPE_PROFIL = DIAPOSITIVES.length;
const ETAPE_PERMISSIONS = ETAPE_PROFIL + 1;

const MESSAGES_MICRO: Record<ErreurMicro, string> = {
  refusee: 'Micro refusé : le bruit restera réglable à la main (panneau Contexte). Vous pourrez l’autoriser plus tard.',
  indisponible: 'Aucun micro trouvé : le bruit restera réglable à la main (panneau Contexte).',
  'non-prise-en-charge': 'Ce navigateur ne donne pas accès au micro : le bruit restera réglable à la main.',
};

const deux = (n: number) => String(n).padStart(2, '0');

@Component({
  selector: 'app-ecran-ouverture',
  imports: [Icone, Avatar],
  templateUrl: './ecran-ouverture.html',
  styleUrls: ['../feuille-commune.css', './ouverture.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranOuverture {
  private readonly profil = inject(ProfilEtudiant);
  private readonly localisation = inject(Localisation);
  private readonly source = inject(SourceNavigateur);
  private readonly reducteur = inject(REDUCTEUR_PHOTO);
  private readonly navigateur = inject(NAVIGATEUR);
  private readonly injector = inject(Injector);

  /** Profil créé, permissions passées : l'application démarre. */
  readonly termine = output<void>();

  private readonly titre = viewChild<ElementRef<HTMLElement>>('titre');

  protected readonly diapositives = DIAPOSITIVES;
  protected readonly total = ETAPE_PERMISSIONS + 1;
  protected readonly etapeProfil = ETAPE_PROFIL;
  protected readonly etapePermissions = ETAPE_PERMISSIONS;
  protected readonly etape = signal(0);
  protected readonly diapositive = computed(() => DIAPOSITIVES[this.etape()] ?? null);

  // Profil
  protected readonly nomMax = NOM_MAX;
  protected readonly nom = signal('');
  protected readonly photo = signal<string | null>(null);
  protected readonly cours = signal('');
  protected readonly examen = signal('');
  protected readonly messagePhoto = signal('');
  protected readonly photoEnCours = signal(false);
  protected readonly erreurNom = signal(false);
  private readonly maintenant = this.navigateur.maintenant();
  protected readonly aujourdhui = `${this.maintenant.getFullYear()}-${deux(this.maintenant.getMonth() + 1)}-${deux(this.maintenant.getDate())}`;
  protected readonly echeance = computed(() => {
    const d = this.examen();
    const j = estDate(d) ? joursJusqua(d, this.maintenant) : null;
    return j === null ? '' : `J-${j}`;
  });

  // Permissions
  protected readonly lieux = LIEUX_PERSONNELS.map((lieu) => ({ lieu, nom: nomLieu(lieu) }));
  protected readonly positionEnCours = signal<LieuPersonnel | null>(null);
  protected readonly messagePosition = signal('');
  protected readonly microEnCours = signal(false);
  protected readonly messageMicro = signal('');

  protected suivant(): void {
    this.aller(this.etape() + 1);
  }

  protected precedent(): void {
    this.aller(this.etape() - 1);
  }

  protected passer(): void {
    this.aller(ETAPE_PROFIL);
  }

  protected async choisirPhoto(evenement: Event): Promise<void> {
    const champ = evenement.target as HTMLInputElement;
    const fichier = champ.files?.[0];
    champ.value = '';
    if (!fichier) return;
    this.photoEnCours.set(true);
    const r = await preparerPhoto(fichier, this.reducteur);
    this.photoEnCours.set(false);
    if (r.ok) {
      this.photo.set(r.photo);
      this.messagePhoto.set('Photo réduite et compressée.');
    } else {
      this.messagePhoto.set(MESSAGES_PHOTO[r.erreur]);
    }
  }

  /** Crée le profil, puis passe aux permissions. */
  protected creerProfil(): void {
    if (!this.nom().trim()) {
      this.erreurNom.set(true);
      return;
    }
    this.erreurNom.set(false);
    void this.profil.enregistrer({
      nom: this.nom(),
      photo: this.photo(),
      prochainCours: this.cours() || null,
      dateExamen: this.examen() || null,
      style: 'visuel',
    });
    this.aller(ETAPE_PERMISSIONS);
  }

  /** La permission de position est demandée maintenant, pour enregistrer l'endroit où l'on est. */
  protected async enregistrerLieu(lieu: LieuPersonnel): Promise<void> {
    this.positionEnCours.set(lieu);
    const r = await this.localisation.enregistrerIci(lieu);
    this.positionEnCours.set(null);
    this.messagePosition.set(r.ok ? `${nomLieu(lieu)} : ${messageEnregistrement(r.position.precisionM)}` : ERREURS_POSITION[r.erreur]);
  }

  /** La permission du micro est demandée maintenant. */
  protected async autoriserMicro(): Promise<void> {
    this.microEnCours.set(true);
    const r = await this.source.essayerMicro();
    this.microEnCours.set(false);
    this.messageMicro.set(
      r.ok ? 'Micro autorisé : le bruit sera mesuré pendant l’utilisation, jamais enregistré ni envoyé.' : MESSAGES_MICRO[r.erreur],
    );
  }

  private aller(etape: number): void {
    this.etape.set(Math.max(0, Math.min(ETAPE_PERMISSIONS, etape)));
    // Le lecteur d'écran et le clavier suivent : le titre de la nouvelle étape prend le focus.
    afterNextRender(() => this.titre()?.nativeElement.focus(), { injector: this.injector });
  }
}
