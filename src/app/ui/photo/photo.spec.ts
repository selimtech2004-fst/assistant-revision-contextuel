import { TestBed } from '@angular/core/testing';

import { Avatar, initiales } from '../avatar/avatar';
import { FICHIER_PHOTO_MAX, PHOTO_MAX_CARACTERES, ReducteurPhoto, cadrageCarre, compresser, preparerPhoto } from './photo';

const fichier = (type: string, taille = 1000) => {
  const f = new File([new Uint8Array(1)], 'photo', { type });
  Object.defineProperty(f, 'size', { value: taille });
  return f;
};
const reducteur = (resultat: () => Promise<string | null>): ReducteurPhoto & { appels: number } => {
  const r = {
    appels: 0,
    reduire: () => {
      r.appels++;
      return resultat();
    },
  };
  return r;
};

describe('photo du profil : recadrée, réduite, compressée avant d’être gardée', () => {
  it('recadre au centre en carré (portrait et paysage)', () => {
    expect(cadrageCarre(3000, 4000)).toEqual({ x: 0, y: 500, cote: 3000 });
    expect(cadrageCarre(1920, 1080)).toEqual({ x: 420, y: 0, cote: 1080 });
    expect(cadrageCarre(200, 200)).toEqual({ x: 0, y: 0, cote: 200 });
  });

  it('baisse la qualité JPEG jusqu’à tenir dans la limite', () => {
    const qualites: number[] = [];
    const encoder = (q: number) => {
      qualites.push(q);
      return 'x'.repeat(Math.round(q * 100_000));
    };
    expect(compresser(encoder)?.length).toBe(75_000);
    expect(qualites).toEqual([0.85, 0.75]);
    expect(compresser(() => 'x'.repeat(PHOTO_MAX_CARACTERES + 1))).toBeNull();
  });

  it('une image est réduite ; le résultat est le data URL du réducteur', async () => {
    const r = reducteur(async () => 'data:image/jpeg;base64,AAAA');
    expect(await preparerPhoto(fichier('image/png'), r)).toEqual({ ok: true, photo: 'data:image/jpeg;base64,AAAA' });
  });

  it('refuse ce qui n’est pas une image, un fichier trop lourd, une image illisible ou trop détaillée', async () => {
    const r = reducteur(async () => 'data:image/jpeg;base64,AAAA');
    expect(await preparerPhoto(fichier('application/pdf'), r)).toEqual({ ok: false, erreur: 'pas-une-image' });
    expect(await preparerPhoto(fichier('image/jpeg', FICHIER_PHOTO_MAX + 1), r)).toEqual({ ok: false, erreur: 'fichier-trop-lourd' });
    expect(r.appels).toBe(0);
    expect(await preparerPhoto(fichier('image/heic'), reducteur(() => Promise.reject(new Error('décodage'))))).toEqual({ ok: false, erreur: 'illisible' });
    expect(await preparerPhoto(fichier(''), reducteur(() => Promise.reject(new Error('décodage'))))).toEqual({ ok: false, erreur: 'pas-une-image' });
    expect(await preparerPhoto(fichier('image/jpeg'), reducteur(async () => null))).toEqual({ ok: false, erreur: 'trop-detaillee' });
  });
});

describe('avatar', () => {
  it('initiales : deux mots au plus, en majuscules', () => {
    expect(initiales('Selim Louati')).toBe('SL');
    expect(initiales('  nyhel  ')).toBe('N');
    expect(initiales('Mohamed Selim Louati')).toBe('MS');
    expect(initiales('')).toBe('');
  });

  it('la photo, sinon les initiales, sinon l’icône ; décoratif pour les lecteurs d’écran', async () => {
    const fixture = TestBed.createComponent(Avatar);
    const el: HTMLElement = fixture.nativeElement;
    fixture.componentRef.setInput('nom', '');
    fixture.componentRef.setInput('photo', null);
    await fixture.whenStable();
    expect(el.querySelector('app-icone')).not.toBeNull();
    expect(el.getAttribute('aria-hidden')).toBe('true');
    fixture.componentRef.setInput('nom', 'Selim Louati');
    await fixture.whenStable();
    expect(el.querySelector('.initiales')?.textContent).toBe('SL');
    fixture.componentRef.setInput('photo', 'data:image/jpeg;base64,AAAA');
    await fixture.whenStable();
    expect(el.querySelector('img')?.getAttribute('src')).toBe('data:image/jpeg;base64,AAAA');
    expect(el.querySelector('img')?.getAttribute('alt')).toBe('');
  });
});
