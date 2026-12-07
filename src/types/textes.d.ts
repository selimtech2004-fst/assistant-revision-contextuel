/** Sous-titres WebVTT importés comme texte (loader « text » d'angular.json) : les tests les relisent. */
declare module '*.vtt' {
  const texte: string;
  export default texte;
}
