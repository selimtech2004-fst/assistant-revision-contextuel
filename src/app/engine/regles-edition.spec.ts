import s1Json from '../../../public/data/scenarios/scenario_s1_trajet.json';
import s2Json from '../../../public/data/scenarios/scenario_s2_bibliotheque.json';

import { R8, donneesCatalogue, donneesRegles } from '../../testing/fabriques';
import { FichierRegles, RegleEca, Scenario } from '../modele';
import {
  RefusRegles,
  ajouterRegle,
  analyserRegle,
  basculerRegle,
  explicationParDefaut,
  plageIds,
  prochainId,
  supprimerRegle,
  texteConditions,
  texteRegle,
  validerFichierRegles,
  validerRegle,
} from './regles-edition';
import { verifierScenario } from './verification';

const s1 = s1Json as unknown as Scenario;
const s2 = s2Json as unknown as Scenario;

const refus = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    expect(e).toBeInstanceOf(RefusRegles);
    return (e as Error).message;
  }
  throw new Error('Aucun refus');
};

describe('éditeur de règles : validation de rules.json', () => {
  it('accepte le rules.json publié, sans rien perdre', () => {
    const regles = donneesRegles();
    const valide = validerFichierRegles(regles);
    expect(valide.regles.map((r) => r.id)).toEqual(['R1', 'R1b', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7']);
    expect(valide.regles[0].sortie).toEqual(regles.regles[0].sortie);
    expect(valide.regles[0].confirmation).toEqual([{ variable: 'lieu', operateur: '=', valeur: 'bus' }]);
    expect(valide.regles[7].exclut).toEqual(['annales', 'qcm']);
    expect(valide.regles[7].conditions[0]).toEqual({ variable: 'heure', operateur: 'entre', valeur: '22:00-06:00' });
    expect(valide.bonusPreference).toEqual(regles.bonusPreference);
    // Même contenu, champ par champ.
    const trier = (x: unknown): unknown =>
      Array.isArray(x) ? x.map(trier) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).sort().map(([k, v]) => [k, trier(v)])) : x;
    expect(trier(valide)).toEqual(trier(regles));
  });

  it.each([
    ['pas un objet', () => 42, 'objet JSON'],
    ['sans règles', () => ({ ...donneesRegles(), regles: undefined }), '« regles » manquant'],
    ['seuil hors plage', () => ({ ...donneesRegles(), seuilConfiance: 3 }), 'seuilConfiance'],
    ['événement inconnu', () => modifier(0, { evenement: 'tremblement' }), 'Règle R1 : événement inconnu « tremblement »'],
    ['action inconnue', () => modifier(3, { action: 'voler' }), 'Règle R3 : action inconnue'],
    ['valeur impossible', () => modifier(7, { conditions: [{ variable: 'lieu', operateur: '=', valeur: 'lune' }] }), 'Règle R7, condition 1'],
    ['sans condition', () => modifier(4, { conditions: [] }), 'Règle R4 : au moins une condition'],
    [
      'plage horaire mal écrite',
      () => modifier(7, { conditions: [{ variable: 'heure', operateur: 'entre', valeur: '22h-6h' }] }),
      'Règle R7, condition 1 : plage « 22h-6h » mal écrite',
    ],
    [
      '« entre » hors de l’heure',
      () => modifier(7, { conditions: [{ variable: 'bruitDb', operateur: 'entre', valeur: '22:00-06:00' }] }),
      "« entre » ne s'emploie qu'avec l'heure",
    ],
    ['confirmation vide', () => modifier(0, { confirmation: [] }), 'Règle R1 (confirmation) : au moins une condition'],
    ['identifiant en double', () => modifier(1, { id: 'R1' }), 'Deux règles portent l\'identifiant R1'],
  ])('refuse un fichier %s, avec un message qui dit où', (_cas, fabriquer, message) => {
    expect(refus(() => validerFichierRegles(fabriquer()))).toContain(message);
  });

  it('une règle sans explication reçoit une phrase lisible pour « Pourquoi ? »', () => {
    expect(validerRegle({ ...R8, explication: '' }).explication).toBe('Lieu = bibliothèque et bruit ≤ 45 dB : affichage complet (deux colonnes).');
    expect(explicationParDefaut(R8)).toBe(R8.explication);
  });
});

function modifier(i: number, changement: Partial<Record<keyof RegleEca, unknown>>): unknown {
  const f = donneesRegles();
  (f.regles as unknown[])[i] = { ...f.regles[i], ...changement };
  return f;
}

