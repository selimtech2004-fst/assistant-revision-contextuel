import { TestBed } from '@angular/core/testing';

import { CLE_PROFIL, PROFIL_PAR_DEFAUT, ProfilEtudiant, estDate, validerProfil } from './profil-etudiant';
import { STOCKAGE, stockageMemoire } from './stockage';

describe('profil de l’étudiant (/app)', () => {
  const creer = (stockage = stockageMemoire()) => {
    TestBed.configureTestingModule({ providers: [{ provide: STOCKAGE, useValue: stockage }] });
    return TestBed.inject(ProfilEtudiant);
  };

  it('part du profil par défaut si rien n’est enregistré', () => {
    expect(creer().profil()).toEqual(PROFIL_PAR_DEFAUT);
  });

  it('enregistre dans le navigateur et relit au prochain lancement', () => {
    const stockage = stockageMemoire();
    creer(stockage).enregistrer({ prochainCours: '09:00', dateExamen: '2026-12-10', style: 'texte' });
    expect(JSON.parse(stockage.contenu.get(CLE_PROFIL)!)).toEqual({
      prochainCours: '09:00',
      dateExamen: '2026-12-10',
      style: 'texte',
    });
    TestBed.resetTestingModule();
    expect(creer(stockage).profil()).toEqual({ prochainCours: '09:00', dateExamen: '2026-12-10', style: 'texte' });
  });

  it('remplace ce qui est illisible par les valeurs par défaut', () => {
    expect(creer(stockageMemoire({ [CLE_PROFIL]: '{pas du json' })).profil()).toEqual(PROFIL_PAR_DEFAUT);
    expect(validerProfil({ prochainCours: '25:00', dateExamen: '2026-02-31', style: 'audio' })).toEqual(PROFIL_PAR_DEFAUT);
    expect(validerProfil({ prochainCours: '14:00:00', dateExamen: '2026-12-10', style: 'texte' })).toEqual({
      prochainCours: '14:00',
      dateExamen: '2026-12-10',
      style: 'texte',
    });
  });

  it('valide une date « AAAA-MM-JJ » réelle', () => {
    expect(estDate('2026-12-10')).toBe(true);
    expect(estDate('2026-02-29')).toBe(false);
    expect(estDate('10/12/2026')).toBe(false);
    expect(estDate(null)).toBe(false);
  });

  it('continue sans mémoire si le stockage est indisponible', () => {
    const profil = creer(null as never);
    profil.enregistrer({ prochainCours: '10:00', dateExamen: null, style: 'visuel' });
    expect(profil.profil().prochainCours).toBe('10:00');
  });
});
