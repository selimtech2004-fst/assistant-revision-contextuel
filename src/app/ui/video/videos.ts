/**
 * Vidéos (fonctions pures) : chemins sous data/videos/, durée « 1:02 », sous-titres WebVTT lus par l'application
 * (affichés par elle, aux couleurs du mode), et les adaptations du lecteur selon le contexte :
 *
 * - son interdit (bruit ≥ 70 dB, bruit inconnu, contexte incertain, économie) → muet et sous-titres affichés ;
 * - mode économie → avertissement, vidéo masquée jusqu'à « Regarder quand même » ;
 * - réseau mobile (4G), vidéo non téléchargée → avertissement avec sa taille, rien n'est chargé avant la lecture ;
 * - hors ligne → seules les vidéos téléchargées se lisent.
 */

import { taille } from '../../donnees/telechargements';

export { VIDEO_MAX_OCTETS, cheminVideo, fichiersDeVideo } from '../../donnees/telechargements';

export function typeVideo(fichier: string): string {
  return fichier.endsWith('.webm') ? 'video/webm' : 'video/mp4';
}

/** 62 → « 1:02 » ; 3725 → « 1:02:05 ». */
export function texteDuree(secondes: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(secondes) ? secondes : 0));
  const deux = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${deux(m)}:${deux(s % 60)}` : `${m}:${deux(s % 60)}`;
}

export interface Replique {
  debut: number;
  fin: number;
  texte: string;
}

/** « 00:01:02.500 » ou « 01:02.500 » → 62,5 s ; NaN si illisible. */
function secondes(horodatage: string): number {
  const m = /^(?:(\d+):)?(\d{2}):(\d{2})[.,](\d{3})$/.exec(horodatage.trim());
  if (!m) return Number.NaN;
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
}

/**
 * Lit un fichier WebVTT : un bloc par réplique (identifiant facultatif, ligne « début --> fin », texte).
 * Les balises (<v Hortense>, <i>…) sont retirées ; un bloc illisible est ignoré ; sans « WEBVTT » en tête : rien.
 */
export function lireVtt(texte: string): Replique[] {
  const lignes = texte.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  if (!lignes.startsWith('WEBVTT')) return [];
  return lignes
    .split(/\n{2,}/)
    .slice(1)
    .flatMap((bloc) => {
      const l = bloc.split('\n');
      const i = l.findIndex((x) => x.includes('-->'));
      if (i < 0) return [];
      const [a, b] = l[i].split('-->');
      const debut = secondes(a);
      const fin = secondes(b.trim().split(/\s+/)[0]);
      const phrase = l
        .slice(i + 1)
        .join('\n')
        .replace(/<[^>]+>/g, '')
        .trim();
      return Number.isFinite(debut) && Number.isFinite(fin) && fin > debut && phrase ? [{ debut, fin, texte: phrase }] : [];
    });
}

/** Réplique à l'écran au temps `t` ; null : aucune. */
export function repliqueA(repliques: readonly Replique[], t: number): string | null {
  return repliques.find((r) => t >= r.debut && t < r.fin)?.texte ?? null;
}

export interface EntreeAdaptationVideo {
  /** Raison pour laquelle le son est interdit maintenant (`interdictionAudio`), null : permis. */
  interdictionSon: string | null;
  economie: boolean;
  /** Réseau du contexte : « wifi », « 4g », « aucun », null si inconnu. */
  reseau: string | null;
  horsLigne: boolean;
  /** Une copie complète est gardée dans ce navigateur (écran Téléchargements). */
  telechargee: boolean;
  octets: number | null;
}

export interface AdaptationVideo {
  muet: boolean;
  sousTitres: boolean;
  /** « Son coupé : bruit trop fort (82 dB). Sous-titres affichés. » */
  raisonMuet: string | null;
  avertissements: string[];
  /** Économie : le lecteur n'apparaît qu'après « Regarder quand même ». */
  masquee: boolean;
  /** Hors ligne et non téléchargée : la vidéo ne peut pas être lue. */
  indisponible: string | null;
  /** Rien n'est chargé avant la lecture sur réseau mobile. */
  prechargement: 'none' | 'metadata';
}

export function adaptationVideo(e: EntreeAdaptationVideo): AdaptationVideo {
  const avertissements: string[] = [];
  if (e.economie) {
    avertissements.push('Mode économie : une vidéo sollicite l’écran et le processeur. Préférez les flashcards, ou regardez-la en muet.');
  }
  const mobile = e.reseau === '4g' && !e.telechargee && !e.horsLigne;
  if (mobile) {
    const poids = e.octets ? `cette vidéo pèse ${taille(e.octets)}` : 'cette vidéo consomme vos données';
    avertissements.push(`Réseau mobile : ${poids}. Téléchargez-la en Wi-Fi pour la revoir sans réseau.`);
  }
  const muet = e.interdictionSon !== null;
  return {
    muet,
    sousTitres: muet,
    raisonMuet: muet ? `Son coupé : ${e.interdictionSon}. Sous-titres affichés.` : null,
    avertissements,
    masquee: e.economie,
    indisponible:
      e.horsLigne && !e.telechargee
        ? 'Indisponible sans réseau : téléchargez cette vidéo (Activités, Téléchargements) dès que vous aurez du réseau.'
        : null,
    prechargement: mobile ? 'none' : 'metadata',
  };
}