describe('éditeur de règles : modifications et textes', () => {
  it('prochain identifiant, bascule, ajout et suppression sans toucher au fichier de départ', () => {
    const f = donneesRegles();
    expect(prochainId(f)).toBe('R8');
    const sansR1 = basculerRegle(f, 'R1');
    expect(sansR1.regles[0].active).toBe(false);
    expect(f.regles[0].active).toBe(true);
    const avecR8 = ajouterRegle(f, R8);
    expect(avecR8.regles.map((r) => r.id).at(-1)).toBe('R8');
    expect(prochainId(avecR8)).toBe('R9');
    expect(() => ajouterRegle(avecR8, R8)).toThrow('La règle R8 existe déjà.');
    expect(supprimerRegle(avecR8, 'R8').regles).toHaveLength(8);
  });

  it('textes du tableau et aperçu SI … ALORS …', () => {
    const [r1, r1b, r2] = donneesRegles().regles;
    const r7 = donneesRegles().regles.find((r) => r.id === 'R7')!;
    expect(texteConditions(r1)).toBe('vitesse > 15 km/h (30 s)');
    expect(texteConditions(r1b)).toBe('bruit ≥ 70 dB');
    expect(texteConditions(r2)).toBe('batterie < 20 % ∧ en charge = non');
    expect(texteConditions(r7)).toBe('heure entre 22:00 et 06:00 ∧ lieu = maison');
    expect(texteRegle(R8)).toBe('SI lieu = bibliothèque ET bruit ≤ 45 dB ALORS affichage complet (deux colonnes)');
    expect(texteRegle(r1)).toBe('SI vitesse > 15 km/h pendant 30 s ALORS mode transport');
    expect(texteRegle(r1b)).toBe('SI bruit ≥ 70 dB ALORS son coupé, activités visuelles');
  });

  it('plage d’identifiants : « R1–R7 » s’ils se suivent', () => {
    expect(plageIds(['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7'])).toBe('R1–R7');
    expect(plageIds(['R1', 'R1b', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7'])).toBe('R1–R7');
    expect(plageIds(['R2', 'R3', 'R4', 'R5', 'R6', 'R7'])).toBe('R2–R7');
    expect(plageIds(['R1', 'R3', 'R4'])).toBe('R1, R3, R4');
    expect(plageIds([])).toBe('aucune règle');
  });
});

describe('éditeur de règles : test sur un scénario', () => {
  const avecR8 = (): FichierRegles => ajouterRegle(donneesRegles(), R8);

  it('R8 sur S2 : déclenchée une fois à 14:00, aucun conflit ; S2 reste conforme (règle non prévue signalée à part)', () => {
    expect(analyserRegle(s2, avecR8(), donneesCatalogue(), 'R8')).toEqual({ declenchements: ['14:00'], conflits: [] });
    const bilan = verifierScenario(s2, avecR8(), donneesCatalogue(), { reglesNonPrevues: ['R8'] });
    expect(bilan.resume).toBe('1 / 1 états conformes');
    expect(bilan.resultats[0].nouvelles).toEqual(['R8']);
  });

  it('sans l’option, la même règle compte comme un écart (les attentes de S2 ne la prévoient pas)', () => {
    const bilan = verifierScenario(s2, avecR8(), donneesCatalogue());
    expect(bilan.resume).toBe('0 / 1 états conformes');
    expect(bilan.resultats[0].ecarts).toContainEqual({ champ: 'declenchees', attendu: [], obtenu: ['R8'] });
  });

  it('R8 sur S1 : jamais déclenchée (pas de bibliothèque), S1 reste à 8 / 8', () => {
    expect(analyserRegle(s1, avecR8(), donneesCatalogue(), 'R8').declenchements).toEqual([]);
    expect(verifierScenario(s1, avecR8(), donneesCatalogue(), { reglesNonPrevues: ['R8'] }).resume).toBe('8 / 8 états conformes');
  });

  it('une règle « affichage complet » dans le bus entre en conflit avec le mode transport', () => {
    const bus: RegleEca = { ...R8, id: 'R9', evenement: 'vitesse-mise-a-jour', conditions: [{ variable: 'vitesseKmh', operateur: '>', valeur: 15 }] };
    const f = ajouterRegle(donneesRegles(), bus);
    const analyse = analyserRegle(s1, f, donneesCatalogue(), 'R9');
    expect(analyse.declenchements).toEqual(['08:41']);
    expect(analyse.conflits).toEqual(['R1 (mode transport) à 08:42']);
  });

  it('R1 désactivée : S1 tombe à 4 / 8, les écarts disent pourquoi', () => {
    const bilan = verifierScenario(s1, basculerRegle(donneesRegles(), 'R1'), donneesCatalogue());
    expect(bilan.resume).toBe('4 / 8 états conformes');
    expect(bilan.resultats.filter((r) => r.visible && !r.conforme).map((r) => r.heure)).toEqual(['08:42:00', '08:45:00', '08:48:00', '08:50:00']);
    expect(bilan.resultats.find((r) => r.heure === '08:42:00')!.ecarts).toContainEqual({ champ: 'mode', attendu: 'transport', obtenu: 'standard' });
  });
});
