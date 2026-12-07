/**
 * Écran Vidéo (depuis Activités) : lecture, pause, recul de 10 s, position, vitesse (0,75× à 1,5×), sous-titres
 * WebVTT affichés par l'application, son. La position est gardée dans la base locale et la lecture reprend là.
 *
 * Adaptations (`adaptationVideo`) : son interdit (bruit ≥ 70 dB, bruit inconnu, contexte incertain, économie) →
 * muet et sous-titres, « Remettre le son » ; économie → avertissement et vidéo masquée jusqu'à « Regarder quand
 * même » ; réseau mobile → avertissement avec la taille, rien n'est chargé avant la lecture ; hors ligne → seules
 * les vidéos téléchargées (lues depuis la copie gardée). Sans fichier, ou fichier introuvable : « Vidéo à ajouter ».
 * Clavier : Espace ou K (lecture), ← → (5 s), C (sous-titres), M (son).
 */

import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { EtapeAssistant, Video } from '../../modele';
import { Telechargements, taille } from '../../donnees/telechargements';
import { Icone } from '../icone/icone';
import { interdictionAudio } from '../presentation';
import { PositionsVideo, reprise } from '../video/positions-video';
import { Replique, adaptationVideo, cheminVideo, lireVtt, repliqueA, texteDuree } from '../video/videos';

export const VITESSES = [0.75, 1, 1.25, 1.5] as const;
/** Pendant la lecture, la position est enregistrée toutes les 5 s au plus. */
const PAS_ENREGISTREMENT_S = 5;

/** « 0,75× » */
export const texteVitesse = (v: number) => `${String(v).replace('.', ',')}×`;

@Component({
  selector: 'app-ecran-video',
  imports: [Icone],
  templateUrl: './ecran-video.html',
  styleUrls: ['../feuille-commune.css', './ecran-video.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(keydown)': 'clavier($event)' },
})
export class EcranVideo {
  private readonly telechargements = inject(Telechargements);
  private readonly positions = inject(PositionsVideo);
  private readonly http = inject(HttpClient);

  readonly video = input.required<Video>();
  readonly etape = input.required<EtapeAssistant>();
  /** Papier Seyès et bristol (mode standard) ; le soir garde son fond sombre. */
  readonly papier = input(true);
  readonly fermer = output<void>();

  protected readonly vitesses = VITESSES;
  protected readonly texteVitesse = texteVitesse;
  protected readonly texteDuree = texteDuree;

  private readonly lecteur = viewChild<ElementRef<HTMLVideoElement>>('lecteur');

  protected readonly etat = computed(() => this.telechargements.etatVideo(this.video()));
  protected readonly adaptation = computed(() => {
    const e = this.etape();
    const reseau = e.contexte.valeurs.reseau;
    return adaptationVideo({
      interdictionSon: interdictionAudio(e),
      economie: e.configuration.economie,
      reseau: typeof reseau === 'string' ? reseau : null,
      horsLigne: e.configuration.horsLigne,
      telechargee: this.etat().disponible,
      octets: this.video().octets,
    });
  });

  /** Vidéo lue : copie gardée (URL locale) ou fichier du site. */
  protected readonly source = signal<string | null>(null);
  protected readonly affiche = signal<string | null>(null);
  private readonly repliques = signal<Replique[]>([]);
  protected readonly aDesSousTitres = computed(() => this.repliques().length > 0);
  /** Fichier décrit mais introuvable (pas encore déposé) : « Vidéo à ajouter ». */
  protected readonly introuvable = signal(false);
  protected readonly aAjouter = computed(() => !this.video().fichier || this.introuvable());
  protected readonly regarderQuandMeme = signal(false);
  protected readonly visible = computed(
    () => !this.aAjouter() && !this.adaptation().indisponible && (!this.adaptation().masquee || this.regarderQuandMeme()),
  );

