/** Outils de l'horloge simulée : les scénarios donnent l'heure en « HH:MM » ou « HH:MM:SS ». */

const FORMAT_HEURE = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

/** Secondes depuis minuit, ou NaN si l'heure est mal écrite. */
export function enSecondes(heure: string): number {
  const m = FORMAT_HEURE.exec(heure);
  if (!m) return Number.NaN;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] ?? 0);
}

export function estHeure(valeur: unknown): valeur is string {
  return typeof valeur === 'string' && FORMAT_HEURE.test(valeur);
}

/** « HH:MM:SS » à partir de secondes depuis minuit (repart à 00:00:00 après minuit). */
export function versHeure(secondes: number): string {
  const s = ((Math.floor(secondes) % 86400) + 86400) % 86400;
  const deux = (n: number) => String(n).padStart(2, '0');
  return `${deux(Math.floor(s / 3600))}:${deux(Math.floor((s % 3600) / 60))}:${deux(s % 60)}`;
}

/** Arrondi à deux décimales, pour des confiances lisibles (0,7 × 0,6 = 0,42). */
export function arrondir(x: number): number {
  return Math.round(x * 100) / 100;
}
