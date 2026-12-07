import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ACCROCHE_APPLICATION, Logo, NOM_APPLICATION, PHRASE_APPLICATION } from './logo';

@Component({
  imports: [Logo],
  template: `
    <app-logo id="seul" [taille]="taille()" />
    <app-logo id="complet" [taille]="34" [mot]="true" />
    <app-logo id="decoratif" [taille]="44" [decoratif]="true" />
  `,
})
class Hote {
  readonly taille = signal(28);
}

describe('Logo SYNEL', () => {
  async function monter() {
    const fixture = TestBed.createComponent(Hote);
    fixture.detectChanges();
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    return { fixture, logo: (id: string) => page.querySelector<HTMLElement>(`#${id}`)! };
  }

  it('le nom et la phrase de présentation', () => {
    expect(NOM_APPLICATION).toBe('SYNEL');
    expect(PHRASE_APPLICATION).toBe('SYNEL · votre partenaire de révision qui s’adapte à votre journée.');
    expect(PHRASE_APPLICATION.endsWith(ACCROCHE_APPLICATION)).toBe(true);
  });

  it('symbole seul : une image nommée « SYNEL » ; avec le mot : le texte se lit ; décoratif : caché', async () => {
    const { logo } = await monter();
    expect(logo('seul').getAttribute('role')).toBe('img');
    expect(logo('seul').getAttribute('aria-label')).toBe('SYNEL');
    expect(logo('seul').textContent!.trim()).toBe('');

    expect(logo('complet').getAttribute('role')).toBeNull();
    expect(logo('complet').querySelector('.mot')!.textContent).toBe('SYNEL');

    expect(logo('decoratif').getAttribute('role')).toBeNull();
    expect(logo('decoratif').getAttribute('aria-hidden')).toBe('true');
    for (const id of ['seul', 'complet', 'decoratif']) expect(logo(id).querySelector('svg')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('jusqu’à 24 px, le symbole simplifié (une ligne Seyès au lieu de trois), à la taille demandée', async () => {
    const { fixture, logo } = await monter();
    expect(logo('seul').querySelectorAll('.lignes')).toHaveLength(3);
    expect(logo('seul').querySelector('svg')!.getAttribute('width')).toBe('28');
    fixture.componentInstance.taille.set(16);
    fixture.detectChanges();
    expect(logo('seul').querySelectorAll('.lignes')).toHaveLength(1);
    expect(logo('seul').querySelector('svg')!.getAttribute('width')).toBe('16');
  });

  it('un masque par logo : plusieurs logos dans la page ne se mélangent pas', async () => {
    const { logo } = await monter();
    const ids = ['seul', 'complet', 'decoratif'].map((id) => logo(id).querySelector('mask')!.id);
    expect(new Set(ids).size).toBe(3);
    for (const id of ['seul', 'complet', 'decoratif']) {
      const masque = logo(id).querySelector('mask')!.id;
      expect(logo(id).querySelector('g[mask]')!.getAttribute('mask')).toBe(`url(#${masque})`);
    }
  });
});
