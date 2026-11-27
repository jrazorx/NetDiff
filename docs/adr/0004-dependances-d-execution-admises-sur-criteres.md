# Dépendances d'exécution admises sur critères

NetDiff écrit lui-même son diff ligne à ligne, l'affichage du diff et la coloration COBOL. Ce n'est pas une règle de principe : chaque morceau a été comparé aux librairies existantes, et notre code s'est montré à la fois plus adapté et plus simple à maintenir.

Une dépendance d'exécution, c'est-à-dire du code tiers embarqué dans la page, n'entre que si elle remplit cinq conditions :

- elle fait mieux que du code maison testé, pour ce besoin précis ;
- elle fonctionne sous la CSP stricte de l'ADR-0002 : ni `eval`, ni style inline, ni WebAssembly ;
- elle tient dans le fichier HTML unique ;
- sa licence est compatible avec MIT ;
- elle est figée à une version exacte.

Aujourd'hui, seul Svelte 5 les remplit. Les outils de build et de test ne sont pas concernés.

## Considered Options

Le détail des comparaisons est dans `docs/research/stack-technique.md` (§5) et `docs/research/diff-net-algorithme-et-cas-de-test.md`.

- **jsdiff pour le diff** : écarté. Il ne fait que du Myers, pas d'histogram. Et l'attribution des lignes a besoin du détail des correspondances.
- **Prism, highlight.js, CodeMirror ou Shiki pour la coloration** : écartés. Aucun ne gère à la fois les lignes `D`, les noms de paragraphes, le pseudo-texte `==…==` et les marqueurs `:XXXXXX:`. highlight.js et CodeMirror colorent tout le reste du fichier comme une chaîne dès qu'un littéral se poursuit sur la ligne suivante. Shiki, le plus proche, est environ 50 fois plus lent que notre analyseur, pèse au moins 199 Kio et oblige à maintenir une grammaire de 49 Ko faite d'expressions régulières.
- **Monaco pour l'affichage** : écarté. Il n'a pas de COBOL, et aucun composant existant ne sait afficher les chevauchements.

## Consequences

Tout code tiers tourne à côté du code collé, et la CSP ne ferme pas tous les canaux : ni les navigations, ni WebRTC. Chaque dépendance en moins, c'est du code en moins à auditer.

Il ne faut pas remplacer le diff ou l'analyseur COBOL par une librairie « pour simplifier » sans repasser les cinq critères. jsdiff ferait perdre l'histogram, et Prism les lignes `D`.
