/** Contenus des 5 matières tels que l'application les lit (public/data/contenus), par chemin relatif à data/contenus/. */

import activitesIp from '../../public/data/contenus/activites.json';
import annalesIp from '../../public/data/contenus/annales.json';
import flashcardsIp from '../../public/data/contenus/flashcards.json';
import matieres from '../../public/data/contenus/matieres.json';
import qcmIp from '../../public/data/contenus/qcm.json';
import resumesIp from '../../public/data/contenus/resumes.json';
import videosIp from '../../public/data/contenus/videos.json';
import activitesTg from '../../public/data/contenus/graphes/activites.json';
import annalesTg from '../../public/data/contenus/graphes/annales.json';
import flashcardsTg from '../../public/data/contenus/graphes/flashcards.json';
import qcmTg from '../../public/data/contenus/graphes/qcm.json';
import resumesTg from '../../public/data/contenus/graphes/resumes.json';
import videosTg from '../../public/data/contenus/graphes/videos.json';
import activitesMp from '../../public/data/contenus/probabilites/activites.json';
import annalesMp from '../../public/data/contenus/probabilites/annales.json';
import flashcardsMp from '../../public/data/contenus/probabilites/flashcards.json';
import qcmMp from '../../public/data/contenus/probabilites/qcm.json';
import resumesMp from '../../public/data/contenus/probabilites/resumes.json';
import videosMp from '../../public/data/contenus/probabilites/videos.json';
import activitesRx from '../../public/data/contenus/reseaux/activites.json';
import annalesRx from '../../public/data/contenus/reseaux/annales.json';
import flashcardsRx from '../../public/data/contenus/reseaux/flashcards.json';
import qcmRx from '../../public/data/contenus/reseaux/qcm.json';
import resumesRx from '../../public/data/contenus/reseaux/resumes.json';
import videosRx from '../../public/data/contenus/reseaux/videos.json';
import activitesTl from '../../public/data/contenus/test-logiciel/activites.json';
import annalesTl from '../../public/data/contenus/test-logiciel/annales.json';
import flashcardsTl from '../../public/data/contenus/test-logiciel/flashcards.json';
import qcmTl from '../../public/data/contenus/test-logiciel/qcm.json';
import resumesTl from '../../public/data/contenus/test-logiciel/resumes.json';
import videosTl from '../../public/data/contenus/test-logiciel/videos.json';

export const FICHIERS_CONTENUS: Readonly<Record<string, unknown>> = {
  'matieres.json': matieres,
  'activites.json': activitesIp,
  'annales.json': annalesIp,
  'flashcards.json': flashcardsIp,
  'qcm.json': qcmIp,
  'resumes.json': resumesIp,
  'videos.json': videosIp,
  'graphes/activites.json': activitesTg,
  'graphes/annales.json': annalesTg,
  'graphes/flashcards.json': flashcardsTg,
  'graphes/qcm.json': qcmTg,
  'graphes/resumes.json': resumesTg,
  'graphes/videos.json': videosTg,
  'probabilites/activites.json': activitesMp,
  'probabilites/annales.json': annalesMp,
  'probabilites/flashcards.json': flashcardsMp,
  'probabilites/qcm.json': qcmMp,
  'probabilites/resumes.json': resumesMp,
  'probabilites/videos.json': videosMp,
  'reseaux/activites.json': activitesRx,
  'reseaux/annales.json': annalesRx,
  'reseaux/flashcards.json': flashcardsRx,
  'reseaux/qcm.json': qcmRx,
  'reseaux/resumes.json': resumesRx,
  'reseaux/videos.json': videosRx,
  'test-logiciel/activites.json': activitesTl,
  'test-logiciel/annales.json': annalesTl,
  'test-logiciel/flashcards.json': flashcardsTl,
  'test-logiciel/qcm.json': qcmTl,
  'test-logiciel/resumes.json': resumesTl,
  'test-logiciel/videos.json': videosTl,
};