  protected readonly enLecture = signal(false);
  protected readonly temps = signal(0);
  protected readonly duree = signal(0);
  protected readonly vitesse = signal<number>(1);
  /** Choix de l'étudiant ; null : les sous-titres suivent l'adaptation (affichés quand le son est coupé). */
  private readonly sousTitresChoisis = signal<boolean | null>(null);
  /** Raison de silence pour laquelle l'étudiant a remis le son ; une autre raison recoupe le son. */
  private readonly sonRemisPour = signal<string | null>(null);
  private readonly sonCoupeParEtudiant = signal(false);
  protected readonly sousTitres = computed(() => this.sousTitresChoisis() ?? this.adaptation().sousTitres);
  protected readonly muet = computed(() => {
    const a = this.adaptation();
    return (a.muet && this.sonRemisPour() !== a.raisonMuet) || this.sonCoupeParEtudiant();
  });
  protected readonly replique = computed(() => (this.sousTitres() ? repliqueA(this.repliques(), this.temps()) : null));
  protected readonly messageReprise = signal<string | null>(null);

  protected readonly entete = computed(() => {
    const v = this.video();
    const parties = ['VIDÉO', v.chapitre !== null ? `CH. ${v.chapitre}` : null, texteDuree(this.duree() || v.dureeS)];
    return parties.filter(Boolean).join(' · ');
  });
  protected readonly poids = computed(() => {
    const e = this.etat();
    if (e.disponible) return `téléchargée · ${taille(e.octets)}`;
    return this.video().octets ? taille(this.video().octets!) : null;
  });
  protected readonly cheminAttendu = computed(() => {
    const f = this.video().fichier;
    return f ? `public/data/${f}` : null;
  });

  private generation = 0;
  private urlsLocales: string[] = [];
  private dernierEnregistrement = 0;

  constructor() {
    // Vidéo choisie, ou téléchargée entre-temps : source, affiche et sous-titres relus.
    effect(() => {
      const v = this.video();
      const telechargee = this.etat().disponible;
      untracked(() => void this.preparer(v, telechargee));
    });
    // Son et vitesse appliqués au lecteur, aussi quand le contexte change pendant la lecture.
    effect(() => {
      const el = this.lecteur()?.nativeElement;
      const muet = this.muet();
      const vitesse = this.vitesse();
      if (el) {
        el.muted = muet;
        el.playbackRate = vitesse;
      }
    });
    // Hors ligne en cours de lecture (vidéo non téléchargée) : la lecture s'arrête, la position est gardée.
    effect(() => {
      if (!this.visible()) untracked(() => this.lecteur()?.nativeElement.pause());
    });
    void this.positions.charger();
    inject(DestroyRef).onDestroy(() => {
      this.enregistrer();
      this.liberer();
    });
  }

  protected basculer(): void {
    const el = this.lecteur()?.nativeElement;
    if (!el) return;
    if (el.paused) void el.play()?.catch(() => undefined);
    else el.pause();
  }

  protected reculer(): void {
    this.deplacer(-10);
  }

  protected aller(evenement: Event): void {
    const el = this.lecteur()?.nativeElement;
    if (!el) return;
    el.currentTime = Number((evenement.target as HTMLInputElement).value);
    this.temps.set(el.currentTime);
  }

  protected choisirVitesse(v: number): void {
    this.vitesse.set(v);
  }

  protected basculerSousTitres(): void {
    this.sousTitresChoisis.set(!this.sousTitres());
  }

  protected basculerSon(): void {
    if (this.muet()) {
      this.sonCoupeParEtudiant.set(false);
      this.sonRemisPour.set(this.adaptation().raisonMuet);
    } else {
      this.sonCoupeParEtudiant.set(true);
    }
  }

  protected recommencer(): void {
    const el = this.lecteur()?.nativeElement;
    if (el) el.currentTime = 0;
    this.temps.set(0);
    this.messageReprise.set(null);
  }

  protected metadonnees(): void {
    const el = this.lecteur()?.nativeElement;
    if (!el) return;
    if (Number.isFinite(el.duration) && el.duration > 0) this.duree.set(el.duration);
    const r = reprise(this.positions.positions()[this.video().id]);
    if (r !== null && el.currentTime < 1) {
      el.currentTime = r;
      this.temps.set(r);
      this.messageReprise.set(`Reprise à ${texteDuree(r)}, là où vous vous étiez arrêté.`);
    }
  }

