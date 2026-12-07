/**
 * « Mon profil » (/app) : nom et photo, matières suivies et date d'examen de chacune, prochain cours, préférence
 * visuel ou texte, enregistrés dans la base locale. La photo est recadrée, réduite et compressée avant d'être gardée (photo.ts).
 * Ces valeurs remplacent l'agenda simulé des scénarios : temps disponible et R6, échéance et R5, bonus de préférence.
 * « Mes lieux » : maison, campus et bibliothèque pris à la position actuelle (avec permission), placés sur la carte
 * OpenStreetMap ou trouvés par leur adresse (carte-lieux), enregistrés aussitôt ; la source « navigateur » reconnaît
 * ensuite le lieu dans son rayon (150 m par défaut, réglable de 50 à 500 m).
 * « Mes données » : exporter une sauvegarde JSON complète, en importer une, tout effacer (retour à la présentation).
 */

import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';

import { StyleApprentissage } from '../../modele';
import { Localisation } from '../../context/sources/localisation';
import {
  LIEUX_PERSONNELS,
  LieuEnregistre,
  LieuPersonnel,
  PAS_RAYON_M,
  RAYON_LIEU_M,
  RAYON_MAX_M,
  RAYON_MIN_M,
  adresseCourte,
  confiancePosition,
  nomLieu,
  rayonDe,
} from '../../context/sources/mes-lieux';
import { AdaptationService } from '../../engine/adaptation/adaptation.service';
import { HorlogeApplication } from '../../context/horloge-application';
import { ErreurPosition } from '../../context/sources/navigateur';
import { MatiereCourante } from '../../context/sources/matiere-courante';
import { NOM_MAX, ProfilEtudiant } from '../../context/sources/profil-etudiant';
import { Avatar } from '../avatar/avatar';
import { CarteLieux } from '../carte-lieux/carte-lieux';
import { ChoixMatieres } from '../choix-matieres/choix-matieres';
import { Icone } from '../icone/icone';
import { MESSAGES_PHOTO, REDUCTEUR_PHOTO, preparerPhoto } from '../photo/photo';
import { DonneesEtudiant } from '../suivi/donnees-etudiant';
import { dateDe, texteQuand } from '../rappels/rappels';
import { Rappels } from '../rappels/rappels.service';

export const ERREURS_POSITION: Record<ErreurPosition, string> = {
  refusee: 'Permission refusée : autorisez la localisation pour ce site dans le navigateur. En attendant, le lieu reste manuel.',
  indisponible: "Position introuvable : vérifiez que la localisation de l'appareil est activée, puis réessayez.",
  delai: "Le GPS n'a pas répondu à temps : réessayez.",
  'non-prise-en-charge': 'Ce navigateur ne donne pas la position : le lieu reste manuel (panneau Contexte).',
};

/** Ce que vaut la précision de la position enregistrée pour reconnaître le lieu ensuite. */
export function messageEnregistrement(precisionM: number): string {
  const p = Math.round(precisionM);
  const confiance = confiancePosition(precisionM);
  if (confiance <= 0) return `Position enregistrée, mais trop imprécise (± ${p} m) pour reconnaître le lieu : réessayez dehors ou sur le téléphone.`;
  if (confiance < 0.6) return `Position enregistrée, précision faible (± ${p} m) : le lieu sera incertain et l'application vous demandera confirmation.`;
  return `Position enregistrée · précision ± ${p} m.`;
}

/** Lit un fichier choisi (sauvegarde). */
export function lireTexte(fichier: Blob): Promise<string> {
  if (typeof fichier.text === 'function') return fichier.text();
  return new Promise((resolve, reject) => {
    const lecteur = new FileReader();
    lecteur.onload = () => resolve(String(lecteur.result));
    lecteur.onerror = () => reject(lecteur.error);
    lecteur.readAsText(fichier);
  });
}

/** Propose un fichier au téléchargement (rien n'est envoyé : il est créé dans le navigateur). */
export function telecharger(document: Document, nom: string, texte: string): void {
  const vue = document.defaultView;
  if (!vue?.URL?.createObjectURL) return;
  const url = vue.URL.createObjectURL(new Blob([texte], { type: 'application/json' }));
  const lien = document.createElement('a');
  lien.href = url;
  lien.download = nom;
  lien.click();
  vue.setTimeout(() => vue.URL.revokeObjectURL(url), 0);
}

/** « 2026-12-07T08:30 » → « 07/12 à 08:30 » */
function dateCourte(le: string): string {
  const [date, heure] = le.split('T');
  const [, m, j] = date.split('-');
  return `${j}/${m} à ${heure}`;
}

