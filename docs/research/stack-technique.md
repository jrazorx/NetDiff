# Stack technique de NetDiff : vérification au 2026-11-27

> Note du 2026-11-27 : depuis cette recherche, le glossaire appelle **change set** ce que ce document nomme **livraison** (L1, L2…), et **change sets connectés** les livraisons connectées.

Cette note vérifie la stack proposée pour NetDiff au regard du glossaire et des ADR 0001 à 0003, en particulier de l'ADR 0002 (confidentialité). Elle s'appuie sur des sources primaires : documentations officielles, dépôts, registre npm, spécifications W3C et MDN. Elle s'appuie aussi sur des mesures faites hors du dépôt, avec du COBOL et des données synthétiques ([annexe B](#annexe-b-protocole-des-mesures)).

Les versions citées ont été relevées le 2026-11-27 dans le registre npm (`npm view`) et sur l'API GitHub ([annexe A](#annexe-a-versions-relevées-le-2026-11-27)).

## Sommaire

- [Verdicts](#verdicts)
- [Points à trancher](#points-à-trancher)
- [1. Langage](#1-langage)
- [2. Framework d'interface](#2-framework-dinterface)
- [3. Fichier unique, `file://` et Web Worker](#3-fichier-unique-file-et-web-worker)
- [4. CSP dans une balise `<meta>`](#4-csp-dans-une-balise-meta)
- [5. Coloration syntaxique COBOL](#5-coloration-syntaxique-cobol)
- [6. Tests](#6-tests)
- [7. Déploiement](#7-déploiement)
- [Annexe A. Versions relevées le 2026-11-27](#annexe-a-versions-relevées-le-2026-11-27)
- [Annexe B. Protocole des mesures](#annexe-b-protocole-des-mesures)

---

## Verdicts

| Élément proposé | Verdict | Raison principale |
|---|---|---|
| TypeScript | **Confirmé, en version 6.0.x, pas 7.0** | `svelte-check` 4.7.8 exige `typescript` `^5 \|\| ^6` ([npm](https://www.npmjs.com/package/svelte-check)). TypeScript 7.0 n'a pas encore d'API programmatique, et l'équipe TypeScript conseille de rester en 6.0 pour Svelte ([annonce TS 7.0](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/)). |
| Vite | **Confirmé (8.4.0)** | Ajouter `build.modulePreload.polyfill: false`, pour qu'aucun `fetch()` ne figure dans le bundle ([§3.1](#31-vite-plugin-singlefile)). |
| Svelte 5 | **Confirmé, sous conditions** | Plus petit que React (21 Ko gzip contre 69 Ko), sans violation CSP et compatible Trusted Types. Le compilateur rejette la syntaxe Svelte 4 en mode runes. Il faut en revanche ne pas rendre réactif chaque jeton du diff : 528 Mo de tas en rendu naïf, contre 34 Mo en rendu hybride ([§2](#2-framework-dinterface)). |
| Calcul en TypeScript pur, indépendant de l'interface | **Confirmé, et exécuté dans un Web Worker inline** | Une chaîne de 19 diffs sur 50 000 lignes prend de 0,8 à 6 s selon l'implémentation. Un Worker en URL `blob:` fonctionne en `file://` et hérite de la CSP ([§3.3](#33-web-worker)). |
| `vite-plugin-singlefile` | **Confirmé (2.3.4)** | Maintenu, compatible Vite 8 et MIT. Il ne sert qu'au build et n'a qu'une dépendance, `picomatch` ([§3.1](#31-vite-plugin-singlefile)). |
| Vitest + fast-check | **Confirmé** (Vitest 5.1.2, fast-check 4.11.0, `@fast-check/vitest` 0.6.0) | Ajouter un projet en *browser mode* pour le module d'affichage ([§6](#6-tests)). |
| Playwright | **Confirmé (1.65.1)** | Lancer les parcours sur Edge et Chrome (`channel`). Le test « aucune requête » doit combiner plusieurs signaux, car l'événement `request` ne voit pas tout ([§6.4](#64-vérifier-quil-ny-a-aucune-requête-réseau)). |
| GitHub Actions vers Pages | **Confirmé** : `upload-pages-artifact` v5 et `deploy-pages` v5 | Le *starter workflow* officiel cite des versions périmées. Épingler les actions par SHA et publier aussi le fichier en Release, avec une attestation ([§7](#7-déploiement)). |
| *Ajouts* | CSP générée par un petit script maison après le build | Plutôt qu'un plugin ([§4.3](#43-générer-les-hashes-au-build)). |
| | Analyseur lexical COBOL maison | Aucune librairie ne couvre la v1 ([§5](#5-coloration-syntaxique-cobol)). |
| | `content-visibility: auto` et `hidden="until-found"` | « Tout déplier » sans virtualisation, avec un Ctrl+F qui continue de fonctionner ([§2.4](#24-verdict-et-règles-dimplémentation)). |
| | Trusted Types | Défense en profondeur ([§4.6](#46-csp-à-adopter)). |

Aucune de ces conclusions ne contredit les ADR 0001 à 0003. Un point touche l'ADR 0002 : un lien de téléchargement placé dans l'application ferait une requête vers github.io au clic ([§7.2](#72-rendre-le-même-fichier-téléchargeable)).

## Points à trancher

1. **Volumes réels.** Le pire cas de l'énoncé (20 sources × 10 livraisons × 2 états × 50 000 lignes) représente environ 1,6 Go de texte, à 80 caractères par ligne. Un onglet ne peut pas le contenir. Il faut fixer un ordre de grandeur réaliste, par exemple une grosse source de 50 000 lignes et des sources de quelques milliers de lignes.
2. **Svelte 5 ou TypeScript sans framework.** Le rendu du diff est de toute façon écrit en TypeScript pur ([§2.4](#24-verdict-et-règles-dimplémentation)). Le framework ne sert alors plus qu'aux formulaires et au cadre de l'application. Svelte reste recommandé pour la fiabilité des formulaires dynamiques. L'option « zéro dépendance d'exécution » reste défendable : environ 2 Ko gzip, et les meilleures performances mesurées.
3. **Trusted Types** (recommandé). Il faut alors une politique `default` limitée aux URL `blob:` pour le Worker (mesuré, [§4.6](#46-csp-à-adopter)).
4. **Ctrl+F dans les zones repliées.** Avec `hidden="until-found"`, le texte replié est trouvé et se déplie seul. Sinon, les zones repliées restent hors du DOM, et Ctrl+F ne les trouve pas.
5. **Téléchargement hors-ligne.** Soit un lien dans l'application, qui fait une requête au clic, soit uniquement la page Release et le README ([§7.2](#72-rendre-le-même-fichier-téléchargeable)).
6. **Format réel d'un copier-coller depuis RDz.** Il faut vérifier sur une vraie copie la présence des colonnes 1-6 et 73-80, des tabulations et des blancs de fin. L'analyseur COBOL en dépend ([§5.8](#58-non-vérifié-ou-à-confirmer)).
7. **Passage à TypeScript 7.** Le prévoir quand `svelte-check` l'acceptera ; ce n'est pas le cas au 2026-11-27.

---

## 1. Langage

**Verdict : TypeScript confirmé ; Rust compilé en WASM écarté.**

**Pour les agents**
- TypeScript est devenu en août 2025 le langage le plus utilisé sur GitHub, devant Python et JavaScript ([Octoverse 2025](https://github.blog/news-insights/octoverse/octoverse-a-new-developer-joins-github-every-second-as-ai-leads-typescript-to-1/)).
- Le typage statique et les erreurs du compilateur donnent à un agent un retour immédiat.
- Le front, le calcul, les tests et le build restent dans un seul langage et une seule chaîne d'outils.

**Version**
- `typescript` 7.0.2 (2026-07-08) est le portage natif en Go. Il « ne fournit pas d'API », et l'outillage des langages embarqués (Vue, Svelte, Astro…) doit rester en 6.0 ([annonce TS 7.0](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/)).
- Le paquet 7.0.2 n'exporte plus que des API `unstable/*` (`npm view typescript@7.0.2 exports`).
- `svelte-check` 4.7.8 déclare `typescript: ^5.0.0 || ^6.0.0` en *peer dependency* ([npm](https://www.npmjs.com/package/svelte-check)).
- Conséquence : épingler `typescript@~6.0.3` (version du 2026-04-16).

**Contre Rust compilé en WASM**

- **CSP.** Compiler du WebAssembly exige `'wasm-unsafe-eval'` dans `script-src` ([CSP3 §4.5](https://www.w3.org/TR/CSP3/#wasm-integration), [MDN script-src](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src)). Mesuré : sans ce mot-clé, `new WebAssembly.Module` lève `CompileError` ([annexe B](#annexe-b-protocole-des-mesures)). La CSP s'en trouverait affaiblie.
- **`file://`.**
  - Un fichier `.wasm` ne peut pas être chargé depuis `file://` : `fetch` et `import()` de fichiers locaux échouent (mesuré, [§3.2](#32-pièges-en-file)).
  - Il faudrait donc l'embarquer en base64, ce qui ajoute un tiers à sa taille, puis le décoder.
- **Chaîne d'outils.**
  - Il faudrait une seconde chaîne (cargo, wasm-bindgen) et une couche de liaison JS↔WASM pour faire passer des dizaines de milliers de chaînes.
  - L'organisation GitHub `rustwasm` a été fermée en 2025 ; wasm-bindgen a été transféré à une nouvelle organisation ([Inside Rust, 2025-07-21](https://blog.rust-lang.org/inside-rust/2025/07/21/sunsetting-the-rustwasm-github-org)).
  - wasm-bindgen reste maintenu : version 0.2.130 du 2026-10-30 ([dépôt](https://github.com/wasm-bindgen/wasm-bindgen)).
- **Gain réel.**
  - L'étude voisine mesure un histogram en TypeScript d'environ 60 ms par diff et une chaîne de 50 000 lignes en 0,8 à 1,2 s ([diff-net-algorithme-et-cas-de-test.md, §N](diff-net-algorithme-et-cas-de-test.md#n-performance)).
  - Le coût dominant est le rendu DOM, qui va de 0,6 à 9 s ([§2.2](#22-mesures)). WASM n'y change rien.

Les autres options (JavaScript annoté en JSDoc, Elm, ReScript, Kotlin/JS) offrent soit un typage plus faible, soit beaucoup moins de code d'entraînement.

---

## 2. Framework d'interface

### 2.1 Versions et maintenance

| Option | Version | Date | Remarque |
|---|---|---|---|
| Svelte | 5.59.2 | 2026-11-25 | Runes depuis la 5.0.0 (2024-10-19). La 4.0.0 date de 2023-06-22 et la 3.0.0 de 2019-04-21 ([npm](https://www.npmjs.com/package/svelte)). |
| React / react-dom | 19.3.1 | 2026-10-14 | La 19.0.0 date de 2024-12-05 ; les hooks existent depuis la 16.8.0, en 2019 ([npm](https://www.npmjs.com/package/react)). |
| Preact | 11.2.0 | 2026-11-06 | La 11.0.0, sortie le 2026-09-30, est très récente ([release 11.0.0](https://github.com/preactjs/preact/releases/tag/11.0.0)). |
| Solid | 2.0.4 | 2026-11-25 | La 2.0.0 date du **2026-11-17**. Le rendu web passe dans `@solidjs/web` et le plugin devient `@solidjs/vite-plugin` 3.0.1 ([releases](https://github.com/solidjs/solid/releases)). `vite-plugin-solid` 2.11.17 n'accepte que `solid-js ^1.7.2`. La branche 1.x continue (1.9.20, `v1-latest`). |
| Lit | 3.3.3 | 2026-05-14 | Rythme de publication plus lent ([npm](https://www.npmjs.com/package/lit)). |

### 2.2 Mesures

Même mini-application pour chaque variante :
- formulaire dynamique (sources, livraisons, deux `textarea` par livraison) ;
- rendu de 50 000 lignes de diff sans virtualisation, chacune avec deux numéros de ligne et dix jetons colorés, soit environ 26 nœuds DOM par ligne.

Conditions : build Vite 8.4 + `vite-plugin-singlefile`, CSP stricte par hashes, Edge 158 headless piloté par Playwright, ouvert en `file://` et en `http://`. Chaque variante a tourné 2 à 3 fois ; on donne la fourchette ([annexe B](#annexe-b-protocole-des-mesures)).

| Variante | HTML gzip | Rendu de 50 000 lignes | Frappe d'un caractère après le rendu | Tas JS | Nœuds DOM | Violations CSP |
|---|---|---|---|---|---|---|
| TypeScript sans framework, naïf | 2,2 Ko | 2,9 à 3,1 s | 88 à 109 ms | 32 Mo | 1,30 M | 0 |
| TypeScript sans framework + `content-visibility` par blocs de 200 lignes | 1,6 Ko | **0,53 à 0,55 s** | — | 33 Mo | 1,30 M | 0 |
| Svelte 5, naïf (`$state.raw` + `{#each}` imbriqués) | 21,3 Ko | 3,6 à 3,9 s | 89 à 99 ms | **522 à 528 Mo** | 1,35 M | 0 |
| **Svelte 5, hybride** (`{#each}` sur des blocs, lignes construites en TS via `{@attach}`, `content-visibility`) | 20,9 Ko | **0,57 à 0,73 s** | **2 à 7 ms** | **34 Mo** | 1,30 M | 0 |
| React 19, naïf | 68,7 Ko | 7,8 à 9,2 s | 365 à 428 ms | 279 Mo | 1,30 M | 0 |
| React 19, hybride (même principe, `memo` + `useLayoutEffect`) | 69,0 Ko | 0,60 à 0,61 s | 5 à 7 ms | 35 Mo | 1,30 M | 0 |
| Preact 11, naïf | 7,1 Ko | 3,9 à 4,0 s | 365 à 417 ms | 296 Mo | 1,30 M | 0 |
| Solid 1.9.20, naïf | 8,2 Ko | 3,2 à 3,3 s | 86 à 92 ms | 337 Mo | 1,30 M | 0 |
| Lit 3, naïf (DOM léger) | 8,4 Ko | 4,4 à 4,5 s | 177 à 291 ms | 254 à 284 Mo | **3,06 à 3,15 M** | 0 |

Ce qu'on en retient :
- **La structure du rendu compte bien plus que le framework.** Découper en blocs `content-visibility: auto` divise par 5 à 6 le temps du premier rendu. Construire les lignes immuables en TypeScript ramène Svelte et React au niveau du code sans framework, en temps comme en mémoire.
- **`content-visibility: auto` garde le contenu accessible au Ctrl+F.**
  - MDN : le contenu sauté « doit rester disponible » pour la recherche dans la page et la navigation au clavier, et il reste dans l'arbre d'accessibilité ([MDN content-visibility](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/content-visibility)).
  - Pris en charge depuis Chrome et Edge 85 ([BCD](https://github.com/mdn/browser-compat-data) 8.1.11).
- **Les zones inchangées repliées peuvent rester trouvables.**
  - Un élément `hidden="until-found"` est trouvé par Ctrl+F. Le navigateur déclenche alors `beforematch`, retire `hidden` et fait défiler jusqu'à l'élément ([MDN hidden](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/hidden)).
  - Pris en charge depuis Chrome et Edge 102. Ce n'est pas encore « Baseline », car Firefox ne le prend en charge que depuis la 148 et Safari depuis la 26.2 ([BCD](https://github.com/mdn/browser-compat-data), [web-features](https://github.com/web-platform-dx/web-features) 3.48.0), mais seuls Edge et Chrome sont visés.
- **Le rendu côte à côte n'a pas été mesuré.** Il double à peu près les cellules de code.
- **Le coût de la frappe d'un caractère distingue les familles de frameworks.**
  - React et Preact re-rendent par défaut tout le composant, liste de 50 000 lignes comprise. Il faut une discipline de `memo` qu'un agent oublie facilement.
  - Svelte et Solid ne mettent à jour que le nœud concerné.
- **Sur la taille, React est hors norme** : 69 Ko gzip. Les autres frameworks se tiennent entre 7 et 21 Ko.
- **Tous les frameworks passent la CSP stricte sans aucune violation**, en `file://` comme en `http://`.

### 2.3 Fiabilité du code produit par un agent

**Svelte 5 : comment le compilateur traite la syntaxe Svelte 4** (mesuré avec `svelte/compiler` 5.59.2 et `svelte-check` 4.7.8)

| Syntaxe Svelte 4 | Avec `compilerOptions.runes: true` |
|---|---|
| `export let x` | **erreur** `legacy_export_invalid` |
| `$: b = a * 2` | **erreur** `legacy_reactive_statement_invalid` |
| `on:click` | avertissement `event_directive_deprecated` ; `svelte-check --fail-on-warnings` sort en code 1 (mesuré) |
| `<slot />` | avertissement `slot_element_deprecated` ; même traitement |
| `createEventDispatcher` | **non détecté** |
| `$store` | accepté (les stores sont toujours pris en charge) |

Conséquences :
- **Forcer le mode runes globalement.** On le fait avec `compilerOptions.runes: true` ([options du compilateur](https://svelte.dev/docs/svelte/svelte-compiler), [config de vite-plugin-svelte](https://github.com/sveltejs/vite-plugin-svelte/blob/main/docs/config.md)).
- **Lancer `svelte-check --fail-on-warnings` en CI.** Les mélanges Svelte 4 / Svelte 5 deviennent alors des échecs de build, à l'exception de `createEventDispatcher`, à interdire par une règle de relecture.
- **Fournir la documentation officielle aux agents.**
  - Svelte la publie au format `llms.txt` ([svelte.dev/docs/llms](https://svelte.dev/docs/llms)).
  - Svelte fournit aussi un serveur MCP dont l'outil `svelte-autofixer` corrige par analyse statique les erreurs typiques du code généré ([outils MCP](https://svelte.dev/docs/mcp/tools)).
  - Utiliser la version locale de ce serveur, et pas `playground-link`, qui publie du code sur svelte.dev.

**React.**
- Atouts : de loin le plus de code d'entraînement (1,12 milliard de téléchargements npm en un mois, [API npm](https://api.npmjs.org/downloads/point/last-month/react)) et une API stable depuis 2019.
- Pièges mesurés :
  - un re-rendu complet à chaque frappe ;
  - les `input` contrôlés : un `dispatchEvent` après une affectation de `.value` est ignoré, et le test l'a d'abord fait échouer ;
  - le plus gros bundle.

**Preact 11.** Même modèle que React, mais la 11 date de septembre 2026 : le code d'entraînement porte surtout sur la 10.

**Solid.** La 2.0, sortie le 2026-11-17, renomme des paquets et change le plugin Vite. Le risque de mélange entre Solid 1 et Solid 2 est maximal aujourd'hui.

**Lit.**
- Piège documenté : un champ de classe masque la propriété réactive, sauf si l'on utilise `declare`, `accessor` ou `useDefineForClassFields: false` ([doc Lit](https://lit.dev/docs/components/properties/#avoiding-issues-with-class-fields)).
- Mesure : 3 millions de nœuds, à cause des marqueurs de commentaires.
- Le shadow DOM complique les styles globaux. Le benchmark a donc dû rendre en DOM léger.

**TypeScript sans framework.**
- Aucun risque de version, mais l'agent écrit à la main la synchronisation entre l'état et le DOM des formulaires, c'est-à-dire le code le plus sujet aux bugs.

**Testabilité.**
- Tous les frameworks se testent : Svelte avec [`vitest-browser-svelte`](https://www.npmjs.com/package/vitest-browser-svelte) 3.1.0 ou `@testing-library/svelte` 5.4.2, React avec Testing Library…
- Le point décisif est ailleurs : le calcul, l'analyseur COBOL et la construction du DOM du diff restent des modules TypeScript purs, testables sans framework ([§6](#6-tests)).

### 2.4 Verdict et règles d'implémentation

**Svelte 5 confirmé**, avec ces règles, à inscrire dans les consignes des agents :

1. **Runes.** `compilerOptions.runes: true`, et `svelte-check --fail-on-warnings` en CI.
2. **État.**
   - `$state` pour les formulaires : sources, livraisons, textes collés.
   - `$state.raw` pour tout résultat volumineux ([doc $state](https://svelte.dev/docs/svelte/$state)) : jamais de proxy profond sur les lignes du diff.
3. **Affichage du diff.** C'est un module TypeScript pur, `buildRows(container, rows)`, qui construit les lignes avec `createElement` et `textContent`, sans `innerHTML`.
   - Svelte ne gère que la liste des blocs, et branche ce module par `{@attach}` ([doc @attach](https://svelte.dev/docs/svelte/@attach)).
   - Les blocs de 200 lignes environ portent `content-visibility: auto; contain-intrinsic-size: auto <hauteur>`.
   - Les zones inchangées repliées sont des blocs `hidden="until-found"`, sous réserve du [point à trancher 4](#points-à-trancher).
4. **Styles.**
   - Pas d'attribut `style="…"` écrit en dur dans un template : Svelte le place dans la chaîne HTML du template, qui est analysée par `innerHTML`, et la CSP le bloque (mesuré, [§4.4](#44-compatibilité-avec-svelte)).
   - Utiliser des classes, ou la directive `style:`, qui passe par le CSSOM et n'est pas bloquée.
5. **Feuille de styles.** Pas d'option `css: 'injected'`. Garder `emitCss: true`, la valeur par défaut de vite-plugin-svelte, pour que le CSS soit inliné en une balise `<style>` hachée.

---

## 3. Fichier unique, `file://` et Web Worker

### 3.1 `vite-plugin-singlefile`

**Verdict : confirmé.**

**État au 2026-11-27**

| Critère | État |
|---|---|
| Version | 2.3.4 du 2026-10-17 ([npm](https://www.npmjs.com/package/vite-plugin-singlefile)) |
| Dernier push | 2026-10-17 |
| Issues ouvertes | 1 ([dépôt](https://github.com/richardtallent/vite-plugin-singlefile)) |
| Étoiles | 1 244 |
| Licence | MIT |
| Peer dependencies | `vite ^5.4.21 \|\| ^6 \|\| ^7 \|\| ^8`, et `rollup` en dépendance optionnelle |
| Dépendance | `picomatch` |

**Compatibilité Vite 8.** Le code gère Rolldown : il passe `codeSplitting: false` sous Vite 8, et `inlineDynamicImports` pour les versions antérieures (`dist/esm/index.js`).

**Configuration recommandée** (`useRecommendedBuildConfig`, activée par défaut) : `assetsInlineLimit` toujours vrai, `cssCodeSplit: false`, `base: "./"` et `assetsDir: ""` (même source).

**Avertissements CSP.** Le plugin prévient au build si une CSP en `<meta>` bloque le code inliné, sans calculer les hashes lui-même (même source).

**Limites documentées** ([README](https://github.com/richardtallent/vite-plugin-singlefile/blob/main/README.md)) :
- une seule entrée ;
- sourcemaps inutilisables ;
- les imports dynamiques non inlinés échouent en `file://` ;
- les Worklets ne fonctionnent pas.

L'issue ouverte #115 demande la prise en charge des Workers inline. Ce n'est pas bloquant : on passe par `?worker&inline` de Vite ([§3.3](#33-web-worker)).

**Mesuré : le bundle contient un appel `fetch(`.** Il vient du *polyfill* `modulepreload` injecté par Vite. `build.modulePreload: { polyfill: false }` le retire ([doc Vite](https://vite.dev/config/build-options)). Une fois ce réglage fait, un test de build peut vérifier que le HTML ne contient ni `fetch(`, ni `XMLHttpRequest`, ni `WebSocket`, ni `sendBeacon`, ni `EventSource`, ni `RTCPeerConnection`, ni `localStorage`, ni `indexedDB`.

**Alternatives**
- [`vite-plugin-inline-source`](https://www.npmjs.com/package/vite-plugin-inline-source) 5.0.0 n'inline que les balises marquées.
- [`web-resource-inliner`](https://www.npmjs.com/package/web-resource-inliner) 8.0.0 est générique, hors Vite.
- Un script maison est possible : désactiver le découpage comme le fait le plugin, puis remplacer les balises `<script src>` et `<link rel=stylesheet>` par leur contenu.

Aucune n'apporte plus que `vite-plugin-singlefile`. Le script maison reste la solution de repli si le plugin était abandonné.

### 3.2 Pièges en `file://`

Mesuré dans Edge 158 sur une page ouverte en `file://` ([annexe B](#annexe-b-protocole-des-mesures)) :

| Construction | Résultat en `file://` |
|---|---|
| `<script type="module">` **inline** | ✅ s'exécute |
| `<script type="module" src="./a.js">` | ❌ bloqué par CORS : l'origine `null` n'a pas accès au fichier |
| `import('./a.js')` dynamique | ❌ `TypeError` |
| `<script src="./c.js">` classique | ✅ s'exécute |
| `new Worker('./w.js')` | ❌ `SecurityError` |
| `new Worker(URL.createObjectURL(blob))` | ✅ fonctionne, origine `blob:null/…` |
| `new Worker('data:text/javascript,…')` | ✅ fonctionne |
| `localStorage` | ✅ **fonctionne** |

Conséquences :
- **Une page entièrement inline évite tous les pièges.** Pas d'import dynamique, pas de chunk séparé, et un Worker en `blob:`.
- **Rien n'empêche techniquement la persistance en `file://`.** Puisque `localStorage` y fonctionne, la règle « rien n'est conservé » de l'ADR 0002 doit être garantie par le code et vérifiée par un test ([§6.3](#63-playwright)).
- **L'attribut `crossorigin` est sans effet.** Vite l'ajoute au `<script type="module">` inline, et le test en `file://` passe avec.

### 3.3 Web Worker

**Verdict : oui, calculer dans un Worker.**

**Pourquoi**
- Une chaîne de 19 diffs sur une source de 50 000 lignes coûte :
  - 0,8 à 1,2 s avec une implémentation soignée ([étude voisine, §N](diff-net-algorithme-et-cas-de-test.md#n-performance)) ;
  - 5,4 à 6,0 s avec un prototype naïf (mesuré, [annexe B](#annexe-b-protocole-des-mesures)).
- Pour 20 sources, cela fait des secondes, voire des dizaines de secondes, de blocage de l'interface sans Worker.
- Le Worker permet aussi d'afficher une progression et d'annuler.

**Comment l'embarquer**
- **Import.** Écrire `import DiffWorker from './diff.worker.ts?worker&inline'` ([doc Vite](https://vite.dev/guide/features#web-workers)).
- **Code généré par Vite 8** (vérifié dans le bundle) : le code du Worker est inclus comme chaîne, puis chargé ainsi :
  - par `new Blob([...])` et `URL.createObjectURL`, ce qui donne une URL `blob:` ;
  - à défaut, par une URL `data:text/javascript`.
  - Dans Edge et Chrome, c'est la branche `blob:` qui s'exécute.
- **CSP.**
  - `worker-src blob:` suffit (mesuré).
  - Sans `worker-src`, on retomberait sur `child-src`, puis `script-src`, puis `default-src` ([CSP3](https://www.w3.org/TR/CSP3/)).
- **Héritage de la CSP.**
  - Un Worker créé depuis une URL `blob:` ou `data:` hérite de la CSP du document ([MDN Using Web Workers](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers)).
  - Mesuré : dans le Worker, `fetch('https://example.com')` est bloqué par `connect-src 'none'`, et `new Function()` par `script-src`, en `file://` comme en `http://`.
- **Trusted Types.** Si on les active, `new Worker(url)` exige un `TrustedScriptURL`. Le code généré par Vite passe une simple chaîne, et la construction échoue (mesuré). La parade est une politique `default` qui n'accepte que `blob:`. Elle fonctionne (mesuré) :

```ts
// au tout début de main.ts, avant toute création de Worker
const tt = (window as any).trustedTypes;
if (tt) tt.createPolicy('default', { createScriptURL: (u: string) => (u.startsWith('blob:') ? u : null) });
```

- **Échanges avec le Worker.** Transmettre des tableaux typés transférables : identifiants de lignes internées, jetons sous forme `(début, fin, type)`. Des tableaux d'objets coûteraient cher à cloner.

---

## 4. CSP dans une balise `<meta>`

### 4.1 Ce qui marche dans une balise `<meta>`

Selon CSP Level 3 (Working Draft du 2026-10-27, [§3.3](https://www.w3.org/TR/CSP3/#meta-element)) :

**Non pris en charge en `<meta>`**
- l'en-tête `Content-Security-Policy-Report-Only` ;
- les directives `report-uri`, `frame-ancestors` et `sandbox`.

**Placement**
- La politique ne s'applique pas au contenu qui la précède.
- Il faut donc la placer juste après `<meta charset>`, avant tout `<script>` et tout `<style>`.

**Directives vérifiées en `<meta>`** (mesuré dans Edge 158, en `file://`)
- `default-src`
- `script-src` avec des hashes
- `style-src` avec des hashes, et ses déclinaisons `style-src-attr` et `style-src-elem` qui figurent dans les rapports de violation
- `connect-src`
- `img-src`
- `worker-src`
- `form-action`
- `base-uri`
- `require-trusted-types-for` et `trusted-types`

**Directive non reconnue**
- `webrtc`, définie dans [CSP3 (§6.2.1)](https://www.w3.org/TR/CSP3/#directive-webrtc), donne « *Unrecognized Content-Security-Policy directive 'webrtc'* » dans Edge 158.
- WebRTC n'est donc pas bloquable par CSP dans Chromium.

### 4.2 Hashes plutôt que `'unsafe-inline'`

**Hashes sha256.**

- **Ce que les hashes bloquent.**
  - Avec un hash, seul notre bundle, à l'octet près, s'exécute. Le hash porte sur le contenu exact entre les balises, espaces compris ([MDN script-src](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/script-src)).
  - Un script ou un attribut d'événement injecté, par exemple par du code collé inséré par erreur avec `innerHTML`, ne s'exécute pas.
  - Les hashes ne couvrent pas les attributs d'événement, sauf avec `'unsafe-hashes'` (même source), et nous n'en avons pas besoin.
- **`'unsafe-inline'` devient inutile.** Quand une liste de sources contient un hash ou un nonce, `'unsafe-inline'` est ignoré ([CSP3 §6.7.3.2](https://www.w3.org/TR/CSP3/#allow-all-inline)).
- **Un nonce est impossible.** La page est statique, donc chaque nonce serait identique : seuls les hashes conviennent.
- **Côté styles,** un hash sur l'unique balise `<style>` suffit à Svelte (mesuré). Mesures sous cette CSP :

| Opération de style | Résultat |
|---|---|
| `setAttribute('style', …)` | bloqué |
| `innerHTML` avec un attribut `style` | bloqué |
| `<style>` injecté par JS | bloqué |
| `el.style.cssText` | autorisé (CSSOM) |
| `el.style.setProperty` | autorisé (CSSOM) |
| `document.adoptedStyleSheets` | autorisé |

### 4.3 Générer les hashes au build

**Plugins existants**
- [`vite-plugin-csp-guard`](https://www.npmjs.com/package/vite-plugin-csp-guard) 4.0.1 (2026-04-23) :
  - peer dependency `vite ^8` ;
  - dépendances `cheerio` et `csp-toolkit` ;
  - pensé pour les SPA à fichiers séparés ; sa documentation ne mentionne pas les builds en fichier unique ([documentation](https://vite-csp.tsotne.co.uk)).
  - Pour être juste, le hash doit être calculé **après** l'inlining par singlefile. L'ordre entre deux plugins `post` devient alors un piège.
- `vite-plugin-csp` 1.1.2 date de 2022.

**Recommandation : un script maison d'environ 30 lignes, lancé après `vite build`.**

**Ce qu'il fait**
1. Il calcule le sha256 de chaque `<script>` et de chaque `<style>` inline.
2. Il insère la balise `<meta>` juste après `<meta charset="utf-8">`.
3. Il échoue s'il ne trouve pas exactement un script et un style.

Un prototype de ce script a produit des CSP sans aucune violation pour les neuf builds testés ([annexe B](#annexe-b-protocole-des-mesures)).

**Tests**
- Le script est testé unitairement sous Vitest.
- Le parcours Playwright vérifie ensuite qu'il n'y a aucune violation ([§6.4](#64-vérifier-quil-ny-a-aucune-requête-réseau)).

```js
// scripts/csp.mjs : esquisse
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const file = process.argv[2] ?? 'dist/index.html';
let html = readFileSync(file, 'utf8');
const sha = (s) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`;
const bodies = (tag) => [...html.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => m[1]);
const scripts = bodies('script'), styles = bodies('style');
if (scripts.length !== 1 || styles.length !== 1) throw new Error(`attendu 1 script et 1 style, trouvé ${scripts.length}/${styles.length}`);
const policy = [
  "default-src 'none'", `script-src ${sha(scripts[0])}`, `style-src ${sha(styles[0])}`,
  'worker-src blob:', "connect-src 'none'", "base-uri 'none'", "form-action 'none'",
  "require-trusted-types-for 'script'", 'trusted-types svelte-trusted-html default',
].join('; ');
const charset = '<meta charset="utf-8">';
if (!html.includes(charset)) throw new Error('meta charset introuvable');
html = html.replace(charset, (m) => `${m}<meta http-equiv="Content-Security-Policy" content="${policy}">`);
writeFileSync(file, html);
```

### 4.4 Compatibilité avec Svelte

Mesuré sur Svelte 5.59.2 en `file://` et en `http://` : aucune violation sous la CSP par hashes, avec ou sans Trusted Types.

- **Pas d'`eval`.** Aucun bundle testé ne contient `eval(` ni `new Function`.
- **Le CSS est extrait.** Avec `emitCss: true`, valeur par défaut de vite-plugin-svelte, le CSS est émis à part puis inliné en une seule balise `<style>`, qu'on hache ([config](https://github.com/sveltejs/vite-plugin-svelte/blob/main/docs/config.md)).
  - Avec `css: 'injected'`, le runtime insérerait des `<style>` par JS (`append_styles` dans `svelte/src/internal/client/dom/css.js`), et ce serait bloqué.
- **Templates.** Ils sont construits par `innerHTML` sur une balise `<template>`, à travers une politique Trusted Types `svelte-trusted-html` que Svelte crée lui-même (`svelte/src/internal/client/dom/reconciler.js`).
  - Il faut donc autoriser ce nom dans `trusted-types`.
  - Un attribut `style` statique dans un template est compilé dans cette chaîne : `$.from_html('<div style="color: red">…')`. Il est bloqué.
- **Styles dynamiques et transitions.**
  - `style:` et les styles dynamiques passent par `set_style`, c'est-à-dire par le CSSOM : autorisé.
  - Les transitions utilisent `element.animate()`, l'API Web Animations, qui n'est pas soumise à `style-src`.

### 4.5 En-têtes GitHub Pages

Relevés par `curl` le 2026-11-27 sur `https://pages.github.com/` et `https://octocat.github.io/` :

- **En-têtes présents :** `Server: GitHub.com`, `Content-Type: text/html; charset=utf-8`, `Last-Modified`, `ETag`, `Access-Control-Allow-Origin: *`, `Cache-Control: max-age=600`, `expires`, `X-GitHub-Request-Id`, `x-github-edge-region`, `Via: 1.1 varnish`, `X-Served-By`, `X-Cache`, `X-Fastly-Request-ID` et `Vary: Accept-Encoding`.
- **En-têtes absents :** `Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy` et `Permissions-Policy`. Je n'ai pas non plus vu `Strict-Transport-Security` dans ces réponses.

GitHub Pages ne permet pas de définir ses propres en-têtes. Cette limite est confirmée par les discussions de la communauté GitHub ([#84963](https://github.com/orgs/community/discussions/84963), [#54257](https://github.com/orgs/community/discussions/54257)) ; je n'ai pas trouvé de mention dans la documentation officielle.

Conséquences :
- La CSP en `<meta>` est la seule politique appliquée.
- La page peut être intégrée dans une iframe par un autre site, puisque `frame-ancestors` est impossible en `<meta>`. Le risque est faible : le site parent, d'une autre origine, ne peut pas lire le contenu de NetDiff.

### 4.6 CSP à adopter

```html
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-…'; style-src 'sha256-…'; worker-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'; trusted-types svelte-trusted-html default">
```

| Directive | Rôle |
|---|---|
| `default-src 'none'` | Tout ce qui n'est pas listé est interdit : images, polices, iframes, médias, prefetch… |
| `script-src 'sha256-…'` | Seul notre bundle s'exécute : pas d'`eval`, pas de WASM, pas de script injecté. |
| `style-src 'sha256-…'` | Seule notre feuille de styles s'applique. Le CSSOM reste permis. |
| `worker-src blob:` | Autorise le Worker inline de Vite. |
| `connect-src 'none'` | Redondant avec `default-src`, mais explicite. Bloque `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource` et `sendBeacon` (tous mesurés). |
| `base-uri 'none'` | Empêche une balise `<base>` injectée de détourner les URL relatives. |
| `form-action 'none'` | Bloque toute soumission de formulaire (mesuré). |
| `require-trusted-types-for 'script'` | Interdit `innerHTML` et les autres puits DOM avec une simple chaîne. L'agent est forcé d'utiliser `textContent`, ce qui affiche aussi correctement les `<` du code collé. Pris en charge depuis Chrome et Edge 83 ([BCD](https://github.com/mdn/browser-compat-data), [MDN Trusted Types](https://developer.mozilla.org/en-US/docs/Web/API/Trusted_Types_API)). |
| `trusted-types svelte-trusted-html default` | Autorise la politique interne de Svelte et notre politique `default`, réservée aux URL `blob:` ([§3.3](#33-web-worker)). |

Si l'on veut une icône d'onglet, ajouter `img-src data:` et `<link rel="icon" href="data:…">`. Sans balise `link rel=icon`, un navigateur peut demander `/favicon.ico` au chargement. Cette requête n'a pas été observée en mode headless, et n'a pas été vérifiée en mode normal.

### 4.7 Ce que la CSP ne couvre pas

- **WebRTC.** La directive `webrtc` n'est pas reconnue par Edge 158 (mesuré).
- **Les navigations.** `navigate-to` ne figure pas dans CSP3. Un `location.href = …`, un `window.open` ou un lien cliqué sortent librement.

Ces canaux supposent du code écrit pour cela. On les couvre par :
- la règle de dépendances ;
- le test de build qui cherche ces API dans le bundle ([§3.1](#31-vite-plugin-singlefile)) ;
- la relecture.

---

## 5. Coloration syntaxique COBOL

**Verdict : écrire notre propre analyseur lexical COBOL, en TypeScript pur, sans dépendance d'exécution.** Aucune librairie ne justifie une exception à la règle « aucune dépendance d'exécution hors framework d'interface ».

Raisons :
- Aucune option existante ne couvre toute la liste exigée pour la v1.
- Dès qu'un littéral se poursuit sur la ligne suivante, highlight.js et CodeMirror colorent tout le reste du fichier comme une chaîne.
- L'option la plus proche, Shiki avec la grammaire bitlang :
  - pèse au moins 199 Kio minifiés ;
  - est environ 50 fois plus lente qu'un prototype maison ;
  - ne gère ni les noms de paragraphes, ni `COPY … REPLACING`, ni les colonnes 73-80.

Les mesures de cette section ont été faites sous Node 24 avec esbuild 0.28.2, sur un corpus synthétique ([§5.3](#53-mesures)).

### 5.1 Référentiel : les règles d'IBM

Sources : Enterprise COBOL for z/OS 6.5, *Language Reference* (« LR », [PDF](https://www.ibm.com/docs/en/SS6SG3_6.5/pdf/lrmvs.pdf), mise à jour du 5 octobre 2026) et *Programming Guide* (« PG », [PDF](https://www.ibm.com/docs/en/SS6SG3_6.5/pdf/pgmvs.pdf)). La 6.5 est la dernière version de la [bibliothèque IBM](https://www.ibm.com/support/pages/enterprise-cobol-zos-documentation-library).

- **Format fixe** (LR p. 55). La ligne compte 72 caractères :
  - colonnes 1-6 : zone de séquence, qui accepte n'importe quel caractère ;
  - colonne 7 : indicateur ;
  - colonnes 8-11 : zone A ;
  - colonnes 12-72 : zone B.
  - Au-delà de la colonne 72, il faut traiter le texte comme une zone d'identification à ignorer.
- **Indicateur en colonne 7** (LR p. 55, 60-61).
  - `*` et `/` marquent un commentaire ; `/` fait en plus sauter une page dans le listing.
  - `D` ou `d` marque une ligne de débogage. C'est du **code**, compilé avec `WITH DEBUGGING MODE`.
  - `-` marque une ligne de suite.
- **Suite d'un littéral** (LR p. 58-59).
  - Les blancs jusqu'à la colonne 72 font partie du littéral.
  - Sur la ligne de suite, le premier caractère non blanc est un guillemet, et le littéral reprend juste après.
  - Si le guillemet est en colonne 72, la ligne de suite commence par deux guillemets.
- **Délimiteurs** (LR p. 58, 60).
  - Les deux caractères de `==`, `*>` et `>>` doivent être sur la même ligne.
  - Un `*>` doit être précédé d'un espace séparateur.
- **Zone A** (LR p. 55-57, 59-60).
  - Y commencent les en-têtes de division et de section, les noms de paragraphes, `FD`/`SD` et les niveaux 01 et 77.
  - Les niveaux 02-49, 66 et 88 peuvent commencer en zone A ou B.
- **Mots** (LR p. 11).
  - Un nom de paragraphe ou de section peut être entièrement numérique.
  - `_` est permis.
  - Minuscules et majuscules sont équivalentes.
- **`REPLACING`** (LR p. 704-708).
  - Il accepte du pseudo-texte, et des mots partiels avec `LEADING` et `TRAILING`.
  - `:XXXXXX:` est la forme que documente IBM pour remplacer une partie de mot (exemple officiel : `02 :TAG:-WEEK` avec `COPY PAYLIB REPLACING ==:TAG:== BY ==Payroll==`, [Comparison and replacement examples](https://www.ibm.com/docs/en/SS6SG3_6.4.0/lr/ref/rlcdscopb.html)). Les deux-points et les parenthèses sont les seuls délimiteurs admis. L'analyseur doit reconnaître ce marqueur comme un jeton à part. *Corrigé le 2026-11-29 : la première version y voyait une simple convention maison.*
- **`DECIMAL-POINT IS COMMA`** échange le rôle du point et de la virgule (LR p. 133).
- **`EXEC SQL` et `END-EXEC`.**
  - Chacun doit tenir sur une seule ligne, et aucune instruction COBOL ne peut figurer entre les deux (PG p. 546).
  - `EXEC SQL INCLUDE … END-EXEC.` équivaut à un `COPY` (PG p. 547).
  - Dans `EXEC CICS`, le séparateur est l'espace (PG p. 535).
- **Listes officielles de mots.**
  - Mots réservés : LR annexe E, table 87, p. 781. Mots dépendant du contexte : LR annexe F, p. 799.
  - Mots SQL : [Db2 13 SQL Reference](https://www.ibm.com/docs/en/SSEPEK_13.0.0/pdf/db2z_13_sqlrefbook.pdf).
  - Commandes CICS : [CICS TS 6.x API Reference](https://www.ibm.com/docs/en/SSJL4D_6.x/pdf/api-reference_pdf.pdf).

### 5.2 Options évaluées

| Option | Version et maintenance | Licence | Taille (min / gzip) | Dépendances d'exécution | Forme de l'API |
|---|---|---|---|---|---|
| Prism [`prism-cobol.js`](https://github.com/PrismJS/prism/blob/master/components/prism-cobol.js) | [prismjs](https://www.npmjs.com/package/prismjs) 1.30.0 du 2025-03-10. Dernier commit sur le fichier le 2022-08-23. Une v2 est en alpha, avec la 2.0.0-alpha.1 du 2026-09-08. | MIT | 13,2 / 6,1 Kio | aucune | Arbre de jetons du document entier, sortie en HTML |
| highlight.js + [highlightjs-cobol](https://github.com/otterkit/highlightjs-cobol) | hljs 11.12.0 du 2026-08-12. COBOL n'est **pas dans le cœur** ([SUPPORTED_LANGUAGES.md](https://github.com/highlightjs/highlight.js/blob/main/SUPPORTED_LANGUAGES.md)). Le paquet otterkit 0.3.3 a son dernier commit le 2022-08-19. | BSD-3 / Apache-2.0 | 25,5 / 10,5 Kio | `minimist` et `mkdirp` déclarés en dépendances ([package.json](https://github.com/otterkit/highlightjs-cobol/blob/main/package.json)) | Chaîne HTML |
| CodeMirror [`legacy-modes/mode/cobol`](https://github.com/codemirror/legacy-modes/blob/main/mode/cobol.js) | 6.5.5 du 2026-10-07. Le dépôt GitHub est **archivé** (vérifié) ; selon son README, le projet a déménagé hors de GitHub. Le `cobol.js` n'a pas changé depuis octobre 2022. | MIT | 7,8 / 3,6 Kio | `@codemirror/streamparser` | `token(stream, state)` ligne par ligne, la bonne forme d'API |
| [Shiki](https://github.com/shikijs/shiki) + grammaire bitlang | shiki 4.6.0 du 2026-11-02. La grammaire est épinglée au commit `7020540` du 2026-02-28 ([tm-grammars](https://github.com/shikijs/textmate-grammars-themes)). Le moteur JS est déclaré compatible ([compatibilité](https://shiki.style/references/engine-js-compat)). | MIT | moteur JS + COBOL : 198,7 / 63,8 Kio ; avec Oniguruma (WASM) : 673,5 / 247,7 Kio | une dizaine de paquets | `codeToTokens` par ligne. `codeToHtml` émet des attributs `style`, bloqués par la CSP. |
| Grammaire bitlang seule ([spgennard/vscode_cobol](https://github.com/spgennard/vscode_cobol)) | Très active : dernier push le 2026-11-25 (vérifié) | [MIT](https://github.com/spgennard/vscode_cobol/blob/main/LICENSE) | `COBOL.tmLanguage.json` : 49 Ko ; [`openesql`](https://github.com/spgennard/vscode_cobol/blob/main/syntaxes/openesql.tmLanguage.json) : 25,6 Ko | un moteur TextMate | Les marges en colonnes sont gérées par l'extension, pas par la grammaire. |
| Broadcom/Zowe [COBOL Language Support](https://github.com/eclipse-che4z/che-che4z-lsp-for-cobol) | 2.5.2 du 2026-11-19 | **[EPL-2.0](https://github.com/eclipse-che4z/che-che4z-lsp-for-cobol/blob/development/LICENSE.md)** | grammaires COBOL 12,3 Ko, CICS 21,1 Ko, SQL 7,6 Ko | un moteur TextMate + `source.sql` | L'essentiel de l'extension est un serveur de langage Java. |
| [tree-sitter-cobol](https://github.com/yutaro-sakamoto/tree-sitter-cobol) | npm 0.0.1 ; dernier changement de code en 2024-12 | MIT | non mesuré | `web-tree-sitter` en WASM, donc `'wasm-unsafe-eval'` dans la CSP | Analyseur COBOL85 qui gère les colonnes, mais **aucune** règle `EXEC` dans `grammar.js` |
| Monaco (Monarch) | — | — | — | — | Pas de langage COBOL ([monaco-editor](https://github.com/microsoft/monaco-editor/tree/main/src/languages/definitions)) |
| **Prototype maison** (jetable, 127 lignes) | — | — | **4,0 / 1,9 Kio** | aucune | `lexLine(line, state) → { tokens, state }` |

### 5.3 Mesures

**Corpus**
- 35 lignes synthétiques en format fixe :
  - séquence en colonnes 1-6 et identification en colonnes 73-80 ;
  - commentaires `*` et `/` ;
  - une ligne `D` ;
  - un littéral continué par `-` ;
  - `COPY … REPLACING ==:PFX:== BY ==WS==` ;
  - un `EXEC SQL` sur plusieurs lignes, un `EXEC CICS` ;
  - `PIC S9(7)V99 COMP-3`, les niveaux 01, 05 et 88, des paragraphes et `*>`.
- Pour la vitesse, ce corpus est répété jusqu'à 50 000 lignes.

Couverture : *oui*, *partiel* ou *non*.

| Point exigé | Prism | hljs | CodeMirror | Shiki + bitlang | Broadcom (via Shiki) | Prototype |
|---|---|---|---|---|---|---|
| Colonnes 1-6 | non | oui | oui | oui | oui | oui |
| Colonne 7, `*` | partiel | oui | oui | oui | oui | oui |
| Colonne 7, `/` | non | non | non | oui | oui | oui |
| Colonne 7, `D` | non | non | non | partiel | non | oui |
| Littéral continué | non | **non : tout le reste du fichier passe en chaîne** | **non : idem** | partiel | partiel | oui |
| Colonnes 73-80 | non | non | oui | non | non | oui |
| `*>` | oui | non | non | oui | oui | oui |
| Mots réservés | oui | oui | oui | oui | oui | partiel (liste réduite) |
| Niveaux | partiel | non | non | oui | oui | oui |
| `PIC` | oui | partiel | non | oui | oui | oui |
| Noms de paragraphes et de sections | non | non | non | non | non | oui |
| Pseudo-texte `==…==` et `:XXXXXX:` | non | non | non | non | non | oui |
| `EXEC SQL` | non | non | non | partiel (aucun mot SQL) | partiel | oui |
| `EXEC CICS` | non | non | non | oui | oui | partiel |

Temps pour 50 000 lignes, sous Node, trois exécutions :

| Option | Temps |
|---|---|
| Prototype maison | 44 à 47 ms |
| Prism | 206 à 215 ms |
| CodeMirror | 227 à 228 ms |
| highlight.js | 647 à 735 ms |
| Shiki, moteur JS | 2 339 à 2 394 ms |
| Shiki, Oniguruma | 27 577 ms (une seule exécution) |

### 5.4 Pourquoi aucune exception

1. **Couverture.** Aucune librairie ne gère à la fois les lignes `D`, les colonnes 73-80, les paragraphes, le pseudo-texte et `:XXXXXX:`.
2. **Robustesse.** Deux options perdent tout le reste du fichier au premier littéral continué.
3. **Coût.**
   - Shiki ajoute une dizaine de paquets tiers et au moins 199 Kio.
   - Il faudrait en plus maintenir une grammaire de regex de 49 Ko. C'est plus difficile à fiabiliser pour un agent que du TypeScript typé et testé.
4. **Faisabilité.** Le prototype de 127 lignes couvre tout le corpus. L'estimation pour une v1 complète, non mesurée, est de 600 à 1 000 lignes, plus les listes de mots.

### 5.5 Architecture proposée

- **Module.** `cobol-lexer` est un module pur, indépendant de l'interface et du diff.
- **Signature :** `lexLine(line, state) → { tokens, state }`.
  - `LexState` est un petit objet immuable qui contient :
    - le littéral ouvert : `null`, `'` ou `"` ;
    - un indicateur de pseudo-texte en cours ;
    - le bloc `EXEC` en cours : `none`, `sql`, `cics` ou `other` ;
    - la division courante.
  - Un `Token` vaut `{ start, end, kind }`, où `kind` appartient à une union fermée de chaînes : `sequence`, `indicator`, `identification`, `comment`, `debug`, `keyword`, `string`, `number`, `level`, `picture`, `paragraph-name`, `section-name`, `pseudo-text`, `copy-tag`, `exec-delim`, `sql-keyword`, `host-variable`, `cics-keyword`…
- **Traitement d'une ligne.**
  1. Découper par position les colonnes 1-6, la colonne 7 et les colonnes 73 et suivantes.
  2. Appliquer l'indicateur.
  3. Reprendre l'état venu de la ligne précédente.
  4. Découper les colonnes 8 à 72 en jetons.
- **Analyser des versions complètes, pas des hunks.**
  - On analyse une fois la base reconstituée et l'Après de la dernière livraison, en entier, puis chaque ligne du diff net reprend les jetons de sa version.
  - On stocke l'état d'entrée de chaque ligne.
  - Ce travail se fait dans le Worker, avec un résultat en tableaux typés ([§3.3](#33-web-worker)).
- **Affichage.**
  - Chaque `kind` correspond à une classe d'une feuille de style statique, hachée dans la CSP.
  - Le texte est inséré en nœuds texte, jamais par `innerHTML`, conformément à Trusted Types.
  - L'API CSS Custom Highlight (`::highlight()`, Chrome et Edge 105+, [MDN](https://developer.mozilla.org/en-US/docs/Web/API/CSS_Custom_Highlight_API)) éviterait les `<span>`. Elle reste à mesurer, car il y aurait 500 000 objets `Range` pour 50 000 lignes.
- **Copys sans division.** Un entier d'un ou deux chiffres en début de zone de texte est un niveau ; un mot seul suivi d'un point en zone A est un paragraphe.
- **Listes de mots.** Ce sont des tableaux de chaînes dans un fichier de données, retranscrits à la main depuis les sources IBM et relus.

### 5.6 Pièges à couvrir par les tests

- Colonnes 1-6 contenant n'importe quel caractère.
- Lignes de moins de 7 caractères, et ligne `D` vide (LR p. 61).
- Littéral continué, y compris le cas du guillemet en colonne 72.
- Littéraux `X'…'`, `N"…"`, `NX"…"`, `Z"…"` et `G"…"`.
- `*>` non précédé d'un espace.
- `PIC 9.99.` : le point final de la clause est un point suivi d'un espace ; tenir compte aussi de `DECIMAL-POINT IS COMMA`.
- Paragraphes numériques (`1000.`), `_` et minuscules.
- `:XXXXXX:` hors `EXEC` est un marqueur de copy ; `:WS-ID` dans `EXEC SQL` est une variable hôte.
- Pseudo-texte sur plusieurs lignes, `LEADING` et `TRAILING`.
- Commentaires `--` dans `EXEC SQL` : les grammaires étudiées les gèrent, mais la règle Db2 n'a pas été vérifiée.
- `>>`, `CBL`/`PROCESS`, `EJECT`, `SKIP1` à `SKIP3` et `TITLE` (LR p. 61).

### 5.7 Oracles de test, en développement uniquement

- **Oracle principal :** les règles IBM du [§5.1](#51-référentiel--les-règles-dibm), traduites en tests de référence sur du COBOL synthétique, comme le veut l'ADR 0002.
- **Propriétés fast-check :**
  - l'analyseur ne lève jamais d'exception ;
  - les jetons sont contigus, sans chevauchement, et leur concaténation redonne la ligne ;
  - les colonnes 1-6 et 73 et suivantes donnent toujours `sequence` et `identification` ;
  - le résultat ne dépend que de la ligne et de l'état d'entrée.
- **Différentiel :** comparer avec Shiki + bitlang (MIT), installé en *devDependency*, mais seulement sur les catégories où cette grammaire est juste :
  - commentaires `*` et `/` ;
  - chaînes sur une seule ligne ;
  - `PIC` et niveaux ;
  - `*>` ;
  - bornes des blocs `EXEC` ;
  - mots CICS.
- **Grammaire Broadcom.** Elle est en EPL-2.0 : on peut la consulter, mais on n'en recopie rien.

### 5.8 Non vérifié ou à confirmer

- **Format réel d'un copier-coller depuis le comparateur RDz** : vérifié le 2026-11-27 sur une dizaine de sources réelles (environ 11 000 lignes), analysées en local. Rien de leur contenu n'est entré dans le dépôt. Constats :
  - UTF-8 sans BOM, fins de ligne CRLF ; la dernière ligne n'a pas toujours de fin de ligne ;
  - colonnes 1-6 toujours à blanc ; aucune ligne ne dépasse 72 caractères ; les colonnes 73-80 et les blancs de fin sont supprimés ;
  - aucune tabulation, aucune espace insécable ; environ 15 % de lignes vides ;
  - indicateur en colonne 7 : espace, `*` ou `D`. Les lignes `D` sont fréquentes (jusqu'à 20 % d'une source). Aucune ligne de suite `-`, aucun `/`, aucun `*>` dans l'échantillon ;
  - code écrit en minuscules ou en casse mixte ;
  - lettres accentuées (é, à, ô…) présentes, mais seulement dans les commentaires ;
  - marqueurs `:XXXXXX:` très fréquents, avec `COPY … REPLACING` ;
  - aucun `EXEC SQL` ni `EXEC CICS` dans l'échantillon.
- tree-sitter-cobol n'a été ni installé ni mesuré.
- Les temps viennent de Node, pas du navigateur.
- Les listes de mots Db2 et CICS sont identifiées, mais je ne les ai pas lues.

---

## 6. Tests

### 6.1 Vitest

**Vitest 5.1.2.**
- La 5.0.0 date du 2026-09-03. Elle exige Node `^22.12 || ^24 || >=26` et Vite 6.4 ou plus ([npm](https://www.npmjs.com/package/vitest), [annonce Vitest 5](https://vitest.dev/blog/vitest-5.html)).
- Elle durcit le *browser mode* : `toHaveTextContent` exige désormais une égalité exacte, et les mocks sont réinitialisés avant chaque test ([guide de migration](https://vitest.dev/guide/migration/)).

**Bonnes pratiques**
- **Deux projets** (`test.projects`) ([browser mode](https://vitest.dev/guide/browser/)) :
  - `unit`, en `environment: 'node'`, pour le diff, l'attribution des lignes, l'analyseur COBOL et le script CSP. C'est rapide et cela couvre l'essentiel ;
  - `dom`, en *browser mode*, avec `@vitest/browser-playwright` 5.1.2 sur Chromium, pour le module d'affichage et quelques composants Svelte (`vitest-browser-svelte`). Un vrai navigateur est préférable à jsdom, qui n'a ni mise en page ni `content-visibility`.
- **Tests de référence**
  - Ce sont des fichiers COBOL synthétiques, avec un résultat attendu relu.
  - Éviter les instantanés (*snapshots*) qu'on régénère sans les lire : un agent les met à jour sans vérifier.
- **Contrôles d'interface en CI :** `svelte-check --fail-on-warnings` et `tsc --noEmit`.

### 6.2 fast-check

**fast-check 4.11.0** (2026-11-21), avec **`@fast-check/vitest` 0.6.0**, dont la *peer dependency* est `vitest ^4.1.0 || ^5.0.0` ([README](https://www.npmjs.com/package/@fast-check/vitest)).

**Écrire une propriété**
- Avec `test.prop([fc.string(), …])('…', (a, …) => …)`, ou sous forme nommée, `test.prop({ a: fc.string() })`.
- Le mode « aléatoire ponctuel », `test('…', ({ g }) => …)`, convient pour introduire un peu de hasard sans multiplier les exécutions.

**Rejouer un échec.** En cas d'échec, fast-check affiche `seed` et `path` (vérifié : `{ seed: -910241636, path: "1:1:1:3:4" }`). Pour rejouer :
- passer `fc.configureGlobal({ seed })` et le `path` ([configuration](https://fast-check.dev/docs/configuration/)) ;
- ajouter le contre-exemple dans `examples`, pour qu'il devienne un test permanent ([fuzzing et rejeu](https://fast-check.dev/docs/advanced/fuzzing/)).

**Nombre d'exécutions**
- Garder `numRuns` modéré dans la CI habituelle.
- Prévoir un job nocturne avec beaucoup d'exécutions.
- Lancer chaque propriété longue dans son propre processus ([même source](https://fast-check.dev/docs/advanced/fuzzing/)).

**Propriétés du diff et de l'attribution.** Elles sont détaillées dans l'étude voisine ([§3](diff-net-algorithme-et-cas-de-test.md#3-stratégie-de-test)). Pour la stack, retenir :
- Appliquer le script d'édition à A redonne B.
- `diff(A, A)` ne contient aucune modification.
- Les paires appariées sont strictement croissantes et relient des lignes égales.
- Sans écart tiers, la base reconstituée est l'Avant de la première livraison.
- Un oracle différentiel, `git diff --no-index --histogram` lancé depuis Node en test, est possible, puisque git est un outil de développement et pas une dépendance d'exécution.

### 6.3 Playwright

**Playwright 1.65.1** (2026-11-13).

**Navigateurs.** Lancer les parcours sur les navigateurs cibles avec `channel: 'msedge'` et `channel: 'chrome'` ([doc Browsers](https://playwright.dev/docs/browsers)). Les mesures de cette note utilisent Edge 158 par `channel: 'msedge'`.

**Parcours minimaux**
1. Coller une chaîne synthétique, calculer, vérifier le diff net affiché, replier et déplier, naviguer au clavier.
2. Aucune requête réseau après le chargement ([§6.4](#64-vérifier-quil-ny-a-aucune-requête-réseau)).
3. Fonctionnement en `file://` ([§6.5](#65-tester-le-mode-file)).
4. **Rien n'est conservé.** Après un parcours complet, `localStorage`, `sessionStorage` et `indexedDB.databases()` sont vides. Ce test est nécessaire parce que `localStorage` fonctionne en `file://` ([§3.2](#32-pièges-en-file)).
5. **Aucune violation CSP**, sur tous les écrans. Ce parcours attrape les attributs `style` statiques interdits ([§2.4](#24-verdict-et-règles-dimplémentation)).

**Piège mesuré avec `page.evaluate()`.**
- `eval('1+1')` y réussit malgré la CSP, car le code évalué par Playwright via le protocole DevTools n'est pas soumis à la CSP de la page.
- `fetch` y reste en revanche bloqué.
- Pour tester `eval`, il faut donc du code de la page, ou le Worker.

### 6.4 Vérifier qu'il n'y a aucune requête réseau

Mesuré avec Edge 158 et Playwright 1.65.1 :

**Ce que voit l'événement `request`**
- Il apparaît pour une image, un `prefetch` ou un `EventSource` bloqués par la CSP, suivi de `requestfailed` avec l'erreur `csp`.
- Il apparaît aussi pour le chargement du Worker en `blob:`.
- Il **n'apparaît pas** pour un `fetch`, un `sendBeacon` ou un `WebSocket` bloqués par `connect-src` : Chromium les arrête avant la pile réseau.

Un test fondé sur le seul événement `request` ne suffit donc pas. Le test doit combiner :

1. **`context.on('request')`**, pour tous les onglets du contexte, popups comprises ([doc BrowserContext](https://playwright.dev/docs/api/class-browsercontext)).
   - Liste blanche : l'URL du document et les schémas `blob:` et `data:`.
   - Toute autre URL fait échouer le test, même si la requête a été bloquée, car la tentative compte comme un bug.
2. **`page.on('websocket')`** ([doc Network](https://playwright.dev/docs/network)).
3. **Les événements `securitypolicyviolation`**, collectés par un script installé avec `page.addInitScript()`. La liste doit être vide.
   - Ce script est injecté par Playwright et n'est pas soumis à la CSP (mesuré).
4. **La console.** Aucun message contenant « Content Security Policy ».
5. **Un témoin positif**, qui prouve que la CSP livrée est effective :
   - lancer `page.evaluate(() => fetch('https://example.com'))` ;
   - attendre un rejet `TypeError` et une violation `connect-src` (mesuré).
6. **`serviceWorkers: 'block'`** dans le contexte, pour qu'aucun service worker ne masque des requêtes (même doc).

### 6.5 Tester le mode `file://`

- Construire le fichier, puis `page.goto(pathToFileURL('dist/index.html').href)`. Cela fonctionne (mesuré).
- Couper le réseau avec l'option `offline: true` du contexte, ou `context.setOffline(true)` ([doc BrowserContext](https://playwright.dev/docs/api/class-browsercontext)).
- Rejouer le parcours complet, Worker compris. En `file://`, le Worker a pour origine `blob:null/…` ; c'est mesuré et c'est normal.

### 6.6 Tests visuels

**Utiles seulement en petit nombre.**

- **Limites**
  - Les captures dépendent de l'OS, des polices et du matériel. Il faut les générer dans l'environnement qui les compare ; leur nom contient le navigateur et la plateforme ([doc Snapshots](https://playwright.dev/docs/test-snapshots)).
  - La coloration et le diff se vérifient mieux et plus sûrement par des assertions sur le DOM : classes des jetons, marqueurs, numéros de ligne.
  - Un agent a tendance à régénérer une référence plutôt qu'à corriger un bug.
- **Usage recommandé**
  - Deux ou trois captures : vue côte à côte, vue unifiée, zone repliée.
  - Générées et comparées uniquement en CI Linux, avec `maxDiffPixels` et une feuille `stylePath` qui neutralise ce qui varie.

---

## 7. Déploiement

### 7.1 Workflow officiel

**Actions à utiliser**
- `actions/upload-pages-artifact` produit l'artefact. Celui-ci doit être une archive `tar` gzip, de 1 Go au plus ([README](https://github.com/actions/upload-pages-artifact)).
- `actions/deploy-pages` le publie, dans un job séparé qui a les permissions `pages: write` et `id-token: write`, et l'environnement `github-pages` ([README](https://github.com/actions/deploy-pages)).

**Réglage du dépôt.** Choisir « GitHub Actions » comme source de publication dans les réglages Pages ([doc GitHub](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site#publishing-with-a-custom-github-actions-workflow)).

**Versions.** Le [*starter workflow* officiel](https://github.com/actions/starter-workflows/blob/main/pages/static.yml) cite encore `checkout@v4`, `configure-pages@v5` et `upload-pages-artifact@v3`. Les dernières versions sont plus récentes :

| Action | Version | Date |
|---|---|---|
| `checkout` | v7.0.1 | 2026-07-20 |
| `setup-node` | v7.1.0 | 2026-10-08 |
| `upload-pages-artifact` | v5.0.0 | 2026-04-10 |
| `deploy-pages` | v5.0.1 | 2026-09-01 |
| `attest` | v4.2.2 | 2026-08-04 |

**Épinglage.** Épingler chaque action par SHA de commit complet, seule façon d'obtenir une version immuable ([GitHub, usage sûr des actions](https://docs.github.com/en/actions/reference/security/secure-use)). `configure-pages` est facultatif pour un site statique sans générateur. Les SHA ci-dessous ont été relevés le 2026-11-27.

```yaml
name: Pages
on:
  push:
    branches: [main]
  workflow_dispatch:
permissions:
  contents: read
concurrency:
  group: pages
  cancel-in-progress: false
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm run check          # svelte-check --fail-on-warnings + tsc --noEmit
      - run: npm test               # vitest run (projets unit + dom)
      - run: npm run build          # vite build, puis node scripts/csp.mjs dist/index.html
      - run: npx playwright install --with-deps chromium msedge
      - run: npx playwright test    # parcours, réseau, file://, CSP, persistance
      - run: |
          cp dist/index.html dist/netdiff.html
          (cd dist && sha256sum netdiff.html > netdiff.html.sha256)
      - uses: actions/upload-pages-artifact@fc324d3547104276b827a68afc52ff2a11cc49c9 # v5.0.0
        with:
          path: dist
  deploy:
    needs: build
    runs-on: ubuntu-latest
    permissions:
      pages: write
      id-token: write
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@368f82528645a54fb793d4d04e342629a3f51346 # v5.0.1
```

### 7.2 Rendre le même fichier téléchargeable

**Recommandation : publier le même fichier à deux endroits.**

1. **Sur Pages, sous un nom stable,** à côté de `index.html` : `netdiff.html` et son `netdiff.html.sha256`, octet pour octet identiques (workflow ci-dessus).
2. **En asset d'une GitHub Release** à chaque tag `v*`, avec une attestation de provenance.
   - `actions/attest` v4.2.2, avec `subject-path: dist/netdiff.html`.
   - Permissions requises : `id-token: write`, `attestations: write` et `artifact-metadata: write` ([README](https://github.com/actions/attest)).
   - Pour un dépôt public, l'attestation est signée par l'instance publique de Sigstore ([attest-build-provenance](https://github.com/actions/attest-build-provenance)).
   - Le relecteur vérifie le fichier avec `gh attestation verify netdiff.html -R jrazorx/NetDiff` ([doc GitHub](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations)).
   - C'est la preuve que le fichier ouvert en local est bien celui qui a été construit depuis le dépôt.

**Un lien dans l'application ?**
- `<a href="./netdiff.html" download>` fonctionne, car l'attribut `download` n'opère que pour une URL de même origine, `blob:` ou `data:` ([MDN `<a>`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/a)).
- En revanche, le clic fait une requête vers github.io après le chargement : voir le [point à trancher 5](#points-à-trancher).
- Ce qu'il ne faut pas faire : générer le téléchargement depuis le DOM courant (`outerHTML`). Le fichier ne serait pas identique à l'original, et il pourrait contenir du code collé et affiché, ce qui contredit l'ADR 0002.

---

## Annexe A. Versions relevées le 2026-11-27

Sources : `npm view <paquet> version time` et l'API GitHub `releases/latest`.

| Paquet | Version | Publiée le |
|---|---|---|
| typescript | 7.0.2 (`latest`), **6.0.3 retenue** | 2026-07-08 ; 2026-04-16 |
| vite | 8.4.0 | 2026-11-26 |
| svelte | 5.59.2 | 2026-11-25 |
| @sveltejs/vite-plugin-svelte | 7.3.2 (peer : `vite ^8`, `svelte ^5.46.4`) | 2026-11-23 |
| svelte-check | 4.7.8 (peer : `typescript ^5 \|\| ^6`) | 2026-11-01 |
| vite-plugin-singlefile | 2.3.4 | 2026-10-17 |
| vitest | 5.1.2 | 2026-11-25 |
| @vitest/browser-playwright | 5.1.2 | — |
| fast-check | 4.11.0 | 2026-11-21 |
| @fast-check/vitest | 0.6.0 | 2026-11-25 |
| @playwright/test / playwright | 1.65.1 | 2026-11-13 |
| react / react-dom | 19.3.1 | 2026-10-14 |
| preact | 11.2.0 | 2026-11-06 |
| solid-js | 2.0.4 (1.9.20 en `v1-latest`) | 2026-11-25 |
| lit | 3.3.3 | 2026-05-14 |
| vite-plugin-csp-guard | 4.0.1 | 2026-04-23 |
| wasm-bindgen (crates.io) | 0.2.130 | 2026-10-30 |
| Edge (poste de mesure) | 158.0.4370.45 | — |

## Annexe B. Protocole des mesures

**Où et avec quoi**
- Les mesures ont été faites hors du dépôt, dans un répertoire temporaire non versionné, avec Node 24.16.0, sous Windows 11.
- Navigateur : Edge 158 headless, piloté par Playwright 1.65.1 (`channel: 'msedge'`).
- Données synthétiques uniquement.

**Ce qui a été mesuré**

- **Frameworks** ([§2.2](#22-mesures)).
  - Une même application dans 10 variantes : TypeScript sans framework, avec et sans `content-visibility`, avec Trusted Types ; Svelte, naïf et hybride ; React, naïf et hybride ; Preact ; Solid 1.9 ; Lit.
  - Build Vite 8.4 + `vite-plugin-singlefile` 2.3.4, puis injection de la CSP par hashes.
  - Ouverture en `file://` et via un petit serveur `http://127.0.0.1`.
  - Mesures :
    - temps entre le clic et la fin du rendu de 50 000 lignes, après `requestAnimationFrame` puis `setTimeout` ;
    - temps de mise à jour après la saisie d'un caractère, la liste étant affichée ;
    - `JSHeapUsedSize` et `Nodes` lus par le protocole DevTools (`Performance.getMetrics`), sans GC forcé ;
    - événements `securitypolicyviolation` et requêtes Playwright.
  - 2 ou 3 exécutions par variante en `file://`, une en `http://`.
- **CSP.** Une page de sondes en `file://` teste :
  - les styles : attribut, CSSOM, `innerHTML`, feuilles construites, `<style>` injecté ;
  - les canaux de sortie : `sendBeacon`, `WebSocket`, `EventSource`, `prefetch`, formulaire ;
  - `eval`, `new Function` et WebAssembly ;
  - Trusted Types et la directive `webrtc`.
- **`file://`.** Une page teste un module externe, un import dynamique, un script classique, un module inline, des Workers par fichier, `blob:` et `data:`, et `localStorage`.
- **Histogram naïf.** Une implémentation jetable sur des lignes internées a été passée sur 20 états de 50 000 lignes, avec 2 % de modifications par transition.
  - Un diff prend 0,30 à 0,32 s, et une chaîne de 19 diffs 5,4 à 6,0 s.
  - C'est une borne haute : l'étude voisine mesure 0,8 à 1,2 s pour une chaîne avec une implémentation plus soignée.
- **Coloration COBOL.** Les mesures du [§5.3](#53-mesures) ont été faites sous Node 24.16.0, avec esbuild 0.28.2 (`--bundle --minify`) suivi d'un gzip.

**Limites**
- Ce sont des ordres de grandeur sur une seule machine, pas un benchmark rigoureux.
- Le mode headless ne montre pas les requêtes émises par le navigateur lui-même, comme celle de la favicon.
- Le rendu côte à côte n'a pas été mesuré.
