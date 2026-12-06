/**
 * « Mon profil » (/app) : nom et photo, prochain cours, date d'examen, préférence visuel ou texte, enregistrés dans
 * la base locale. La photo est recadrée, réduite et compressée avant d'être gardée (photo.ts).
 * Ces valeurs remplacent l'agenda simulé des scénarios : temps disponible et R6, échéance et R5, bonus de préférence.
 * « Mes lieux » : maison, campus et bibliothèque pris à la position actuelle (avec permission), enregistrés aussitôt ;
 * la source « navigateur » reconnaît ensuite le lieu dans un rayon de 150 m.
 * « Mes données » : exporter une sauvegarde JSON complète, en importer une, tout effacer (retour à la présentation).
 */

import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';

import { StyleApprentissage } from '../../modele';
import { Localisation } from '../../context/sources/localisation';
import {
  LIEUX_PERSONNELS,
  LieuPersonnel,
  RAYON_LIEU_M,
  confiancePosition,
  nomLieu,
} from '../../context/sources/mes-lieux';
import { HorlogeApplication } from '../../context/horloge-application';
import { ErreurPosition } from '../../context/sources/navigateur';
import { NOM_MAX, ProfilEtudiant, estDate } from '../../context/sources/profil-etudiant';
import { joursJusqua } from '../../context/sources/releve-navigateur';
import { Avatar } from '../avatar/avatar';
import { Icone } from '../icone/icone';
import { MESSAGES_PHOTO, REDUCTEUR_PHOTO, preparerPhoto } from '../photo/photo';
import { DonneesEtudiant } from '../suivi/donnees-etudiant';

const deux = (n: number) => String(n).padStart(2, '0');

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

@Component({
  selector: 'app-ecran-profil',
  imports: [Icone, Avatar],
  templateUrl: './ecran-profil.html',
  styleUrls: ['../feuille-commune.css', './ecran-profil.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranProfil {
  private readonly profil = inject(ProfilEtudiant);
  /** L'horloge de l'application (simulée et accélérée dans /demo et dans le panneau Contexte). */
  private readonly horlogeApp = inject(HorlogeApplication);
  private readonly localisation = inject(Localisation);
  private readonly reducteur = inject(REDUCTEUR_PHOTO);
  private readonly donnees = inject(DonneesEtudiant);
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
  protected readonly examen = signal(this.profil.profil().dateExamen ?? '');
  protected readonly style = signal<StyleApprentissage>(this.profil.profil().style);
  protected readonly styles: { valeur: StyleApprentissage; titre: string; detail: string }[] = [
    { valeur: 'visuel', titre: 'Visuel', detail: 'cartes, schémas · flashcards +10' },
    { valeur: 'texte', titre: 'Texte', detail: 'résumés à lire · résumés +10' },
  ];

  private readonly maintenant = this.horlogeApp.maintenant();
  /** Pas de date d'examen dans le passé. */
  protected readonly aujourdhui = `${this.maintenant.getFullYear()}-${deux(this.maintenant.getMonth() + 1)}-${deux(this.maintenant.getDate())}`;
  /** « J-3 » sous la date choisie. */
  protected readonly echeance = computed(() => {
    const date = this.examen();
    if (!estDate(date)) return null;
    const jours = joursJusqua(date, this.maintenant);
    return jours === null ? 'date passée ou à plus d’un an' : `J-${jours}`;
  });

  protected readonly rayon = RAYON_LIEU_M;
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
        detail: point ? `enregistré le ${dateCourte(point.le)} · ± ${Math.round(point.precisionM)} m` : 'non enregistré',
        enregistre: !!point,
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
      this.examen.set(p.dateExamen ?? '');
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
      dateExamen: this.examen() || null,
      style: this.style(),
    });
    this.enregistre.emit();
  }
}
