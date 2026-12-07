/**
 * Téléchargements (/app, depuis Activités) : télécharger ou supprimer les contenus d'une matière pour réviser sans
 * réseau, avec la place qu'ils occupent. Informatique pervasive est livrée avec l'application. Hors ligne, rien ne
 * se télécharge : les matières déjà téléchargées restent proposées.
 * Les vidéos des matières suivies se téléchargent une à une, avec leur taille (vidéo, sous-titres, affiche).
 */

import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';

import { Matiere, Video } from '../../modele';
import { ChargeurDonnees } from '../../context/sources/chargeur-donnees';
import { MatiereCourante } from '../../context/sources/matiere-courante';
import { EtatMatiere, EtatVideo, Telechargements, taille } from '../../donnees/telechargements';
import { AdaptationService } from '../../engine/adaptation/adaptation.service';
import { Icone } from '../icone/icone';

export interface LigneTelechargement {
  matiere: Matiere;
  etat: EtatMatiere;
  /** « Livrée avec l'application », « Téléchargée le 07/12 à 08:42 · 48 ko », « Non téléchargée »… */
  statut: string;
  enCours: string | null;
  erreur: string | null;
}

/** « 2026-12-07T08:42:10 » → « 07/12 à 08:42 » */
export function dateTelechargement(le: string): string {
  return `${le.slice(8, 10)}/${le.slice(5, 7)} à ${le.slice(11, 16)}`;
}

export interface LigneVideoTelechargement {
  video: Video;
  matiere: Matiere;
  etat: EtatVideo;
  statut: string;
  enCours: string | null;
  erreur: string | null;
}

/** « Vidéo à ajouter », « Téléchargée le 07/12 à 08:42 · 2,1 Mo », « Non téléchargée · 2,1 Mo ». */
export function statutVideo(v: Video, e: EtatVideo): string {
  if (e.aAjouter) return 'Vidéo à ajouter';
  if (e.disponible) return `Téléchargée${e.le ? ` le ${dateTelechargement(e.le)}` : ''} · ${taille(e.octets)}`;
  const poids = v.octets ? ` · ${taille(v.octets)}` : '';
  if (e.presents > 0) return `Incomplète${poids}`;
  return `Non téléchargée${poids}`;
}

export function statutMatiere(e: EtatMatiere): string {
  if (e.incluse) return 'Livrée avec l’application · toujours disponible';
  if (e.disponible) return `Téléchargée${e.le ? ` le ${dateTelechargement(e.le)}` : ''} · ${taille(e.octets)}`;
  if (e.presents > 0) return `Incomplète : ${e.presents} fichier${e.presents > 1 ? 's' : ''} sur ${e.total}`;
  return `Non téléchargée · ${e.total} fichiers`;
}

