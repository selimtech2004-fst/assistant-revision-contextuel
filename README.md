# Assistant de révision contextuel

[![Déploiement GitHub Pages](https://github.com/selimtech2004-fst/assistant-revision-contextuel/actions/workflows/deploiement-pages.yml/badge.svg)](https://github.com/selimtech2004-fst/assistant-revision-contextuel/actions/workflows/deploiement-pages.yml)

**Démo en ligne : https://selimtech2004-fst.github.io/assistant-revision-contextuel/**

- [Console de démonstration](https://selimtech2004-fst.github.io/assistant-revision-contextuel/demo) : scénarios S1 à S4, journal ECA, téléphone simulé.
- [Écran de l'étudiant seul](https://selimtech2004-fst.github.io/assistant-revision-contextuel/app) : branché sur votre navigateur (heure, réseau, batterie), lieu et bruit dans le panneau « Contexte ».

Projet du module IHM et informatique pervasive (M1, FST), sujet 27 : une interface de révision qui s'adapte au contexte (capteurs simulés, règles ECA dans `public/data/rules.json`, traitement 100 % local dans le navigateur).

## Lancer en local

```bash
npm install
npm start
```

Puis http://localhost:4200/demo et http://localhost:4200/app. Tests : `npx ng test --watch=false`.

## Déploiement

Chaque push sur `main` lance [`.github/workflows/deploiement-pages.yml`](.github/workflows/deploiement-pages.yml) : tests, build avec le base-href du dépôt, copie de `index.html` en `404.html` (rechargement direct de /app et /demo), mise en ligne sur GitHub Pages.
