/** Leaflet 1.9 n'annonce pas sa version ESM dans son package.json : on l'importe par son chemin, avec les types de @types/leaflet. */
declare module 'leaflet/dist/leaflet-src.esm.js' {
  export * from 'leaflet';
}
