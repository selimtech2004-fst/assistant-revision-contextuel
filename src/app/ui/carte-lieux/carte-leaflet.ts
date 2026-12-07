/**
 * La carte de « Mes lieux » dessinée par Leaflet, avec les tuiles d'OpenStreetMap (sans clé, attribution visible).
 * Chargé à la demande (import dynamique) : Leaflet ne pèse rien tant que Mon profil n'est pas ouvert.
 * Couleurs : classes CSS (carte-lieux.css), donc les variables du mode, jamais de couleur écrite ici.
 * La feuille de Leaflet (leaflet.css, à côté de index.html, gardée par le service worker) est ajoutée à la page au
 * premier affichage de la carte.
 */

import * as L from 'leaflet/dist/leaflet-src.esm.js';

import { OptionsCarte, PointCarte, VueCarte, ZOOM_LIEU } from './moteur-carte';

export const URL_TUILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">les contributeurs d’OpenStreetMap</a>';

/** Repère à trait (comme les icônes de l'application) avec la lettre du lieu. */
function repere(p: PointCarte): L.DivIcon {
  return L.divIcon({
    className: `repere-lieu repere-${p.lieu}`,
    html:
      '<svg width="34" height="44" viewBox="0 0 34 44" aria-hidden="true">' +
      '<path d="M17 42s14-14.2 14-25A14 14 0 0 0 3 17c0 10.8 14 25 14 25z"/></svg>' +
      `<span class="repere-lettre" aria-hidden="true">${p.lettre}</span>`,
    iconSize: [34, 44],
    iconAnchor: [17, 42],
  });
}

let feuille: Promise<void> | null = null;

/** Ajoute leaflet.css à la page (une fois) ; la carte attend qu'elle soit lue, 4 s au plus. */
function chargerFeuille(): Promise<void> {
  feuille ??= new Promise<void>((resolve) => {
    const lien = document.createElement('link');
    lien.rel = 'stylesheet';
    lien.href = 'leaflet.css';
    lien.onload = lien.onerror = () => resolve();
    setTimeout(resolve, 4000);
    document.head.appendChild(lien);
  });
  return feuille;
}

export async function creerCarteLeaflet(element: HTMLElement, options: OptionsCarte): Promise<VueCarte> {
  await chargerFeuille();
  const animations = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches && !element.closest('[data-economie]');
  const carte = L.map(element, {
    center: [options.centre.latitude, options.centre.longitude],
    zoom: options.zoom,
    keyboard: true,
    zoomAnimation: animations,
    fadeAnimation: animations,
    markerZoomAnimation: animations,
  });
  carte.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
  const tuiles = L.tileLayer(URL_TUILES, { maxZoom: 19, attribution: ATTRIBUTION, crossOrigin: true });
  tuiles.on('tileerror', () => options.surTuiles(false));
  tuiles.on('tileload', () => options.surTuiles(true));
  tuiles.addTo(carte);
  carte.on('click', (e: L.LeafletMouseEvent) => options.surClic({ latitude: e.latlng.lat, longitude: e.latlng.lng }));

  const calque = L.layerGroup().addTo(carte);
  const limites = (points: readonly PointCarte[]) =>
    points.reduce<L.LatLngBounds | null>((b, p) => {
      const cercle = L.latLng(p.latitude, p.longitude).toBounds(p.rayonM * 2);
      return b ? b.extend(cercle) : cercle;
    }, null);

  return {
    afficher(points, ici) {
      calque.clearLayers();
      if (ici) {
        L.circle([ici.latitude, ici.longitude], { radius: Math.max(ici.precisionM, 1), className: 'precision-ici', interactive: false }).addTo(calque);
        L.circleMarker([ici.latitude, ici.longitude], { radius: 7, className: 'point-ici', interactive: false }).addTo(calque);
      }
      for (const p of points) {
        L.circle([p.latitude, p.longitude], { radius: p.rayonM, className: `rayon-lieu rayon-${p.lieu}`, interactive: false }).addTo(calque);
        const marqueur = L.marker([p.latitude, p.longitude], { icon: repere(p), draggable: true, title: p.nom, alt: p.nom, keyboard: true });
        marqueur.on('dragend', () => {
          const { lat, lng } = marqueur.getLatLng();
          options.surDeplacement(p.lieu, { latitude: lat, longitude: lng });
        });
        marqueur.addTo(calque);
      }
    },
    centrer(point, zoom = ZOOM_LIEU) {
      carte.setView([point.latitude, point.longitude], zoom);
    },
    cadrer(points) {
      const b = limites(points);
      if (b) carte.fitBounds(b, { padding: [24, 24], maxZoom: ZOOM_LIEU });
    },
    centre() {
      const c = carte.getCenter();
      return { latitude: c.lat, longitude: c.lng };
    },
    ajuster() {
      carte.invalidateSize();
    },
    detruire() {
      carte.remove();
    },
  };
}
