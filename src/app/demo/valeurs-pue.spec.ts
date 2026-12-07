import s1Json from '../../../public/data/scenarios/scenario_s1_trajet.json';
import s4Json from '../../../public/data/scenarios/scenario_s4_erreurs.json';

import { donneesCatalogue, donneesRegles } from '../../testing/fabriques';
import { Scenario } from '../modele';
import { rejouerScenario } from '../engine/verification';
import { regleMaintenueEnSortie } from './decision-resumee';
import { dimensionsContexte, pastilleEcran } from './valeurs-pue';

const s1 = s1Json as unknown as Scenario;
const regles = donneesRegles();
const pas = rejouerScenario(s1, regles, donneesCatalogue());
const etape = (heure: string) => pas.find((p) => p.echantillon.heure === heure)!.etape;
const ligne = (heure: string, precedente: string | null, libelle: string) =>
  dimensionsContexte(etape(heure).contexte, s1.appareil, precedente ? etape(precedente).contexte : null, 0.6)
    .flatMap((d) => d.lignes)
    .find((l) => l.libelle === libelle)!;

describe('cartes P / U / E de la console', () => {
  it('range les neuf valeurs en Plateforme, Utilisateur, Environnement', () => {
    const d = dimensionsContexte(etape('08:30:00').contexte, s1.appareil, null, 0.6);
    expect(d.map((x) => `${x.lettre} ${x.lignes.map((l) => `${l.libelle}=${l.valeur}`).join(', ')}`)).toEqual([
      'P Terminal=Smartphone, Batterie=22 %, Réseau=Wi-Fi',
      'U Temps disponible=30 min, Examen=J-3, Prochain cours=09:00',
      'E Lieu=Maison, Bruit=35 dB, Vitesse=0 km/h',
    ]);
    expect(d.flatMap((x) => x.lignes).some((l) => l.change)).toBe(false);
  });

  it('surligne ce qui a changé depuis l’état précédent de la frise', () => {
    expect(ligne('08:45:00', '08:42:00', 'Batterie')).toMatchObject({ valeur: '19 %', change: true, jauge: 19 });
    expect(ligne('08:45:00', '08:42:00', 'Lieu')).toMatchObject({ valeur: 'En transport', change: false });
  });

  it('tunnel : la vitesse est estimée depuis le dernier état fiable (27 km/h à 08:45)', () => {
    expect(ligne('08:48:00', '08:45:00', 'Vitesse')).toMatchObject({
      valeur: '≈ 27 km/h',
      source: expect.stringMatching(/^GPS muet · estimé \(08:45\) · confiance 0,\d\d$/),
    });
  });

  it('08:53 : lieu contradictoire, sous le seuil', () => {
    expect(ligne('08:53:00', '08:50:00', 'Lieu')).toMatchObject({
      valeur: 'Campus',
      faible: true,
      source: 'GPS « campus » ≠ Wi-Fi « maison » · confiance 0,42',
    });
  });

  it('S4 : micro refusé, puis réponse de l’étudiant', () => {
    const s4 = s4Json as unknown as Scenario;
    const p4 = rejouerScenario(s4, regles, donneesCatalogue());
    const bruit = (i: number) =>
      dimensionsContexte(p4[i].etape.contexte, s4.appareil, null, 0.6)[2].lignes.find((l) => l.libelle === 'Bruit')!;
    expect(bruit(2)).toMatchObject({ valeur: '— micro refusé', source: 'micro · aucune valeur, jamais estimée' });
    expect(bruit(4)).toMatchObject({ valeur: '45 dB', source: "réponse de l'étudiant · confiance 1,00" });
  });
});

describe('pastille du mode affiché sur le téléphone', () => {
  const pastille = (heure: string) => {
    const e = etape(heure);
    return pastilleEcran(e.configuration, regleMaintenueEnSortie(e, regles) !== null).texte;
  };

  it('suit la frise de S1', () => {
    expect(['08:30:00', '08:42:00', '08:45:00', '08:48:00', '08:50:00', '08:53:00', '08:58:00'].map(pastille)).toEqual([
      'Standard',
      'Transport',
      'Transport · éco proposé',
      'Transport · hors ligne',
      'Transport (maintenu)',
      'Affichage sûr',
      'Standard · fin de session',
    ]);
  });

  it('prend la couleur du mode', () => {
    expect(pastilleEcran(etape('08:42:00').configuration, false).ton).toBe('transport');
    expect(pastilleEcran(etape('08:53:00').configuration, false).ton).toBe('sur');
  });
});
