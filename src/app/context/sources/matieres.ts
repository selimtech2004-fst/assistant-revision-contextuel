/**
 * Matières suivies et matière en cours (fonctions pures).
 * La matière en cours est celle que l'étudiant a choisie dans Activités ; sinon celle dont l'examen est le plus
 * proche (R5 s'applique à son échéance, l'accueil le dit) ; sinon la première suivie.
 * Une matière indisponible (hors ligne, non téléchargée) est écartée tant qu'une autre matière suivie peut la remplacer.
 */

import { MATIERE_PAR_DEFAUT, Profil } from '../../modele';
import { joursJusqua } from './releve-navigateur';

export type RaisonMatiere = 'choisie' | 'examen-proche' | 'premiere';

export interface MatiereEnCours {
  id: string;
  raison: RaisonMatiere;
  /** Date de l'examen de cette matière (« AAAA-MM-JJ »), null sans date. */
  examen: string | null;
  /** Jours jusqu'à l'examen (0 : aujourd'hui), null sans date ou date passée. */
  jours: number | null;
  /** Matière qui aurait été en cours, écartée parce qu'indisponible ; null sinon. */
  remplace: string | null;
}

export interface ExamenAVenir {
  matiere: string;
  date: string;
  jours: number;
}

/** Examens à venir des matières suivies, le plus proche d'abord (une date passée est ignorée). */
export function examensAVenir(profil: Pick<Profil, 'matieres' | 'examens'>, maintenant: Date): ExamenAVenir[] {
  return profil.matieres
    .flatMap((matiere) => {
      const date = profil.examens[matiere];
      const jours = date ? joursJusqua(date, maintenant) : null;
      return date && jours !== null ? [{ matiere, date, jours }] : [];
    })
    .sort((a, b) => a.jours - b.jours || profil.matieres.indexOf(a.matiere) - profil.matieres.indexOf(b.matiere));
}

export function matiereEnCours(
  profil: Pick<Profil, 'matieres' | 'examens'>,
  choisie: string | null,
  maintenant: Date,
  indisponibles: ReadonlySet<string> = new Set(),
): MatiereEnCours {
  const choix = (matieres: readonly string[]): MatiereEnCours => {
    const avec = (id: string, raison: RaisonMatiere): MatiereEnCours => {
      const examen = profil.examens[id] ?? null;
      return { id, raison, examen, jours: examen ? joursJusqua(examen, maintenant) : null, remplace: null };
    };
    if (choisie && matieres.includes(choisie)) return avec(choisie, 'choisie');
    const proche = examensAVenir({ matieres: [...matieres], examens: profil.examens }, maintenant)[0];
    if (proche) return avec(proche.matiere, 'examen-proche');
    return avec(matieres[0] ?? MATIERE_PAR_DEFAUT, 'premiere');
  };
  const voulue = choix(profil.matieres);
  const restantes = profil.matieres.filter((m) => !indisponibles.has(m));
  if (!indisponibles.has(voulue.id) || restantes.length === 0) return voulue;
  return { ...choix(restantes), remplace: voulue.id };
}
