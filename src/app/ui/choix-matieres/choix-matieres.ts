/**
 * Matières suivies et date d'examen de chacune : partagé par la création du profil (ouverture de /app) et
 * « Mon profil ». Chaque matière est un bouton à bascule (aria-pressed) ; une matière suivie reçoit un champ date
 * et son échéance (« J-3 »). Il en reste toujours au moins une : la dernière ne se retire pas.
 */

import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';

import { Matiere } from '../../modele';
import { estDate } from '../../context/sources/profil-etudiant';
import { joursJusqua } from '../../context/sources/releve-navigateur';
import { Icone } from '../icone/icone';
import { examenDe } from '../presentation';

/** « J-3 », « aujourd'hui », « demain » sous la date choisie. */
export function texteEcheance(date: string, maintenant: Date): string | null {
  if (!estDate(date)) return null;
  const jours = joursJusqua(date, maintenant);
  if (jours === null) return 'date passée ou à plus d’un an';
  return jours === 0 ? 'examen aujourd’hui' : jours === 1 ? 'examen demain · J-1' : `J-${jours}`;
}

@Component({
  selector: 'app-choix-matieres',
  imports: [Icone],
  templateUrl: './choix-matieres.html',
  styleUrl: './choix-matieres.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChoixMatieres {
  /** Matières proposées (matieres.json). */
  readonly liste = input.required<Matiere[]>();
  /** Matières suivies, dans l'ordre où l'étudiant les a cochées. */
  readonly matieres = model.required<string[]>();
  /** Date d'examen par matière suivie. */
  readonly examens = model.required<Record<string, string>>();
  readonly maintenant = input.required<Date>();

  protected readonly message = signal('');
  /** Pas de date d'examen dans le passé. */
  protected readonly aujourdhui = computed(() => {
    const d = this.maintenant();
    const deux = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
  });

  protected readonly lignes = computed(() => {
    const suivies = this.matieres();
    const examens = this.examens();
    return this.liste().map((m) => {
      const date = examens[m.id] ?? '';
      return {
        ...m,
        suivie: suivies.includes(m.id),
        date,
        echeance: date ? texteEcheance(date, this.maintenant()) : null,
        examenDe: examenDe(m.nom),
      };
    });
  });
  protected readonly resume = computed(() => {
    const n = this.matieres().length;
    return `${n} matière${n > 1 ? 's' : ''} suivie${n > 1 ? 's' : ''}`;
  });

  protected basculer(id: string): void {
    const suivies = this.matieres();
    if (suivies.includes(id)) {
      if (suivies.length === 1) {
        this.message.set('Gardez au moins une matière : cochez-en une autre avant de retirer celle-ci.');
        return;
      }
      this.matieres.set(suivies.filter((m) => m !== id));
      const { [id]: _retiree, ...reste } = this.examens();
      this.examens.set(reste);
    } else {
      this.matieres.set([...suivies, id]);
    }
    this.message.set('');
  }

  protected dater(id: string, date: string): void {
    const { [id]: _ancienne, ...reste } = this.examens();
    this.examens.set(estDate(date) ? { ...reste, [id]: date } : reste);
  }
}