/** « enregistré le 07/12 à 08:30 · ± 18 m », « placé sur la carte le 07/12 à 08:30 », « 12 rue … · le 07/12 à 08:30 ». */
export function detailLieu(point: LieuEnregistre): string {
  const quand = dateCourte(point.le);
  if (point.origine === 'carte') return `placé sur la carte le ${quand}`;
  if (point.origine === 'adresse') return `${point.adresse ? adresseCourte(point.adresse) : 'adresse'} · le ${quand}`;
  return `enregistré le ${quand} · ± ${Math.round(point.precisionM)} m`;
}

@Component({
  selector: 'app-ecran-profil',
  imports: [Icone, Avatar, ChoixMatieres, CarteLieux],
  templateUrl: './ecran-profil.html',
  styleUrls: ['../feuille-commune.css', './ecran-profil.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranProfil {
  private readonly profil = inject(ProfilEtudiant);
  /** L'horloge de l'application (simulée et accélérée dans /demo et dans le panneau Contexte). */
  private readonly horlogeApp = inject(HorlogeApplication);
  private readonly localisation = inject(Localisation);
  private readonly assistant = inject(AdaptationService);
  protected readonly listeMatieres = inject(MatiereCourante).liste;
  private readonly reducteur = inject(REDUCTEUR_PHOTO);
  private readonly donnees = inject(DonneesEtudiant);
  protected readonly rappels = inject(Rappels);
  /** « Mes rappels » : à venir, le plus proche d'abord (« demain à 08:00 · Flashcards · reprise à la carte 4 »). */
  protected readonly listeRappels = computed(() => {
    const maintenant = this.horlogeApp.maintenant();
    this.assistant.etape();
    return this.rappels.prevus().map((r) => ({
      id: r.id,
      heure: r.le.slice(11, 16),
      quand: texteQuand(dateDe(r.le), maintenant),
      quoi: `${r.reprise.titre} · ${r.reprise.position}`,
      reporte: r.reporte,
    }));
  });
  protected readonly textePermission = computed(
    () =>
      ({
        accordee: 'Notifications autorisées : le rappel s’affiche même dans un autre onglet (silencieux en salle de cours et en bibliothèque).',
        refusee: 'Notifications refusées : le rappel se fera par un bandeau et un son dans l’application.',
        'a-demander': 'Notifications pas encore demandées : la question viendra au premier rappel, expliquée avant.',
        indisponible: 'Notifications indisponibles dans ce navigateur : bandeau et son dans l’application.',
      })[this.rappels.permission()],
  );
  private readonly document = inject(DOCUMENT);

  /** Papier Seyès et bristol (mode standard) ; le soir garde son fond sombre. */
  readonly papier = input(true);
  readonly enregistre = output<void>();
  readonly fermer = output<void>();

  protected readonly nomMax = NOM_MAX;
  protected readonly nom = signal(this.profil.profil().nom);
  protected readonly photo = signal<string | null>(this.profil.profil().photo);
  protected readonly photoEnCours = signal(false);
  protected readonly messagePhoto = signal('');
  /** Base locale (IndexedDB) ou mémoire seulement. */
  protected readonly persistant = this.donnees.persistant;
  protected readonly messageDonnees = signal<{ texte: string; erreur: boolean } | null>(null);
  protected readonly confirmationEffacer = signal(false);
  protected readonly donneesEnCours = signal(false);

  protected readonly cours = signal(this.profil.profil().prochainCours ?? '');
  protected readonly matieres = signal(this.profil.profil().matieres);
  protected readonly examens = signal(this.profil.profil().examens);
  protected readonly style = signal<StyleApprentissage>(this.profil.profil().style);
  protected readonly styles: { valeur: StyleApprentissage; titre: string; detail: string }[] = [
    { valeur: 'visuel', titre: 'Visuel', detail: 'cartes, schémas · flashcards +10' },
    { valeur: 'texte', titre: 'Texte', detail: 'résumés à lire · résumés +10' },
  ];

  /** Heure de l'application à l'ouverture de l'écran : échéances « J-3 » et pas de date passée. */
  protected readonly maintenant = this.horlogeApp.maintenant();

  protected readonly rayonDefaut = RAYON_LIEU_M;
  protected readonly rayonMin = RAYON_MIN_M;
  protected readonly rayonMax = RAYON_MAX_M;
  protected readonly pasRayon = PAS_RAYON_M;
  /** Réseau coupé (réel ou simulé) : la carte laisse place à un message. */
  protected readonly horsLigne = computed(() => this.assistant.configuration()?.horsLigne ?? false);
  /** Lieu dont la position est en cours de lecture. */
  protected readonly enCours = signal<LieuPersonnel | null>(null);
  /** Résultat du dernier « Utiliser ma position actuelle », par lieu. */
  protected readonly messages = signal<Partial<Record<LieuPersonnel, string>>>({});

  protected readonly mesLieux = computed(() => {
    const lieux = this.localisation.lieux();
    const ici = this.localisation.reconnu()?.lieu;
    return LIEUX_PERSONNELS.map((lieu) => {
      const point = lieux[lieu];
      return {
        lieu,
        nom: nomLieu(lieu),
        detail: point ? detailLieu(point) : 'non enregistré',
        enregistre: !!point,
        rayonM: point ? rayonDe(point) : RAYON_LIEU_M,
        ici: ici === lieu,
      };
    });
  });

  protected async utiliserPosition(lieu: LieuPersonnel): Promise<void> {
    this.enCours.set(lieu);
    const r = await this.localisation.enregistrerIci(lieu);
    this.enCours.set(null);
    this.messages.update((m) => ({ ...m, [lieu]: r.ok ? messageEnregistrement(r.position.precisionM) : ERREURS_POSITION[r.erreur] }));
  }

  protected reglerRayon(lieu: LieuPersonnel, evenement: Event): void {
    void this.localisation.reglerRayon(lieu, Number((evenement.target as HTMLInputElement).value)).catch(() => undefined);
  }

  protected oublier(lieu: LieuPersonnel): void {
    void this.localisation.oublier(lieu).catch(() => undefined);
    this.messages.update((m) => ({ ...m, [lieu]: 'Lieu oublié : il ne sera plus reconnu.' }));
  }

  /** Photo choisie : recadrée, réduite, compressée ; enregistrée avec le reste du profil. */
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
      this.messagePhoto.set(`Photo réduite à ${Math.round((r.photo.length * 3) / 4 / 1024)} ko : elle sera gardée à l’enregistrement.`);
    } else {
      this.messagePhoto.set(MESSAGES_PHOTO[r.erreur]);
    }
  }

  protected retirerPhoto(): void {
    this.photo.set(null);
    this.messagePhoto.set('Photo retirée : enregistrez pour confirmer.');
  }

  protected async exporter(): Promise<void> {
    this.donneesEnCours.set(true);
    try {
      const f = await this.donnees.exporter(this.horlogeApp.maintenant());
      telecharger(this.document, f.nom, f.texte);
      this.messageDonnees.set({ texte: `${f.nom} : ${f.resume}.`, erreur: false });
    } catch (e) {
      this.messageDonnees.set({ texte: `Export impossible : ${e instanceof Error ? e.message : String(e)}`, erreur: true });
    } finally {
      this.donneesEnCours.set(false);
    }
  }

  protected async importer(evenement: Event): Promise<void> {
    const champ = evenement.target as HTMLInputElement;
    const fichier = champ.files?.[0];
    champ.value = '';
    if (!fichier) return;
    this.donneesEnCours.set(true);
    try {
      const resume = await this.donnees.importer(await lireTexte(fichier));
      const p = this.profil.profil();
      this.nom.set(p.nom);
      this.photo.set(p.photo);
      this.cours.set(p.prochainCours ?? '');
      this.matieres.set(p.matieres);
      this.examens.set(p.examens);
      this.style.set(p.style);
      this.messageDonnees.set({ texte: `${fichier.name} importé : ${resume}.`, erreur: false });
    } catch (e) {
      this.messageDonnees.set({ texte: `Sauvegarde refusée, données inchangées : ${e instanceof Error ? e.message : String(e)}`, erreur: true });
    } finally {
      this.donneesEnCours.set(false);
    }
  }

  /** Tout effacer (après confirmation) : l'application revient à la présentation du premier lancement. */
  protected async effacer(): Promise<void> {
    this.donneesEnCours.set(true);
    try {
      await this.donnees.effacerTout();
    } catch (e) {
      this.messageDonnees.set({ texte: `Effacement impossible : ${e instanceof Error ? e.message : String(e)}`, erreur: true });
      this.donneesEnCours.set(false);
    }
  }

  protected enregistrer(): void {
    void this.profil.enregistrer({
      nom: this.nom(),
      photo: this.photo(),
      prochainCours: this.cours() || null,
      matieres: this.matieres(),
      examens: this.examens(),
      style: this.style(),
    });
    this.enregistre.emit();
  }
}
