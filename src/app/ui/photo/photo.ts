/**
 * Photo du profil, choisie depuis l'appareil : recadrée au centre en carré, réduite à 256 × 256 et compressée en
 * JPEG (qualité abaissée jusqu'à tenir en ~60 ko) avant d'être gardée dans la base locale. Rien n'est envoyé.
 * Le travail sur l'image (canvas) passe par REDUCTEUR_PHOTO, remplaçable dans les tests.
 */

import { InjectionToken } from '@angular/core';

export const COTE_PHOTO = 256;
/** Longueur maximale du data URL gardé (≈ 60 ko d'image). */
export const PHOTO_MAX_CARACTERES = 80_000;
/** Un fichier plus lourd est refusé avant même d'être lu. */
export const FICHIER_PHOTO_MAX = 20 * 1024 * 1024;
export const QUALITES_JPEG = [0.85, 0.75, 0.65, 0.5, 0.4] as const;

export type ErreurPhoto = 'pas-une-image' | 'fichier-trop-lourd' | 'illisible' | 'trop-detaillee';
export type ResultatPhoto = { ok: true; photo: string } | { ok: false; erreur: ErreurPhoto };

export const MESSAGES_PHOTO: Record<ErreurPhoto, string> = {
  'pas-une-image': 'Ce fichier n’est pas une image : choisissez une photo (JPEG, PNG, WebP, HEIC selon l’appareil).',
  'fichier-trop-lourd': 'Fichier trop lourd (plus de 20 Mo) : choisissez une autre photo.',
  illisible: 'Le navigateur n’arrive pas à lire cette image : essayez une photo JPEG ou PNG.',
  'trop-detaillee': 'Même compressée, cette photo reste trop lourde : essayez-en une plus simple.',
};

/** Carré central d'une image `largeur` × `hauteur` (le recadrage du portrait). */
export function cadrageCarre(largeur: number, hauteur: number): { x: number; y: number; cote: number } {
  const cote = Math.min(largeur, hauteur);
  return { x: Math.round((largeur - cote) / 2), y: Math.round((hauteur - cote) / 2), cote };
}

/** Première qualité JPEG dont le résultat tient dans la limite ; null si aucune. */
export function compresser(encoder: (qualite: number) => string, max = PHOTO_MAX_CARACTERES): string | null {
  for (const q of QUALITES_JPEG) {
    const donnees = encoder(q);
    if (donnees.length <= max) return donnees;
  }
  return null;
}

export interface ReducteurPhoto {
  /** Data URL JPEG de 256 × 256 au plus ; null si la photo reste trop lourde. Rejette si l'image est illisible. */
  reduire(fichier: Blob): Promise<string | null>;
}

/** Image décodée par le navigateur (orientation de l'appareil photo respectée). */
async function decoder(fichier: Blob): Promise<{ source: CanvasImageSource; largeur: number; hauteur: number; liberer(): void }> {
  if (typeof createImageBitmap === 'function') {
    const image = await createImageBitmap(fichier);
    return { source: image, largeur: image.width, hauteur: image.height, liberer: () => image.close() };
  }
  const url = URL.createObjectURL(fichier);
  const image = new Image();
  image.src = url;
  await image.decode();
  return { source: image, largeur: image.naturalWidth, hauteur: image.naturalHeight, liberer: () => URL.revokeObjectURL(url) };
}

export class ReducteurCanvas implements ReducteurPhoto {
  async reduire(fichier: Blob): Promise<string | null> {
    const image = await decoder(fichier);
    try {
      const { x, y, cote } = cadrageCarre(image.largeur, image.hauteur);
      const sortie = Math.min(COTE_PHOTO, cote);
      const canvas = document.createElement('canvas');
      canvas.width = sortie;
      canvas.height = sortie;
      const contexte = canvas.getContext('2d');
      if (!contexte) throw new Error('canvas indisponible');
      contexte.imageSmoothingQuality = 'high';
      // Fond blanc : une image PNG transparente ne devient pas noire en JPEG.
      contexte.fillStyle = '#ffffff';
      contexte.fillRect(0, 0, sortie, sortie);
      contexte.drawImage(image.source, x, y, cote, cote, 0, 0, sortie, sortie);
      return compresser((q) => canvas.toDataURL('image/jpeg', q));
    } finally {
      image.liberer();
    }
  }
}

export const REDUCTEUR_PHOTO = new InjectionToken<ReducteurPhoto>('réduction des photos', {
  providedIn: 'root',
  factory: () => new ReducteurCanvas(),
});

/** Vérifie le fichier choisi puis le réduit. */
export async function preparerPhoto(fichier: File, reducteur: ReducteurPhoto): Promise<ResultatPhoto> {
  if (fichier.type && !fichier.type.startsWith('image/')) return { ok: false, erreur: 'pas-une-image' };
  if (fichier.size > FICHIER_PHOTO_MAX) return { ok: false, erreur: 'fichier-trop-lourd' };
  try {
    const photo = await reducteur.reduire(fichier);
    return photo ? { ok: true, photo } : { ok: false, erreur: 'trop-detaillee' };
  } catch {
    return { ok: false, erreur: fichier.type ? 'illisible' : 'pas-une-image' };
  }
}