@Component({
  selector: 'app-ecran-telechargements',
  imports: [Icone, NgTemplateOutlet],
  templateUrl: './ecran-telechargements.html',
  styleUrls: ['../feuille-commune.css', './ecran-telechargements.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranTelechargements {
  protected readonly telechargements = inject(Telechargements);
  private readonly matieres = inject(MatiereCourante);
  private readonly assistant = inject(AdaptationService);
  private readonly chargeur = inject(ChargeurDonnees);
  /** Vidéos de chaque matière suivie (videos.json), lues à l'ouverture. */
  private readonly videosLues = signal<{ matiere: Matiere; videos: Video[] }[]>([]);

  /** Papier Seyès et bristol (mode standard) ; le soir garde son fond sombre. */
  readonly papier = input(true);
  readonly fermer = output<void>();

  protected readonly horsLigne = computed(() => this.assistant.configuration()?.horsLigne ?? false);

  private readonly lignes = computed<LigneTelechargement[]>(() => {
    const p = this.telechargements.enCours();
    const erreur = this.telechargements.erreur();
    this.telechargements.fichiers();
    return this.matieres.liste().map((matiere) => {
      const etat = this.telechargements.etat(matiere);
      return {
        matiere,
        etat,
        statut: statutMatiere(etat),
        enCours: p?.matiere === matiere.id ? `Téléchargement… ${p.faits} / ${p.total}` : null,
        erreur: erreur?.matiere === matiere.id ? `Téléchargement impossible : ${erreur.message}` : null,
      };
    });
  });
  /** Matières suivies d'abord (dans l'ordre du profil), puis les autres. */
  protected readonly suivies = computed(() => {
    const ids = this.matieres.suivies().map((m) => m.id);
    return ids.flatMap((id) => this.lignes().filter((l) => l.matiere.id === id));
  });
  protected readonly autres = computed(() => {
    const ids = new Set(this.matieres.suivies().map((m) => m.id));
    return this.lignes().filter((l) => !ids.has(l.matiere.id));
  });

  protected readonly octets = computed(() => taille(this.telechargements.octets()));
  protected readonly resume = computed(() => {
    const m = this.lignes().filter((l) => !l.etat.incluse && l.etat.disponible).length;
    const v = this.videos().filter((l) => l.etat.disponible).length;
    if (m + v === 0) return 'Aucune matière ni vidéo téléchargée pour l’instant.';
    const parts = [
      m > 0 ? `${m} matière${m > 1 ? 's' : ''}` : null,
      v > 0 ? `${v} vidéo${v > 1 ? 's' : ''}` : null,
    ].filter((p) => p !== null);
    return `${parts.join(' et ')} téléchargée${m + v > 1 ? 's' : ''} pour réviser sans réseau.`;
  });
  protected readonly espaceNavigateur = computed(() => {
    const e = this.telechargements.espace();
    if (!e) return null;
    const quota = e.quota ? ` sur ${taille(e.quota)} permis` : '';
    return `Ce site occupe ${taille(e.utilise)} dans ce navigateur${quota} (base locale, application hors ligne, téléchargements).`;
  });
  protected readonly garde = computed(() => {
    if (!this.telechargements.persistant) {
      return 'Ce navigateur ne garde pas de fichiers pour ce site : les téléchargements disparaissent à la fermeture de la page.';
    }
    const p = this.telechargements.espace()?.persistant;
    return p === false ? 'S’il manque de place, le navigateur peut effacer les téléchargements : il suffira de les refaire.' : null;
  });

  protected readonly videos = computed<LigneVideoTelechargement[]>(() => {
    const p = this.telechargements.videoEnCours();
    const erreur = this.telechargements.erreurVideo();
    this.telechargements.fichiers();
    return this.videosLues().flatMap(({ matiere, videos }) =>
      videos.map((video) => {
        const etat = this.telechargements.etatVideo(video);
        return {
          video,
          matiere,
          etat,
          statut: statutVideo(video, etat),
          enCours: p?.video === video.id ? `Téléchargement… ${p.pourcent} %` : null,
          erreur: erreur?.video === video.id ? `Téléchargement impossible : ${erreur.message}` : null,
        };
      }),
    );
  });

  constructor() {
    effect(() => {
      const suivies = this.matieres.suivies();
      untracked(() => void this.lireVideos(suivies));
    });
  }

  protected telechargerVideo(v: Video): void {
    void this.telechargements.telechargerVideo(v);
  }

  protected supprimerVideo(v: Video): void {
    void this.telechargements.supprimerVideo(v);
  }

  private async lireVideos(suivies: readonly Matiere[]): Promise<void> {
    const lues = await Promise.all(
      suivies.map(async (matiere) => {
        const f = matiere.fichiers.videos;
        const catalogue = f ? await this.chargeur.videos(f).catch(() => null) : null;
        return { matiere, videos: catalogue?.videos ?? [] };
      }),
    );
    this.videosLues.set(lues.filter((x) => x.videos.length > 0));
  }

  protected telecharger(m: Matiere): void {
    void this.telechargements.telecharger(m);
  }

  protected supprimer(m: Matiere): void {
    void this.telechargements.supprimer(m);
  }
}
