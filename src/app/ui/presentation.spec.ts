import s1Json from '../../../public/data/scenarios/scenario_s1_trajet.json';
import s4Json from '../../../public/data/scenarios/scenario_s4_erreurs.json';

import { donneesCatalogue, donneesRegles } from '../../testing/fabriques';
import { rejouerScenario } from '../engine/verification';
import { EtapeAssistant, Scenario } from '../modele';
import {
  activitesEcran,
  confiance,
  interdictionAudio,
  ligneTransport,
  progression,
  pucesContexte,
  sousTitre,
  titreCourt,
} from './presentation';

describe('données d’affichage des écrans de l’étudiant', () => {
  const pas = rejouerScenario(s1Json as unknown as Scenario, donneesRegles(), donneesCatalogue(), {
    reponses: { economie: true },
  });
  const a = (heure: string): EtapeAssistant => pas.find((p) => p.echantillon.heure.startsWith(heure))!.etape;

  it('titres courts et sous-titres', () => {
    expect(titreCourt('QCM ciblé · points faibles')).toBe('QCM ciblé');
    expect(titreCourt('Annales 2025 — partie 1')).toBe('Annales 2025');
    expect(sousTitre('Flashcards · adaptation dynamique')).toBe('adaptation dynamique');
    expect(confiance(0.42)).toBe('0,42');
  });

  it('progression moyenne des chapitres : 57 %', () => {
    expect(progression(donneesCatalogue())).toBe(57);
    expect(progression(null)).toBe(0);
  });

  it('08:30 : puces Maison, 35 dB, Wi-Fi, 22 %', () => {
    expect(pucesContexte(a('08:30').contexte).map((p) => p.texte)).toEqual(['Maison', '35 dB', 'Wi-Fi', '22 %']);
    expect(pucesContexte(a('08:30').contexte)[0].icone).toBe('maison');
  });

  it('08:42 : ligne du mode transport et activités (recommandée, alternative, points)', () => {
    expect(ligneTransport(a('08:42').contexte)).toBe('BUS · 25 KM/H · 82 dB · 4G · 20 %');
    const x = activitesEcran(a('08:42'), donneesCatalogue());
    expect(x.recommandee?.titre).toBe('Flashcards · adaptation dynamique');
    expect(x.recommandee?.contenu).toBe('10 cartes');
    expect(x.recommandee?.detail).toBe('Ch. 11 · 10 cartes');
    expect(x.recommandee?.points).toBe('R1 +40 · R1b +20 · mobile +20');
    expect(x.alternative?.titreCourt).toBe('QCM rapide');
    expect(x.classement).toHaveLength(5);
    expect(x.autres.map((y) => y.id)).not.toContain(x.recommandee?.id);
  });

  it('son interdit (lecture à voix haute) : bruit fort, bruit inconnu, économie ; permis à la maison et dans la rue', () => {
    expect(interdictionAudio(a('08:30'))).toBeNull();
    expect(interdictionAudio(a('08:38'))).toBeNull();
    expect(interdictionAudio(a('08:42'))).toBe('bruit trop fort (82 dB)');
    const s4 = rejouerScenario(s4Json as unknown as Scenario, donneesRegles(), donneesCatalogue());
    expect(interdictionAudio(s4[2].etape)).toBe("bruit inconnu : pas d'audio par sécurité");
    expect(interdictionAudio(s4[4].etape)).toBeNull();
    // Économie acceptée à 08:45, au calme à 08:58 : l'audio reste masqué tant que R2 dure.
    expect(interdictionAudio(a('08:58'))).toBe('mode économie : audio masqué');
  });

  it('08:48 : les activités en ligne sont marquées « hors ligne » (hachurées)', () => {
    const x = activitesEcran(a('08:48'), donneesCatalogue());
    expect(x.classement.filter((y) => y.horsLigne).map((y) => y.id)).toEqual(['annales-2025', 'audio-ch8']);
    expect(x.classement.find((y) => y.id === 'audio-ch8')?.raisons).toContain('hors ligne');
  });
});
