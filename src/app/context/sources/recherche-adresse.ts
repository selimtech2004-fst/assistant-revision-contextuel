/**
 * Recherche d'adresse de « Mes lieux » (Mon profil) : Nominatim, le service de recherche d'OpenStreetMap, sans clé.
 *
 * - Seul le texte saisi part, au clic sur « Chercher » (pas de recherche à chaque frappe) ; le lieu choisi, lui,
 *   reste dans ce navigateur.
 * - Règles d'usage de Nominatim : au plus une recherche par seconde (`ECART_MIN_MS`), attribution visible.
 * - Hors ligne ou service muet : un message, et « Utiliser ma position actuelle » reste possible.
 */

import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';

export const URL_NOMINATIM = 'https://nominatim.openstreetmap.org/search';

/** Nominatim demande au plus une requête par seconde. */
export const ECART_MIN_MS = 1000;
export const RESULTATS_MAX = 5;
export const RECHERCHE_MIN = 3;
export const RECHERCHE_MAX = 200;
const DELAI_MS = 8000;

export interface ResultatAdresse {
  /** « Faculté des Sciences de Tunis, Rue …, Tunis » */
  nom: string;
  latitude: number;
  longitude: number;
}

export type ReponseRecherche = { ok: true; resultats: ResultatAdresse[] } | { ok: false; message: string };

/** Garde les résultats lisibles d'une réponse de Nominatim (format jsonv2). */
export function lireResultats(brut: unknown): ResultatAdresse[] {
  if (!Array.isArray(brut)) return [];
  return brut.flatMap((r: unknown) => {
    if (typeof r !== 'object' || r === null) return [];
    const e = r as Record<string, unknown>;
    const latitude = Number(e['lat']);
    const longitude = Number(e['lon']);
    const nom = typeof e['display_name'] === 'string' ? e['display_name'].trim() : '';
    const valide =
      nom && Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
    return valide ? [{ nom, latitude, longitude }] : [];
  }).slice(0, RESULTATS_MAX);
}

export function messageRecherche(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 0) return 'Recherche impossible sans réseau : placez le lieu sur la carte plus tard, ou utilisez votre position actuelle.';
    if (e.status === 429) return 'Trop de recherches d’un coup : attendez quelques secondes, puis réessayez.';
    return `Le service de recherche ne répond pas (${e.status}) : réessayez plus tard.`;
  }
  if (e instanceof Error && e.name === 'TimeoutError') return 'Le service de recherche n’a pas répondu à temps : réessayez.';
  return 'Recherche impossible : réessayez plus tard.';
}

@Injectable({ providedIn: 'root' })
export class RechercheAdresse {
  private readonly http = inject(HttpClient);
  private derniere = 0;

  async chercher(texte: string): Promise<ReponseRecherche> {
    const q = texte.trim().slice(0, RECHERCHE_MAX);
    if (q.length < RECHERCHE_MIN) return { ok: false, message: `Tapez au moins ${RECHERCHE_MIN} caractères (rue, ville, nom du lieu).` };
    const attente = this.derniere + ECART_MIN_MS - Date.now();
    if (attente > 0) await new Promise((r) => setTimeout(r, attente));
    this.derniere = Date.now();
    try {
      const brut = await firstValueFrom(
        this.http
          .get<unknown>(URL_NOMINATIM, {
            params: { q, format: 'jsonv2', limit: String(RESULTATS_MAX), 'accept-language': 'fr' },
          })
          .pipe(timeout(DELAI_MS)),
      );
      const resultats = lireResultats(brut);
      return resultats.length
        ? { ok: true, resultats }
        : { ok: false, message: `Aucune adresse trouvée pour « ${q} » : essayez avec la ville, ou placez le lieu sur la carte.` };
    } catch (e) {
      return { ok: false, message: messageRecherche(e) };
    }
  }
}
