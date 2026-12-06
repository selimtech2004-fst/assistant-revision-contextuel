import { TestBed } from '@angular/core/testing';

import { MoteurMemoire } from '../../donnees/moteur';
import { ANCIENNES_CLES, ID_PROFIL } from '../../donnees/initialisation';
import { fournirDepot } from '../../../testing/depot';
import { PROFIL_PAR_DEFAUT, ProfilEtudiant, estDate, estPhoto, validerProfil } from './profil-etudiant';
import { STOCKAGE, stockageMemoire } from './stockage';

const PHOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

describe('profil de l’étudiant (/app)', () => {
  const creer = (moteur = new MoteurMemoire(), stockage = stockageMemoire()) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [fournirDepot(moteur), { provide: STOCKAGE, useValue: stockage }] });
    return TestBed.inject(ProfilEtudiant);
  };

  it('premier lancement : profil par défaut, et aucun profil n’existe', async () => {
    const profil = creer();
    expect(await profil.charger()).toEqual(PROFIL_PAR_DEFAUT);
    expect(profil.existe()).toBe(false);
  });

  it('enregistre dans la base locale et relit au prochain lancement', async () => {
    const moteur = new MoteurMemoire();
    const premier = creer(moteur);
    await premier.charger();
    await premier.enregistrer({ nom: '  Selim  ', photo: PHOTO, prochainCours: '09:00', matieres: ['pervasive'], examens: { pervasive: '2026-12-10' }, style: 'texte' });
    expect(premier.existe()).toBe(true);
    expect(await moteur.lire('profils', ID_PROFIL)).toEqual({
      id: ID_PROFIL,
      nom: 'Selim',
      photo: PHOTO,
      prochainCours: '09:00',
      matieres: ['pervasive'],
      examens: { pervasive: '2026-12-10' },
      style: 'texte',
    });

    const suivant = creer(moteur);
    await suivant.charger();
    expect(suivant.existe()).toBe(true);
    expect(suivant.profil()).toEqual({ nom: 'Selim', photo: PHOTO, prochainCours: '09:00', matieres: ['pervasive'], examens: { pervasive: '2026-12-10' }, style: 'texte' });
  });

  it('reprend une seule fois le profil de l’ancienne version (localStorage)', async () => {
    const stockage = stockageMemoire({
      [ANCIENNES_CLES.profil]: JSON.stringify({ prochainCours: '10:00', dateExamen: '2026-12-10', style: 'texte' }),
    });
    const profil = creer(new MoteurMemoire(), stockage);
    await profil.charger();
    expect(profil.existe()).toBe(true);
    expect(profil.profil()).toEqual({ nom: '', photo: null, prochainCours: '10:00', matieres: ['pervasive'], examens: { pervasive: '2026-12-10' }, style: 'texte' });
  });

  it('remplace ce qui est illisible par les valeurs par défaut', () => {
    expect(validerProfil('{pas du json')).toEqual(PROFIL_PAR_DEFAUT);
    expect(validerProfil({ nom: 42, photo: 'http://ailleurs/photo.jpg', prochainCours: '25:00', matieres: ['pervasive'], examens: { pervasive: '2026-02-31' }, style: 'audio' })).toEqual(
      PROFIL_PAR_DEFAUT,
    );
    expect(validerProfil({ nom: 'Nyhel', prochainCours: '14:00:00', matieres: ['pervasive'], examens: { pervasive: '2026-12-10' }, style: 'texte' })).toEqual({
      nom: 'Nyhel',
      photo: null,
      prochainCours: '14:00',
      matieres: ['pervasive'],
      examens: { pervasive: '2026-12-10' },
      style: 'texte',
    });
  });

  it('matières : sans doublon ni identifiant invalide, au moins une ; une date seulement pour une matière suivie', () => {
    const p = validerProfil({
      matieres: ['reseaux', 'Réseaux !', 'reseaux', 42, 'graphes'],
      examens: { reseaux: '2026-12-09', graphes: '2026-02-30', pervasive: '2026-12-10' },
    });
    expect(p.matieres).toEqual(['reseaux', 'graphes']);
    expect(p.examens).toEqual({ reseaux: '2026-12-09' });
    expect(validerProfil({ matieres: [] }).matieres).toEqual(['pervasive']);
    expect(validerProfil({ matieres: 'reseaux' }).matieres).toEqual(['pervasive']);
  });

  it('profil d’avant les matières : la date d’examen devient celle d’Informatique pervasive', () => {
    expect(validerProfil({ nom: 'Selim', dateExamen: '2026-12-10' })).toMatchObject({ matieres: ['pervasive'], examens: { pervasive: '2026-12-10' } });
    // Une date déjà donnée par matière l'emporte.
    expect(validerProfil({ matieres: ['pervasive'], examens: { pervasive: '2026-12-12' }, dateExamen: '2026-12-10' }).examens).toEqual({
      pervasive: '2026-12-12',
    });
    expect(validerProfil({ matieres: ['reseaux'], dateExamen: '2026-12-10' }).examens).toEqual({});
  });

  it('coupe un nom trop long et refuse une photo qui n’est pas une image encodée', () => {
    expect(validerProfil({ nom: 'x'.repeat(60) }).nom).toHaveLength(40);
    expect(estPhoto(PHOTO)).toBe(true);
    expect(estPhoto('data:text/html;base64,PHNjcmlwdD4=')).toBe(false);
    expect(estPhoto(`data:image/jpeg;base64,${'A'.repeat(400_000)}`)).toBe(false);
  });

  it('valide une date « AAAA-MM-JJ » réelle', () => {
    expect(estDate('2026-12-10')).toBe(true);
    expect(estDate('2026-02-29')).toBe(false);
    expect(estDate('10/12/2026')).toBe(false);
    expect(estDate(null)).toBe(false);
  });

  it('le profil est à jour aussitôt, avant la fin de l’écriture', () => {
    const profil = creer();
    void profil.enregistrer({ nom: 'Selim', photo: null, prochainCours: '10:00', matieres: ['pervasive'], examens: {}, style: 'visuel' });
    expect(profil.profil().prochainCours).toBe('10:00');
    expect(profil.existe()).toBe(true);
  });
});
