import { TestBed } from '@angular/core/testing';

import resumesJson from '../../../../public/data/contenus/resumes.json';

import { FausseSynthese } from '../../../testing/fausse-synthese';
import { Resume } from '../../modele';
import { LecteurVocal, decouperPhrases, phrasesDuResume, texteVitesse } from './lecteur-vocal';
import { SYNTHESE_VOCALE } from './synthese-vocale';

const resumes = resumesJson as unknown as Resume[];
const ch8 = resumes.find((r) => r.chapitre === 8)!;

describe('lecture à voix haute d’un résumé', () => {
  let synthese: FausseSynthese;
  let lecteur: LecteurVocal;

  beforeEach(() => {
    synthese = new FausseSynthese();
    TestBed.configureTestingModule({ providers: [LecteurVocal, { provide: SYNTHESE_VOCALE, useValue: synthese }] });
    lecteur = TestBed.inject(LecteurVocal);
    lecteur.charger(phrasesDuResume(ch8));
  });

  it('découpe le résumé : le titre, puis chaque phrase avec son paragraphe', () => {
    expect(decouperPhrases('Une phrase. Une autre ! Et la fin ? Oui…  Fin')).toEqual(['Une phrase.', 'Une autre !', 'Et la fin ?', 'Oui…', 'Fin']);
    const phrases = phrasesDuResume(ch8);
    expect(phrases[0]).toEqual({ texte: 'Chapitre 8, Le contexte et sa modélisation.', paragraphe: null });
    expect(phrases[1].paragraphe).toBe(0);
    expect(phrases.at(-1)!.paragraphe).toBe(2);
    expect(phrasesDuResume(resumes.find((r) => r.chapitre === 11)!)[0].texte).toBe(
      'Chapitre 11, Résumé express, adaptation dynamique.',
    );
    expect(texteVitesse(1.25)).toBe('1,25×');
  });

  it('lecture phrase après phrase, paragraphe surligné, puis « fin » ; relire repart du début', () => {
    lecteur.lire();
    expect(synthese.dites).toEqual([{ texte: 'Chapitre 8, Le contexte et sa modélisation.', vitesse: 1 }]);
    expect(lecteur.paragraphe()).toBeNull();
    synthese.terminer();
    expect(lecteur.index()).toBe(1);
    expect(lecteur.paragraphe()).toBe(0);
    while (lecteur.etat() === 'lecture') synthese.terminer();
    expect(lecteur.etat()).toBe('fin');
    expect(synthese.dites).toHaveLength(lecteur.total());
    lecteur.lire();
    expect(synthese.derniere).toBe('Chapitre 8, Le contexte et sa modélisation.');
  });

  it('pause puis reprise : la phrase interrompue est redite ; une fin en retard est ignorée', () => {
    lecteur.lire();
    synthese.terminer();
    const enRetard = synthese.finCourante!;
    lecteur.pause();
    expect(lecteur.etat()).toBe('pause');
    expect(lecteur.paragraphe()).toBe(0);
    enRetard();
    expect(lecteur.index()).toBe(1);
    lecteur.lire();
    expect(synthese.dites.map((d) => d.texte).slice(-2)).toEqual([synthese.dites[1].texte, synthese.dites[1].texte]);
  });

  it('vitesse : appliquée tout de suite à la phrase en cours, puis aux suivantes', () => {
    lecteur.lire();
    lecteur.changerVitesse(1.5);
    expect(synthese.dites.at(-1)).toEqual({ texte: 'Chapitre 8, Le contexte et sa modélisation.', vitesse: 1.5 });
    synthese.terminer();
    expect(synthese.dites.at(-1)!.vitesse).toBe(1.5);
    lecteur.pause();
    lecteur.changerVitesse(0.75);
    expect(synthese.dites).toHaveLength(3);
  });

  it('son interdit pendant la lecture : arrêt avec la raison ; voix en échec : pause avec un message', () => {
    lecteur.lire();
    lecteur.interrompre('bruit trop fort (82 dB)');
    expect(lecteur.etat()).toBe('pause');
    expect(lecteur.message()).toBe('Lecture arrêtée : bruit trop fort (82 dB).');
    lecteur.lire();
    expect(lecteur.message()).toBeNull();
    synthese.echouer('synthesis-failed');
    expect(lecteur.etat()).toBe('pause');
    expect(lecteur.message()).toBe("La voix du navigateur n'a pas pu lire (synthesis-failed).");
  });

  it('autre chapitre ou écran fermé : la voix se tait', () => {
    lecteur.lire();
    const avant = synthese.coupures;
    lecteur.charger(phrasesDuResume(resumes[1]));
    expect(synthese.coupures).toBe(avant + 1);
    expect(lecteur.etat()).toBe('arret');
    lecteur.lire();
    lecteur.ngOnDestroy();
    expect(synthese.coupures).toBe(avant + 2);
  });

  it('navigateur sans synthèse vocale : rien ne se lance', () => {
    synthese.dispo = false;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [LecteurVocal, { provide: SYNTHESE_VOCALE, useValue: synthese }] });
    const sans = TestBed.inject(LecteurVocal);
    sans.charger(phrasesDuResume(ch8));
    sans.lire();
    expect(sans.disponible).toBe(false);
    expect(sans.etat()).toBe('arret');
    expect(synthese.dites).toEqual([]);
  });
});
