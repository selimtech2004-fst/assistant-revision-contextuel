/**
 * Premier lancement de /app : trois écrans courts de présentation, création du profil (nom, photo, prochain cours,
 * matières suivies et date d'examen de chacune), puis les permissions expliquées avant d'être demandées : position (enregistrer l'endroit où l'on
 * est comme maison, campus ou bibliothèque) et micro (mesurer le bruit). Chaque permission est facultative ;
 * rien n'est demandé au navigateur sans un appui sur le bouton qui l'annonce.
 */

import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, output, signal, viewChild } from '@angular/core';

import { Localisation } from '../../context/sources/localisation';
import { LIEUX_PERSONNELS, LieuPersonnel, nomLieu } from '../../context/sources/mes-lieux';
import { ErreurMicro, NAVIGATEUR } from '../../context/sources/navigateur';
import { MatiereCourante } from '../../context/sources/matiere-courante';
import { NOM_MAX, ProfilEtudiant, PROFIL_PAR_DEFAUT } from '../../context/sources/profil-etudiant';
import { SourceNavigateur } from '../../context/sources/source-navigateur';
import { Avatar } from '../avatar/avatar';
import { ChoixMatieres } from '../choix-matieres/choix-matieres';
import { ERREURS_POSITION, messageEnregistrement } from '../ecran-profil/ecran-profil';
import { Icone, NomIcone } from '../icone/icone';
import { ACCROCHE_APPLICATION, Logo, NOM_APPLICATION } from '../logo/logo';
import { MESSAGES_PHOTO, REDUCTEUR_PHOTO, preparerPhoto } from '../photo/photo';

export const DIAPOSITIVES: readonly { icone: NomIcone; titre: string; texte: string }[] = [
  {
    icone: 'contexte',
    titre: 'Vos révisions suivent votre journée',
    texte:
      'Dans les transports, à la bibliothèque ou le soir : l’écran s’adapte au lieu, au bruit, au temps libre avant le cours et à l’échéance de l’examen.',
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

@Component({
  selector: 'app-ecran-ouverture',
  imports: [Icone, Logo, Avatar, ChoixMatieres],
  templateUrl: './ecran-ouverture.html',
  styleUrls: ['../feuille-commune.css', './ouverture.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranOuverture {
  private readonly profil = inject(ProfilEtudiant);
  private readonly localisation = inject(Localisation);
  protected readonly listeMatieres = inject(MatiereCourante).liste;
  private readonly source = inject(SourceNavigateur);
  private readonly reducteur = inject(REDUCTEUR_PHOTO);
  private readonly navigateur = inject(NAVIGATEUR);
  private readonly injector = inject(Injector);

  /** Profil créé, permissions passées : l'application démarre. */
  readonly termine = output<void>();

  protected readonly nomApplication = NOM_APPLICATION;
  protected readonly accroche = ACCROCHE_APPLICATION;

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
  protected readonly matieres = signal<string[]>(PROFIL_PAR_DEFAUT.matieres);
  protected readonly examens = signal<Record<string, string>>({});
  protected readonly messagePhoto = signal('');
  protected readonly photoEnCours = signal(false);
  protected readonly erreurNom = signal(false);
  protected readonly maintenant = this.navigateur.maintenant();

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
      matieres: this.matieres(),
      examens: this.examens(),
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