  protected avance(): void {
    const el = this.lecteur()?.nativeElement;
    if (!el) return;
    this.temps.set(el.currentTime);
    if (Math.abs(el.currentTime - this.dernierEnregistrement) >= PAS_ENREGISTREMENT_S) this.enregistrer();
  }

  protected lecture(enCours: boolean): void {
    this.enLecture.set(enCours);
    if (!enCours) this.enregistrer();
  }

  protected finie(): void {
    this.enLecture.set(false);
    this.enregistrer();
    this.messageReprise.set(null);
  }

  /** Fichier introuvable ou illisible : « Vidéo à ajouter », sans message d'erreur. */
  protected erreur(): void {
    this.introuvable.set(true);
    this.enLecture.set(false);
  }

  protected clavier(e: KeyboardEvent): void {
    if (!this.visible() || e.ctrlKey || e.metaKey || e.altKey) return;
    const cible = e.target as HTMLElement | null;
    const surCurseur = cible instanceof HTMLInputElement;
    const surBouton = cible instanceof HTMLButtonElement;
    switch (e.key) {
      case ' ':
      case 'k':
      case 'K':
        if (surBouton && e.key === ' ') return;
        e.preventDefault();
        this.basculer();
        break;
      case 'ArrowLeft':
      case 'ArrowRight':
        if (surCurseur) return;
        e.preventDefault();
        this.deplacer(e.key === 'ArrowLeft' ? -5 : 5);
        break;
      case 'c':
      case 'C':
        if (this.aDesSousTitres()) this.basculerSousTitres();
        break;
      case 'm':
      case 'M':
        this.basculerSon();
        break;
    }
  }

  private deplacer(ecart: number): void {
    const el = this.lecteur()?.nativeElement;
    if (!el) return;
    const fin = Number.isFinite(el.duration) ? el.duration : this.duree();
    el.currentTime = Math.max(0, Math.min(fin || Infinity, el.currentTime + ecart));
    this.temps.set(el.currentTime);
  }

  private enregistrer(): void {
    const el = this.lecteur()?.nativeElement;
    const t = el ? el.currentTime : this.temps();
    if (!(t > 0)) return;
    this.dernierEnregistrement = t;
    const duree = el && Number.isFinite(el.duration) ? el.duration : this.duree() || this.video().dureeS;
    void this.positions.enregistrer(this.video().id, t, duree);
  }

  private async preparer(v: Video, telechargee: boolean): Promise<void> {
    const generation = ++this.generation;
    this.liberer();
    this.introuvable.set(false);
    this.messageReprise.set(null);
    this.temps.set(0);
    this.duree.set(v.dureeS);
    this.repliques.set([]);
    this.source.set(null);
    this.affiche.set(null);
    if (!v.fichier) return;
    const fichier = cheminVideo(v.fichier);
    const locale = telechargee ? await this.urlLocale(fichier) : null;
    if (generation !== this.generation) return;
    // ngsw-bypass : la vidéo vient du site, le service worker ne la garde pas (Téléchargements s'en charge).
    this.source.set(locale ?? `${fichier}?ngsw-bypass=1`);
    if (v.affiche) {
      const affiche = cheminVideo(v.affiche);
      const a = telechargee ? await this.urlLocale(affiche) : null;
      if (generation === this.generation) this.affiche.set(a ?? affiche);
    }
    if (v.sousTitres) {
      const repliques = lireVtt(await this.texte(cheminVideo(v.sousTitres), telechargee));
      if (generation === this.generation) this.repliques.set(repliques);
    }
  }

  private async urlLocale(url: string): Promise<string | null> {
    const copie = await this.telechargements.copie(url);
    if (!copie || typeof URL.createObjectURL !== 'function') return null;
    const locale = URL.createObjectURL(copie);
    this.urlsLocales.push(locale);
    return locale;
  }

  private async texte(url: string, telechargee: boolean): Promise<string> {
    const copie = telechargee ? await this.telechargements.copie(url) : null;
    if (copie) return copie.text();
    try {
      return await firstValueFrom(this.http.get(url, { responseType: 'text' }));
    } catch {
      return '';
    }
  }

  private liberer(): void {
    for (const u of this.urlsLocales) URL.revokeObjectURL?.(u);
    this.urlsLocales = [];
  }
}
