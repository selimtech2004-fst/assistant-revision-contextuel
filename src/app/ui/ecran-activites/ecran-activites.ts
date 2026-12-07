/**
 * Activités : tout le catalogue de la matière en cours dans son ordre (l'accueil, lui, suit le classement du contexte),
 * chacune avec sa durée et, si le moteur l'exclut maintenant, la raison. Et « Mes flashcards » : les cartes de
 * l'étudiant. Dans /app, le choix de la matière : une autre matière suivie, ou retour à l'examen le plus proche.
 * Les vidéos de la matière (videos.json) : hors ligne, seules les vidéos téléchargées s'ouvrent.
 */

import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { CatalogueActivites, EtapeAssistant, Video } from '../../modele';
import { Telechargements } from '../../donnees/telechargements';
import { ContenusRevision } from '../contenus-revision';
import { ContexteLateral } from '../contexte-lateral/contexte-lateral';
import { Icone } from '../icone/icone';
import { MatieresEcran, activitesEcran } from '../presentation';
import { SuiviRevision } from '../suivi/suivi-revision';
import { PositionsVideo, reprise } from '../video/positions-video';
import { texteDuree } from '../video/videos';

export interface LigneVideo {
  video: Video;
  /** « ch. 8 · 1:00 · téléchargée · reprendre à 0:42 », « Vidéo à ajouter »… */
  detail: string;
  /** Hors ligne et non téléchargée : affichée, mais ne s'ouvre pas. */
  indisponible: boolean;
}

@Component({
  selector: 'app-ecran-activites',
  imports: [Icone, ContexteLateral],
  templateUrl: './ecran-activites.html',
  styleUrls: ['../feuille-commune.css', './ecran-activites.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EcranActivites {
  private readonly suivi = inject(SuiviRevision);
  private readonly contenus = inject(ContenusRevision);
  private readonly telechargementsFichiers = inject(Telechargements);
  private readonly positions = inject(PositionsVideo);

  readonly etape = input.required<EtapeAssistant>();
  readonly catalogue = input<CatalogueActivites | null>(null);
  readonly papier = input(true);
  /** Matières suivies (/app) ; null dans /demo : pas de choix de matière. */
  readonly matieres = input<MatieresEcran | null>(null);
  /** Une matière choisie ; null : revenir à l'examen le plus proche. */
  readonly choisirMatiere = output<string | null>();
  readonly commencer = output<string>();
  readonly mesCartes = output<void>();
  /** /app : écran Téléchargements (matières gardées pour réviser sans réseau). */
  readonly telechargements = output<void>();
  readonly video = output<Video>();
  readonly fermer = output<void>();

  /** Ordre du catalogue ; durée, détail et exclusion d'après la décision en cours. */
  protected readonly activites = computed(() => {
    const classement = activitesEcran(this.etape(), this.catalogue()).classement;
    const recommandee = this.etape().configuration.activiteRecommandee;
    return (this.catalogue()?.activites ?? []).flatMap((a) => {
      const affichee = classement.find((x) => x.id === a.id);
      return affichee ? [{ ...affichee, recommandee: a.id === recommandee }] : [];
    });
  });
  protected readonly nombreCartes = computed(() => this.suivi.mesCartes().length);

  protected readonly videos = computed<LigneVideo[]>(() => {
    const horsLigne = this.etape().configuration.horsLigne;
    const positions = this.positions.positions();
    return (this.contenus.videos()?.videos ?? []).map((video) => {
      const etat = this.telechargementsFichiers.etatVideo(video);
      const p = positions[video.id];
      const r = reprise(p);
      const parties = [
        video.chapitre !== null ? `ch. ${video.chapitre}` : null,
        texteDuree(p?.dureeS || video.dureeS),
        etat.aAjouter ? 'Vidéo à ajouter' : null,
        etat.disponible ? 'téléchargée' : null,
        r !== null ? `reprendre à ${texteDuree(r)}` : p?.vue ? 'vue en entier' : null,
        horsLigne && !etat.disponible && !etat.aAjouter ? 'indisponible sans réseau' : null,
      ];
      return {
        video,
        detail: parties.filter(Boolean).join(' · '),
        indisponible: horsLigne && !etat.disponible && !etat.aAjouter,
      };
    });
  });

  constructor() {
    void this.suivi.charger().catch(() => undefined);
    this.contenus.chargerVideos();
    void this.positions.charger();
  }
}
