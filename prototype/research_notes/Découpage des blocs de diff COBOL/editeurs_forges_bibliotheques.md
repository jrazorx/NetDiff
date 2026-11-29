# Présentation d'un bloc de lignes modifiées : éditeurs, forges et bibliothèques de diff

Notes de recherche (2026-11-29). Les sources primaires sont le code source lu sur la branche par défaut de chaque dépôt à cette date. Les numéros de ligne cités sont approximatifs et peuvent dériver. Tout ce qui est déduit ou secondaire est signalé comme tel.

Vocabulaire employé ici : un « bloc modifié » est une suite contiguë de lignes retirées suivie (ou entrelacée) d'une suite de lignes ajoutées, sans ligne inchangée entre elles. Exemple type : 2 lignes retirées, 3 lignes ajoutées. « Appariement » : décider quelle ligne retirée correspond à quelle ligne ajoutée, pour les poser côte à côte et/ou y calculer un diff intra-ligne.

---

## Q1. VS Code (éditeur de diff) : « line range mappings », « inner changes », alignement interne, legacy vs advanced

### Takeaway
VS Code n'apparie jamais les lignes d'un bloc une à une et n'utilise aucun seuil de similarité ligne à ligne. Le diff ligne ne fait correspondre que des lignes identiques (après trim). Chaque bloc est ensuite raffiné par **un seul diff caractère sur la tranche multi-ligne entière** (lignes concaténées avec `\n`). Les « line range mappings » finaux sont reconstruits à partir de ces changements caractère, si bien qu'un bloc peut être fusionné ou redécoupé. En vue côte à côte, l'alignement vertical à l'intérieur d'un bloc se cale sur les bornes des « inner changes ». Les seuils de similarité n'existent que pour la détection des déplacements (option expérimentale, désactivée par défaut).

### Cited Findings
**Choix de l'algorithme (legacy / advanced)**
- Le réglage `diffEditor.diffAlgorithm` accepte `'legacy'`, `'advanced'`, `'advanced-external'` (paquet externe `@vscode/diff`, JavaScript pur) et `'advanced-wasm'` (même paquet, WebAssembly). — [editorConfigurationSchema.ts](https://github.com/microsoft/vscode/blob/main/src/vs/editor/common/config/editorConfigurationSchema.ts)
- Valeurs par défaut : `diffAlgorithm: 'advanced'`, `maxComputationTime: 5000` (ms), `maxFileSize: 50` (Mo), `ignoreTrimWhitespace: true`, `experimental.showMoves: false`. — [diffEditor.ts (diffEditorDefaultOptions)](https://github.com/microsoft/vscode/blob/main/src/vs/editor/common/config/diffEditor.ts)
- `resolveLinesDiffComputer` associe `'legacy'` à `linesDiffComputers.getLegacy()` (`LegacyLinesDiffComputer`) et `'advanced'` à `getDefault()` (`DefaultLinesDiffComputer`). — [editorWebWorker.ts](https://github.com/microsoft/vscode/blob/main/src/vs/editor/common/services/editorWebWorker.ts) ; [linesDiffComputers.ts](https://github.com/microsoft/vscode/blob/main/src/vs/editor/common/diff/linesDiffComputers.ts)

**Algorithme « advanced » (`DefaultLinesDiffComputer._computeDiff`)**
- Les lignes sont hachées sur leur version **trimée** (`l.trim()`), avec un hachage parfait (Map texte → entier). Le diff ligne ne fait donc correspondre que des lignes identiques après trim. Il n'y a aucune notion de lignes « semblables ». — [defaultLinesDiffComputer.ts](https://github.com/microsoft/vscode/blob/main/src/vs/editor/common/diff/defaultLinesDiffComputer/defaultLinesDiffComputer.ts)
- Si `sequence1.length + sequence2.length < 1700`, VS Code utilise `DynamicProgrammingDiffing` avec un score d'égalité pondéré :
  - `1 + Math.log(1 + longueur)` pour deux lignes strictement identiques ;
  - `0.1` si ces lignes identiques sont vides ;
  - `0.99` si elles ne sont égales qu'après trim.

  Au-delà de 1700 lignes, il utilise `MyersDiffAlgorithm`. — [defaultLinesDiffComputer.ts](https://github.com/microsoft/vscode/blob/main/src/vs/editor/common/diff/defaultLinesDiffComputer/defaultLinesDiffComputer.ts)
- Post-traitement au niveau ligne :
  - `optimizeSequenceDiffs` appelle deux fois `joinSequenceDiffsByShifting` (décale les insertions/suppressions pures pour fusionner des diffs voisins), puis `shiftSequenceDiffs`. Celui-ci place les insertions/suppressions pures à la meilleure frontière ; au niveau ligne, le score de frontière vaut `1000 - (indentationAvant + indentationAprès)` (`LineSequence.getBoundaryScore`), avec `maxShiftLimit = 100`. — [heuristicSequenceOptimizations.ts](https://github.com/microsoft/vscode/blob/main/src/vs/editor/common/diff/defaultLinesDiffComputer/heuristicSequenceOptimizations.ts) ; [lineSequence.ts](https://github.com/microsoft/vscode/blob/main/src/vs/editor/common/diff/defaultLinesDiffComputer/lineSequence.ts)
  - `removeVeryShortMatchingLinesBetweenDiffs` **fusionne** deux diffs séparés par des lignes inchangées si le texte inchangé, espaces retirés, fait `<= 4` caractères **et** si l'un des deux diffs dépasse `5` éléments (lignes originales + lignes modifiées). La passe est répétée au plus 10 fois. Cette fonction ne découpe jamais un bloc : elle ne fait que fusionner. — [heuristicSequenceOptimizations.ts](https://github.com/microsoft/vscode/blob/main/src/vs/editor/common/diff/defaultLinesDiffComputer/heuristicSequenceOptimizations.ts)
- « Inner changes » (`refineDiff`) : le bloc entier, côté original comme côté modifié, devient une séquence de caractères `LinesSliceCharSequence`, c'est-à-dire les lignes concaténées avec un élément `'\n'` entre elles. Si `ignoreTrimWhitespace` est actif, les espaces de début et de fin de chaque ligne sont retirés. Le diff caractère utilise la programmation dynamique si `slice1.length + slice2.length < 500` caractères, sinon Myers. **Aucune ligne n'est donc appariée** : le diff caractère traverse les frontières de lignes. — [defaultLinesDiffComputer.ts (refineDiff)](https://github.com/microsoft/vscode/blob/main/src/vs/editor/common/diff/defaultLinesDiffComputer/defaultLinesDiffComputer.ts) ; [linesSliceCharSequence.ts](https://github.com/microsoft/vscode/blob/main/src/vs/editor/common/diff/defaultLinesDiffComputer/linesSliceCharSequence.ts)
- Heuristiques caractère appliquées dans l'ordre par `refineDiff` (source : [heuristicSequenceOptimizations.ts](https://github.com/microsoft/vscode/blob/main/src/vs/editor/common/diff/defaultLinesDiffComputer/heuristicSequenceOptimizations.ts)) :
  1. `optimizeSequenceDiffs` (décalages). Score de frontière caractère : `Separator 30`, `End 10`, `LineBreakCR/LF 10`, `Space 3`, `Other 2`, lettres et chiffres `0`. On ajoute `+10` si la catégorie change et `+1` pour une transition minuscule → majuscule. — source supplémentaire : [linesSliceCharSequence.ts (getBoundaryScore)](https://github.com/microsoft/vscode/blob/main/src/vs/editor/common/diff/defaultLinesDiffComputer/linesSliceCharSequence.ts)
  2. `extendDiffsToEntireWordIfAppropriate` : étend le changement au mot entier si les caractères égaux de ce mot (côtés 1 + 2) font moins des **2/3** de la longueur totale du mot (côtés 1 + 2). Une seconde passe sur les sous-mots, forcée, n'a lieu que si `options.extendToSubwords`.
  3. `removeShortMatches` : fusionne deux changements séparés par `<= 2` caractères inchangés.
  4. `removeVeryShortMatchingTextBetweenLongDiffs` : fusionne deux changements séparés par un texte inchangé court. Conditions : `<= 5` lignes, `<= 500` caractères, texte trimé `<= 20` caractères et sur une seule ligne. Il faut en plus que les changements voisins soient « longs », selon une formule ad hoc avec plafond `max = 2*40+50`, exposants 1,5 et facteur 1,3 (le code porte même le commentaire « TODO: Maybe a neural net… »). Enfin, un préfixe ou suffixe de ligne de `<= 3` caractères non blancs est marqué comme modifié si le changement dépasse `100` caractères.
- Reconstruction des blocs : `lineRangeMappingFromRangeMappings` convertit chaque changement caractère en plage de lignes (`getLineRangeMapping`). Il **regroupe** ensuite les changements dont les plages de lignes se recoupent ou se touchent (`intersectsOrTouches`). Une assertion exige qu'il reste au moins une ligne inchangée entre deux `DetailedLineRangeMapping` successifs. — [rangeMapping.ts](https://github.com/microsoft/vscode/blob/main/src/vs/editor/common/diff/rangeMapping.ts)

**Affichage côte à côte (alignement à l'intérieur d'un bloc)**
- `computeRangeAlignment(..., innerHunkAlignment)` est appelée avec `innerHunkAlignment = renderSideBySide`. Pour chaque inner change d'un bloc :
  - s'il commence après la colonne 1 des deux côtés (« There is some unmodified text on this line before the diff »), une alignement est émise entre ses lignes de début ;
  - s'il se termine avant la fin de la ligne originale, une alignement est émise entre ses lignes de fin.

  La fin du bloc est toujours alignée (`forceAlignment`). Les écarts de hauteur sont comblés par des « view zones » (remplissage). — [diffEditorViewZones.ts (computeRangeAlignment)](https://github.com/microsoft/vscode/blob/main/src/vs/editor/browser/widget/diffEditor/components/diffEditorViewZones/diffEditorViewZones.ts)

**Algorithme « legacy »**
- `LineChange.createFromDiffResult` ne calcule les changements caractère que si `0 < originalLength < 20` **et** `0 < modifiedLength < 20` lignes. Au-delà, le bloc est affiché sans détail intra-ligne. Le diff caractère porte sur la séquence de caractères de **tout** le bloc (`createCharSequence(startIndex, endIndex)`). — [legacyLinesDiffComputer.ts](https://github.com/microsoft/vscode/blob/main/src/vs/editor/common/diff/legacyLinesDiffComputer.ts)
- `postProcessCharChanges` fusionne deux changements caractère séparés par moins de `MINIMUM_MATCHING_CHARACTER_LENGTH = 3` caractères. Le calcul caractère est arrêté au plus tard après 5 s (`Math.min(maxComputationTime, 5000)`, commentaire « never run after 5s for character changes »). — [legacyLinesDiffComputer.ts](https://github.com/microsoft/vscode/blob/main/src/vs/editor/common/diff/legacyLinesDiffComputer.ts)

**Déplacements (`computeMovedLines`, option `experimental.showMoves`)**
- Suppressions pures et insertions pures de `>= 3` lignes : leur similarité vaut `1 - Σ|histoA − histoB| / (totalA + totalB)`. Les histogrammes portent sur les caractères, `\n` compris (`LineRangeFragment.computeSimilarity`). Le déplacement est retenu si la similarité dépasse **`0.90`**. — [computeMovedLines.ts](https://github.com/microsoft/vscode/blob/main/src/vs/editor/common/diff/defaultLinesDiffComputer/computeMovedLines.ts) ; [utils.ts](https://github.com/microsoft/vscode/blob/main/src/vs/editor/common/diff/defaultLinesDiffComputer/utils.ts)
- Extension d'un déplacement vers le haut ou le bas : `areLinesSimilar` exige que le nombre de caractères non blancs communs (diff Myers) divisé par le nombre de caractères non blancs de la ligne la plus longue soit **`> 0.6`**, et que cette ligne fasse `> 10` caractères. Deux lignes de plus de `300` caractères chacune ne sont jamais jugées similaires. Les déplacements trop courts sont filtrés : il faut un texte trimé `>= 15` caractères et au moins 2 lignes de `>= 2` caractères. — [computeMovedLines.ts](https://github.com/microsoft/vscode/blob/main/src/vs/editor/common/diff/defaultLinesDiffComputer/computeMovedLines.ts)

### Inferences
- Exemple 2 retirées / 3 ajoutées : VS Code affiche un seul bloc. Les zones colorées intra-ligne viennent d'un diff caractère sur « l1\nl2 » contre « m1\nm2\nm3 ». Un fragment de l1 peut donc correspondre à un fragment de m2 sans qu'aucune règle positionnelle ne l'impose. Le diff est global et monotone, sans croisement.
- Le découpage final des blocs dépend du diff caractère, car les « line range mappings » sont reconstruits depuis les inner changes. Un bloc fusionné par `removeVeryShortMatchingLinesBetweenDiffs` (par exemple à travers une ligne `}`) peut ressortir découpé si la ligne intermédiaire reste intacte au niveau caractère. L'assertion « There has to be an unchanged line in between » le laisse entendre. Je ne l'ai pas vérifié par un test.
- VS Code ne supprime jamais le diff intra-ligne parce que les lignes seraient « trop différentes ». Seules des limites de taille ou de temps s'appliquent : plus de 20 lignes en legacy, timeout dans les deux modes. Le mode advanced passe de la programmation dynamique à Myers au-delà de 500 caractères, ce qui change la qualité du résultat mais ne le supprime pas.

### Gaps
- Je n'ai pas examiné le paquet externe `@vscode/diff` (modes `advanced-external` et `advanced-wasm`). J'ignore s'il reprend les mêmes heuristiques.
- Je n'ai pas lu le code de `DynamicProgrammingDiffing` lui-même (bonus aux correspondances consécutives). Le commentaire de `computeDiffWithRawChanges` indique que « the small-slice display algorithm favors consecutive matches over the longest common subsequence ».

---

## Q2. GitHub, vue côte à côte (« split ») : appariement des lignes et surlignage des mots

### Takeaway
GitHub ne publie pas son algorithme et aucune source officielle ne décrit l'appariement. Une observation empirique sur la charge JSON de 13 pages de commit indique une règle identique à `diff-highlight` et à GitLab. **Le surlignage des mots n'existe que si le bloc a autant de lignes retirées que d'ajoutées**, sans doute avec appariement par position. Il est absent dans 100 % des blocs déséquilibrés observés (54/54), même quand les lignes sont manifestement apparentées. Aucun seuil de similarité n'est visible : des paires très différentes, avec un ratio difflib de 0,24, sont surlignées. En revanche, les lignes très longues ne le sont pas.

### Cited Findings
- Billet officiel de 2014 (Adam Roben, mis à jour le 6 décembre 2019) : GitHub y annonce que les commits, les vues de comparaison et les pull requests « highlight individual changed words instead of the entire changed section », et que cela fonctionne aussi en vue split. Le billet ne dit rien sur l'appariement ni sur la suppression du surlignage. — [GitHub Blog, « Better Word Highlighting in Diffs »](https://github.blog/news-insights/the-library/better-word-highlighting-in-diffs/)
- **Observation empirique (méthode personnelle, pas une documentation)**. J'ai téléchargé les pages `https://github.com/<owner>/<repo>/commit/<sha>?diff=split` et analysé le JSON embarqué `"diffLines"`. Chaque ligne y porte un `type` (`DELETION`, `ADDITION` ou `CONTEXT`), son `text` et un `html` où les mots modifiés sont entourés de `<span class="x x-first x-last">`. J'ai défini un « bloc » comme une suite de DELETION suivie d'ADDITION entre deux lignes CONTEXT. Commits analysés :
  - python/cpython : [2373d43](https://github.com/python/cpython/commit/2373d433829b218fbc960778be9b9551c45659b1), [49a344e](https://github.com/python/cpython/commit/49a344e67cd81fdf5bd16669c9ea65c47003a969), [9d66e0c](https://github.com/python/cpython/commit/9d66e0c974531a48e35b092ca22b6d6c52709618), [a32f37e](https://github.com/python/cpython/commit/a32f37ed99a37d188897b6071020007ec91cdb29), [4f74347](https://github.com/python/cpython/commit/4f743475513252227e730dad2a106a684c65b5ba), [6e8fc18](https://github.com/python/cpython/commit/6e8fc180ab27d2d5eec54e2e84a019771e1dcff5) ;
  - microsoft/vscode : [5237fbd](https://github.com/microsoft/vscode/commit/5237fbdc261841a36da715e64f90291654bfbbae), [5b559f5](https://github.com/microsoft/vscode/commit/5b559f54b08a9ba295c1411b1025dd05a6b38f9e), [5f6f4d9](https://github.com/microsoft/vscode/commit/5f6f4d9b6fcb8bf03308aa9a4a0fe85610694ca9), [6c61c4b](https://github.com/microsoft/vscode/commit/6c61c4b6da58cf850ce332db40fe979e76f953e8), [7f699fc](https://github.com/microsoft/vscode/commit/7f699fc83cead2d9e0ceb501ca66340023907646), [ce839be](https://github.com/microsoft/vscode/commit/ce839be1767bf3b8908b530a5c3411c05bc8f04a) ;
  - jrazorx/NetDiff : [1d8c86a](https://github.com/jrazorx/NetDiff/commit/1d8c86a105e387eff296a0a820370725573ca212?diff=split).

  Résultats :
  - blocs à nombres **égaux** (1→1, 2→2, 3→3) : 73 blocs avec surlignage. Sur 89 paires, 86 sont surlignées et 3 ne le sont pas ; ces 3 paires ont des lignes de 856 à 1329 caractères ;
  - blocs à nombres **inégaux** (1→2, 1→3, 2→1, 2→3, 3→5, 5→3, 4→7, 11→4, 21→15…) : **0 bloc surligné sur 54**.
- Exemple 2→3 de `GLOSSARY.md` dans le commit 1d8c86a : « Deux livraisons successives d'une chaîne séparées par un écart tiers vide. » devient « Deux change sets successifs d'une chaîne séparés par un écart tiers vide. C'est le sens… ». Ni la ligne retirée ni la ligne ajoutée ne reçoivent de `<span class="x …">`. Dans le même commit, un bloc 2→2 voisin est surligné mot à mot. — [commit 1d8c86a, vue split](https://github.com/jrazorx/NetDiff/commit/1d8c86a105e387eff296a0a820370725573ca212?diff=split)
- Pas de seuil de similarité apparent. Des paires 1→1 de ratio `SequenceMatcher` 0,24 (« return result.content; » → « return result.content.flatMap(…) », 25 et 180 caractères) ou 0,38 sont surlignées. La plus longue ligne surlignée de l'échantillon fait 584 caractères ; la plus courte non surlignée, 856. — mesures personnelles sur les commits ci-dessus ([5f6f4d9](https://github.com/microsoft/vscode/commit/5f6f4d9b6fcb8bf03308aa9a4a0fe85610694ca9), [9d66e0c](https://github.com/python/cpython/commit/9d66e0c974531a48e35b092ca22b6d6c52709618), [ce839be](https://github.com/microsoft/vscode/commit/ce839be1767bf3b8908b530a5c3411c05bc8f04a)).
- Source secondaire, non vérifiée : la documentation d'un crate Rust tiers (`lumen`) décrit un rendu « GitHub-style » qui place côte à côte, sur la même rangée, les suppressions consécutives et les insertions consécutives. Je ne connais cette description que par le résumé d'un moteur de recherche. — [lumen, diff_algo.rs (docs.rs)](https://docs.rs/crate/lumen/latest/source/src/command/diff/diff_algo.rs)

### Inferences
- La règle observée ressemble à celle de GitLab (`PairSelector`, Q3) et de git `diff-highlight` (Q4) : surlignage seulement si N retirées sont suivies de N ajoutées, avec la k-ième retirée comparée à la k-ième ajoutée. Avec N=1 la paire est triviale. Pour N>1, l'appariement par position est déduit, non démontré : les paires surlignées de l'échantillon sont cohérentes avec l'ordre des lignes, mais je n'ai pas testé de cas piège.
- Le plafond de longueur se situe entre 585 et 856 caractères. Je ne connais pas la valeur exacte ; 500 comme chez GitLab est exclu, puisqu'une ligne de 584 caractères a été surlignée.
- En vue split, la disposition des rangées (k-ième retirée à côté de la k-ième ajoutée, cellules vides pour le surplus) est très probablement positionnelle. Elle est calculée côté client et je ne l'ai pas observée directement.

### Gaps
- Le code est fermé : aucune source primaire sur l'algorithme de surlignage (mots ou caractères), le plafond de longueur exact ou la disposition des rangées split.
- L'échantillon est petit (13 commits) et limité aux pages de commit. La vue « Files changed » des pull requests pourrait suivre une autre implémentation, ce que je n'ai pas vérifié.

---

## Q3. GitLab : appariement (PairSelector), diff intra-ligne (InlineDiff/CharDiff), vue parallèle

### Takeaway
GitLab sépare deux mécanismes. (1) Le **surlignage intra-ligne** : il n'apparie que les blocs à nombres égaux (N `-` suivis de N `+` entre deux lignes inchangées), **par position**. Il calcule alors un diff caractère `diff_match_patch` avec `diff_cleanupSemantic`, sans seuil de similarité, mais avec des plafonds de longueur (500 caractères) et de coût. (2) La **vue parallèle** : elle pose la k-ième ligne retirée à côté de la k-ième ajoutée, quelle que soit leur ressemblance, et laisse le surplus face à une case vide.

### Cited Findings
- Le code GitLab a été lu dans le miroir GitHub `gitlabhq/gitlabhq` : la récupération directe sur gitlab.com échouait pour certains fichiers. Les chemins sont identiques dans `gitlab-org/gitlab`.
- `Gitlab::Diff::PairSelector::LINE_PAIRS_PATTERN` est une expression régulière récursive sur la chaîne des préfixes de lignes (`' '`, `'-'`, `'+'`). Elle reconnaît « a run of deleted lines followed by the same number of added lines ». Le bloc doit commencer au début de la chaîne ou après une ligne inchangée (`(?:\A|\s)`) et se terminer avant une ligne inchangée ou à la fin (`(?=\s|\z)`). Pour `---+++`, elle renvoie les paires `[i, i + changed_line_count]` : la ligne 0 avec la 3, la 1 avec la 4, la 2 avec la 5. — [lib/gitlab/diff/pair_selector.rb](https://github.com/gitlabhq/gitlabhq/blob/master/lib/gitlab/diff/pair_selector.rb)
- `Gitlab::Diff::Highlight#populate_marker_ranges` parcourt les paires du `PairSelector`. Il ignore une paire si l'une des deux lignes dépasse `MAX_INLINE_DIFF_LINE_LENGTH = 500` caractères. Il arrête le calcul quand le coût cumulé (somme de `old_length * new_length`) dépasse `MAX_INLINE_DIFF_COST_PER_FILE = 6_000_000`. C'est un plafond « souple » : la paire qui franchit le seuil est encore surlignée. — [lib/gitlab/diff/highlight.rb](https://gitlab.com/gitlab-org/gitlab/-/blob/master/lib/gitlab/diff/highlight.rb)
- `Gitlab::Diff::InlineDiff#inline_diffs` ne calcule rien si l'ancienne ligne est vide (« Skip inline diff if empty line was replaced with content »). Sinon il délègue à `CharDiff`. — [lib/gitlab/diff/inline_diff.rb](https://github.com/gitlabhq/gitlabhq/blob/master/lib/gitlab/diff/inline_diff.rb)
- `Gitlab::Diff::CharDiff#generate_diff` appelle `diff_match_patch.diff_main(old, new)` puis `diff_cleanupSemantic`. Il s'agit d'un diff **caractère** avec nettoyage sémantique, sans tokenisation en mots. Le résultat est converti en `MarkerRange` (suppressions et additions). — [lib/gitlab/diff/char_diff.rb](https://github.com/gitlabhq/gitlabhq/blob/master/lib/gitlab/diff/char_diff.rb)
- Vue parallèle côté serveur (`Gitlab::Diff::ParallelDiff.parallelize`) : chaque ligne retirée crée une rangée `{left: line, right: nil}` et mémorise `free_right_index`. Chaque ligne ajoutée se place à droite de la première rangée gauche encore libre, sinon elle crée une rangée `{left: nil, right: line}`. Une ligne inchangée remet `free_right_index` à zéro. — [lib/gitlab/diff/parallel_diff.rb](https://github.com/gitlabhq/gitlabhq/blob/master/lib/gitlab/diff/parallel_diff.rb)
- La même logique existe côté client dans `parallelizeDiffLines` (`freeRightIndex`), avec en plus le traitement des conflits (`isConflictOur` et `isConflictTheir`). — [app/assets/javascripts/diffs/store/utils.js](https://github.com/gitlabhq/gitlabhq/blob/master/app/assets/javascripts/diffs/store/utils.js)

### Inferences
- Exemple 2 retirées / 3 ajoutées : en vue parallèle, GitLab affiche les rangées (r1|a1), (r2|a2), (∅|a3), sans **aucun** surlignage intra-ligne, puisque le motif `-+` à nombres égaux ne correspond pas à `--+++`. Pour 2→2, il surligne r1/a1 et r2/a2 par position, même si r1 ressemble davantage à a2.
- GitLab ne connaît pas de notion « lignes trop différentes » : seules la longueur, le coût et la ligne vide suppriment le surlignage. `diff_cleanupSemantic` limite le bruit en regroupant les petites égalités, mais il ne supprime pas le surlignage d'une paire sans rapport.

### Gaps
- Je n'ai pas examiné le nouveau rendu « Rapid Diffs » de GitLab, ni s'il réutilise `ParallelDiff` et `PairSelector`.
- Je n'ai pas cherché la documentation officielle de docs.gitlab.com sur ces seuils ; je n'ai lu que le code.

---

## Q4. git : `--word-diff`, `--color-moved`, `contrib/diff-highlight`, et ce que git ne fait pas

### Takeaway
git de base n'apparie aucune ligne et ne surligne rien à l'intérieur d'une ligne. `--word-diff` concatène toutes les lignes `-` et toutes les lignes `+` d'un même groupe et fait un diff de mots sur l'ensemble, sans appariement. `contrib/diff-highlight` n'agit **que** sur les blocs à nombres égaux, apparie **par position** et surligne entre le préfixe commun et le suffixe commun, sans vrai diff de caractères. `--color-moved` détecte des blocs déplacés d'au moins 20 caractères alphanumériques.

### Cited Findings
- `DiffHighlight.pm::show_hunk` passe le bloc sans modification si l'un des côtés est vide, puis : « If we have mismatched numbers of lines on each side, we could try to be clever and match up similar lines. But for now we are simple and stupid, and only handle multi-line hunks that remove and add the same number of lines. » Quand les nombres sont égaux, la boucle appelle `highlight_pair($a->[$i], $b->[$i])`. — [contrib/diff-highlight/DiffHighlight.pm](https://github.com/git/git/blob/master/contrib/diff-highlight/DiffHighlight.pm)
- `highlight_pair` cherche le préfixe commun et le suffixe commun (en ignorant les codes couleur ANSI) et surligne tout ce qui est entre les deux. `is_pair_interesting` ne surligne pas si le préfixe consomme toute la ligne, ni si préfixe et suffixe sont « ennuyeux » ; c'est la règle « don't highlight if the whole line would be highlighted » du README. — [DiffHighlight.pm](https://github.com/git/git/blob/master/contrib/diff-highlight/DiffHighlight.pm) ; [README](https://github.com/git/git/blob/master/contrib/diff-highlight/README)
- Le README le reconnaît : « It will only highlight hunks in which the number of removed and added lines is the same, and it will pair lines within the hunk by position… This is simple and tends to work well in practice. » Il préfère un seul « blob » surligné à un diff de caractères exact. Il cite un cas pathologique (`-one -two -three -four` / `+two 2 +three 3 +four 4 +five 5`) où l'appariement par position compare « two » à « three 3 », et conclut : « would probably involve pre-matching the lines into pairs according to some heuristic ». — [contrib/diff-highlight/README](https://github.com/git/git/blob/master/contrib/diff-highlight/README)
- `--word-diff` : « operates by taking the same line-by-line diff that is produced without the option and computing word-by-word changes within each hunk. » Par défaut, un mot est une suite de caractères non blancs. `--word-diff-regex` redéfinit le mot, et ce qui reste entre deux correspondances est ignoré. — [Documentation/diff-options.adoc](https://github.com/git/git/blob/master/Documentation/diff-options.adoc) ; [git-scm.com/docs/git-diff](https://git-scm.com/docs/git-diff)
- Implémentation : dans `diff.c`, quand `diff_words` est actif, chaque ligne `-` est ajoutée au tampon `diff_words->minus` et chaque ligne `+` au tampon `plus` (`diff_words_append`). Ces tampons sont vidés (`diff_words_flush`) à l'en-tête de bloc suivant ou à une ligne de contexte. — [diff.c](https://github.com/git/git/blob/master/diff.c)
- `--color-moved` connaît les modes `no`, `default`=`zebra`, `plain`, `blocks` (« Blocks of moved text of at least 20 alphanumeric characters are detected greedily »), `zebra` et `dimmed-zebra`. Dans `diff.c`, le seuil s'appelle `COLOR_MOVED_MIN_ALNUM_COUNT`. — [diff-options.adoc](https://github.com/git/git/blob/master/Documentation/diff-options.adoc) ; [diff.c](https://github.com/git/git/blob/master/diff.c)
- Algorithmes de diff ligne disponibles : `--minimal`, `--patience`, `--histogram`, `--anchored=<text>` (variante de patience). `--indent-heuristic` est actif par défaut (« shifts diff hunk boundaries to make patches easier to read »). — [diff-options.adoc](https://github.com/git/git/blob/master/Documentation/diff-options.adoc)

### Inferences
- git ne fait **pas** : d'appariement de lignes par similarité dans un bloc, de surlignage intra-ligne en sortie par défaut, ni de découpage d'un bloc en sous-blocs. Patience, histogram et l'heuristique d'indentation changent quelles lignes identiques servent d'ancres, donc les frontières des blocs, mais pas la présentation à l'intérieur d'un bloc.
- Avec `--word-diff`, un bloc 2→3 donne un seul flux de mots où l'on ne sait plus quelle ligne correspond à quelle autre. Le README de diff-highlight le reproche explicitement à `--color-words` (« loses the line structure »).

### Gaps
- Je n'ai pas lu en détail l'algorithme de diff de mots de `diff_words_show` (xdiff sur des listes de mots).

---

## Q5. delta (dandavison/delta) : `max-line-distance` et inférence des paires « homologues »

### Takeaway
delta est le seul outil étudié qui apparie les lignes d'un bloc **par similarité**. L'algorithme est glouton et conserve l'ordre. Pour chaque ligne retirée, prise dans l'ordre, delta cherche la première ligne ajoutée restante dont la distance est `<= max-line-distance` (défaut **0.6**). Les lignes ajoutées sautées au passage restent seules. La distance est `(supprimé + inséré) / (supprimé + inséré + 2 × commun)`, mesurée en largeur d'affichage des sections de jetons alignées. Elle vaut donc `1 − ratio` au sens de difflib : un seuil de 0.6 revient à une similarité d'au moins 0.4. La vue côte à côte utilise directement cet alignement.

### Cited Findings
- Option : `#[arg(long = "max-line-distance", default_value = "0.6")]`, avec la documentation « the maximum distance (0.0 - 1.0) between two lines for them to be inferred to be homologous. Homologous line pairs are highlighted according to the deletion and insertion operations transforming one into the other. » — [src/cli.rs](https://github.com/dandavison/delta/blob/main/src/cli.rs)
- `--word-diff-regex` vaut par défaut `\w+`. La doc conseille, pour un comportement plus proche de `git --word-diff`, `--word-diff-regex="\S+" --max-line-distance=1.0`. — [src/cli.rs](https://github.com/dandavison/delta/blob/main/src/cli.rs)
- `infer_edits` : la boucle `'minus_lines_loop` parcourt les lignes retirées. Pour chacune, elle examine les lignes ajoutées à partir de `plus_index`, construit un `align::Alignment` sur les jetons et calcule `annotate(...)`, qui renvoie la distance. La paire est acceptée si `distance <= max_line_distance`, ou si les deux côtés ont le même nombre de lignes et `distance <= max_line_distance_for_naively_paired_lines`. Les lignes ajoutées déjà rejetées sont alors émises seules (`(None, Some(plus_index))`), puis on passe à la ligne retirée suivante (commentaire « Greedy: move on to the next minus line »). Une ligne retirée sans homologue est émise seule (`(Some(minus_index), None)`). — [src/edits.rs](https://github.com/dandavison/delta/blob/main/src/edits.rs)
- Distance : pour une section Deletion ou Insertion, `d_numer += n` et `d_denom += n`. Pour une section NoOp, `d_denom += 2*n`. Ici `n = UnicodeWidthStr::width(section.trim())`, et `compute_distance = d_numer / d_denom`. — [src/edits.rs (annotate, compute_distance)](https://github.com/dandavison/delta/blob/main/src/edits.rs)
- Tokenisation (`tokenize`) : chaque correspondance de la regex forme un jeton ; le texte intercalaire est découpé en graphèmes, un jeton par caractère. Coûts d'alignement : `DELETION_COST = 2`, `INSERTION_COST = 2`, `INITIAL_MISMATCH_PENALTY = 1` (« extra cost for starting a new group of changed tokens »). C'est une programmation dynamique avec pénalité d'ouverture de groupe. — [src/edits.rs](https://github.com/dandavison/delta/blob/main/src/edits.rs) ; [src/align.rs](https://github.com/dandavison/delta/blob/main/src/align.rs)
- `max_line_distance_for_naively_paired_lines` vient de la variable d'environnement `DELTA_EXPERIMENTAL_MAX_LINE_DISTANCE_FOR_NAIVELY_PAIRED_LINES` et vaut **0.0** par défaut (`unwrap_or(0.0)`). — [src/config.rs](https://github.com/dandavison/delta/blob/main/src/config.rs) ; [src/env.rs](https://github.com/dandavison/delta/blob/main/src/env.rs)
- `get_diff_style_sections` appelle `infer_edits`. Le `line_alignment` obtenu est passé à `side_by_side::paint_minus_and_plus_lines_side_by_side`, et `make_lines_have_homolog` indique quelles lignes ont un homologue. — [src/paint.rs](https://github.com/dandavison/delta/blob/main/src/paint.rs) ; [src/features/side_by_side.rs](https://github.com/dandavison/delta/blob/main/src/features/side_by_side.rs)

### Inferences
- Exemple 2→3 où r1 ≈ a2 et r2 ≈ a3 : r1 est comparée à a1 (rejetée) puis à a2 (acceptée), et a1 est émise seule. r2 est ensuite comparée à a3. En côte à côte, on obtient (∅|a1), (r1|a2), (r2|a3). C'est exactement le « pre-matching » que réclame le README de diff-highlight.
- Limites de l'approche gloutonne : la première ligne ajoutée sous le seuil gagne, même si une meilleure se trouve plus bas. Une ligne retirée qui s'apparie loin « consomme » toutes les lignes ajoutées intermédiaires, qui deviennent orphelines. Le coût est O(retirées × ajoutées) alignements par bloc, sans fenêtre.
- delta ne supprime pas le surlignage d'une paire « trop différente » : une telle paire n'est simplement pas appariée, et les deux lignes s'affichent entières comme suppression et ajout.

### Gaps
- Je n'ai pas retrouvé de documentation ou de discussion expliquant le choix de 0.6.

---

## Q6. Python difflib : `Differ._fancy_replace` (seuil 0,75), `SequenceMatcher.ratio`, junk, `HtmlDiff`

### Takeaway
`Differ` est la référence « historique » de l'appariement par similarité. Dans un bloc `replace`, il cherche une paire de lignes de `ratio() > 0.75` (`0.74999` depuis 3.14), la sort avec des marques intra-ligne `?` et traite le reste comme remplacement brut. Jusqu'à Python 3.13, l'algorithme cherche la meilleure paire globale puis se rappelle récursivement de part et d'autre de cette paire. Depuis 3.14, c'est un balayage glouton non récursif dans une fenêtre de ±10 lignes. `HtmlDiff` pose côte à côte les paires similaires avec marquage intra-ligne. Il pose les autres lignes **par position** (k-ième retirée face à la k-ième ajoutée), surlignées en entier, avec des lignes vides de remplissage.

### Cited Findings
- `SequenceMatcher.ratio()` vaut `2.0*M / T` (M = éléments appariés, T = total des deux séquences). `real_quick_ratio()` et `quick_ratio()` sont des majorants bon marché. — [Lib/difflib.py](https://github.com/python/cpython/blob/main/Lib/difflib.py)
- Heuristique « autojunk » : si la séquence b a `n >= 200` éléments, tout élément qui apparaît plus de `n // 100 + 1` fois est traité comme « populaire » et ignoré. — [Lib/difflib.py (SequenceMatcher.__chain_b)](https://github.com/python/cpython/blob/main/Lib/difflib.py)
- Junk par défaut : `Differ(linejunk=None, charjunk=None)`. En revanche, `ndiff`, `_mdiff` et `HtmlDiff` utilisent `charjunk=IS_CHARACTER_JUNK` (espace ou tabulation). `IS_LINE_JUNK` désigne une ligne vide ou ne contenant qu'un `#`. — [Lib/difflib.py](https://github.com/python/cpython/blob/main/Lib/difflib.py)
- `Differ.compare` : `SequenceMatcher(self.linejunk, a, b)` sur les lignes. Les opcodes `replace` passent par `_fancy_replace` ; `delete`, `insert` et `equal` passent par `_dump`. — [Lib/difflib.py](https://github.com/python/cpython/blob/main/Lib/difflib.py)
- **Python ≤ 3.13** : `best_ratio, cutoff = 0.74, 0.75`. La recherche porte sur toutes les paires (i, j) du bloc, en sautant les lignes identiques mais en mémorisant la première (`eqi`, `eqj`), car « identical lines must be junk lines ». Si aucune paire n'atteint `cutoff` et qu'il n'existe pas de paire identique, c'est `_plain_replace`. S'il existe une paire identique, elle sert de point de synchronisation. Sinon la meilleure paire est émise avec ses marques `^`, `-`, `+`, puis `_fancy_helper` rappelle `_fancy_replace` **récursivement** avant et après. — [Lib/difflib.py, branche 3.13](https://github.com/python/cpython/blob/3.13/Lib/difflib.py)
- **Python 3.14 et suivants (main)** : `cutoff = 0.74999` et `WINDOW = 10`. Pour chaque ligne j de b, la recherche ne porte que sur les i de `[max(aequiv − 10, dump_i), min(aequiv + 10 + 1, ahi))`, où `aequiv = alo + (j − blo)` est la position « diagonale ». Le meilleur ratio `> cutoff` y est retenu. Dès qu'une paire est trouvée, la paire est émise après le remplacement brut de ce qui la précède, puis on continue. Il n'y a plus de récursion : `_fancy_helper` appelle `_plain_replace`. Le commentaire renvoie à cpython#119105 (récursion profonde et temps cubique) et précise que « more pathological cases prompted removing recursion entirely ». — [Lib/difflib.py (main)](https://github.com/python/cpython/blob/main/Lib/difflib.py) ; [cpython issue #119105](https://github.com/python/cpython/issues/119105)
- `_plain_replace` émet d'abord le côté le plus court (« reduces the burden on short-term memory »). — [Lib/difflib.py](https://github.com/python/cpython/blob/main/Lib/difflib.py)
- `HtmlDiff` repose sur `_mdiff`, qui consomme la sortie de `ndiff`. `_line_iterator` reconnaît les motifs `-?+?`, `-+?` et `-?+` comme des lignes similaires et produit le couple (from, to) avec marquage intra-ligne. Les lignes `-` et `+` isolées sont produites seules, avec un marquage de **ligne entière**, et un compteur `num_blanks_pending` génère des lignes vides de remplissage. `_line_pair_iterator` vide ensuite deux files (fromlines, tolines) en parallèle : la k-ième retirée non similaire se retrouve face à la k-ième ajoutée non similaire. — [Lib/difflib.py (_mdiff, _line_iterator, _line_pair_iterator)](https://github.com/python/cpython/blob/main/Lib/difflib.py)

### Inferences
- Exemple 2→3 dans `HtmlDiff`, si aucune paire n'atteint 0,75 : rangées (r1|a1), (r2|a2), (vide|a3), chacune surlignée en entier. Si r2 ≈ a3 avec un ratio > 0,75 : r1 et a1, a2 sont d'abord émises en remplacement brut, puis (r2|a3) avec marquage intra-ligne. Le placement des lignes brutes dépend alors des lignes vides de remplissage.
- Le seuil de 0,75 sur `2M/T` est beaucoup plus strict que celui de delta (similarité ≥ 0,4) : difflib ne marque que des lignes très proches.

### Gaps
- Je n'ai pas consulté la page docs.python.org ; les affirmations ci-dessus viennent toutes du code source.

---

## Q7. JetBrains IntelliJ : modes de surlignage (mots, lignes, caractères, « split »), « squash », alignement

### Takeaway
IntelliJ est le seul outil étudié qui **découpe explicitement un bloc modifié en sous-blocs**. Il fait un diff de mots sur tout le bloc (multi-ligne), puis `LineFragmentSplitter` coupe le bloc là où des sauts de ligne, ou des premiers mots de ligne, se correspondent. Des règles de refusion s'appliquent ensuite. En mode « Words », ces sous-blocs sont recollés en un seul fragment (« squash ») qui garde les marques internes. En mode « Split changes » (`BY_WORD_SPLIT`), ils restent séparés. Il n'y a pas de seuil de similarité : le découpage repose sur les correspondances de mots.

### Cited Findings
- Documentation officielle, rubrique « Highlighting Differences » :
  - « Words: modified words are highlighted » ;
  - « Lines: modified lines are highlighted » ;
  - « Split changes: if this option is selected, big changes are split into smaller changes. For example, `A \n B` and `A X \n B X` are treated as two changes instead of one. » ;
  - « Characters: modified symbols are highlighted » ;
  - « None » (« when you work with the files that were significantly modified »).

  Option d'affichage : « Align Changes in Side-by-Side Diff: vertically aligns the corresponding lines by padding differences with empty space. » — [JetBrains, Differences viewer for files](https://www.jetbrains.com/help/idea/differences-viewer.html)
- `HighlightPolicy` : `BY_WORD` et `BY_WORD_SPLIT` donnent tous deux `InnerFragmentsPolicy.WORDS` ; `BY_CHAR` donne `CHARS` ; `BY_LINE` et `DO_NOT_HIGHLIGHT` donnent `NONE`. `isShouldSquash()` renvoie vrai pour tous les modes sauf `BY_WORD_SPLIT`. — [HighlightPolicy.java](https://github.com/JetBrains/intellij-community/blob/master/platform/diff-impl/src/com/intellij/diff/tools/util/base/HighlightPolicy.java)
- `ComparisonManagerImpl.createInnerFragments` :
  - une pure insertion ou suppression ne reçoit pas de fragments internes ;
  - après `DiffConfig.MAX_BAD_LINES = 3` échecs `DiffTooBigException`, plus aucun fragment interne n'est calculé pour le fichier (« Do not try to compare lines by-word after that many prior failures ») ;
  - en mode WORDS, `ByWord.compareAndSplit(...)` renvoie **plusieurs** `LineBlock`, chacun converti en `LineFragment` distinct avec ses propres fragments internes ;
  - en mode CHARS, `ByCharRt.compareTwoStep` porte sur tout le bloc et produit un seul fragment.

  — [ComparisonManagerImpl.java](https://github.com/JetBrains/intellij-community/blob/master/platform/diff-impl/src/com/intellij/diff/comparison/ComparisonManagerImpl.java) ; [DiffConfig.kt](https://github.com/JetBrains/intellij-community/blob/master/platform/util/diff/src/com/intellij/util/diff/DiffConfig.kt)
- `ByWordRt.compareAndSplit` : le texte est découpé en `InlineChunk` (mots et `NewlineChunk`). Le diff porte sur toute la séquence de jetons du bloc, puis viennent `optimizeWordChunks` et `LineFragmentSplitter(...).run()`. Pour chaque sous-bloc, les délimiteurs et espaces sont ajustés (`matchAdjustmentDelimiters`, `matchAdjustmentWhitespaces`) et convertis en `DiffFragment`. — [ByWordRt.kt](https://github.com/JetBrains/intellij-community/blob/master/platform/util/diff/src/com/intellij/diff/comparison/ByWordRt.kt)
- `LineFragmentSplitter` (« Given matchings on words, split initial line block into 'logically different' line blocks ») parcourt les jetons inchangés. Il coupe quand deux `NewlineChunk` se correspondent (« split by matched newlines »), ou quand deux mots en tête de ligne se correspondent (« split by matched first word in line »). Deux sous-blocs adjacents sont refusionnés (`shouldMergeChunks`) dans trois cas :
  1. aucun des deux ne contient de mot égal (« combine lines, that matched only by '\n' ») ;
  2. les deux sont égaux à l'espacement près (« combine whitespace-only changed lines ») ;
  3. l'un des deux ne contient aucun mot (« squash block without words in it »).

  Un TODO prévoit de couper aussi sur le « last word in line ». — [LineFragmentSplitter.kt](https://github.com/JetBrains/intellij-community/blob/master/platform/util/diff/src/com/intellij/diff/comparison/LineFragmentSplitter.kt)
- `squash` et `doSquash` fusionnent les `LineFragment` contigus (`isAdjoining`) en un seul. Les fragments internes sont recalés sur le décalage du premier fragment et fusionnés s'ils se touchent. — [ComparisonManagerImpl.java](https://github.com/JetBrains/intellij-community/blob/master/platform/diff-impl/src/com/intellij/diff/comparison/ComparisonManagerImpl.java)
- Diff ligne (`ByLineRt.compareSmart`) : un premier diff ne porte que sur les lignes « importantes », celles qui ont plus de `UNIMPORTANT_LINE_CHAR_COUNT = 3` caractères non blancs. `SmartLineChangeCorrector` traite ensuite les intervalles restants avec toutes les lignes, puis `optimizeLineChunks` s'applique. `USE_PATIENCE_ALG = false`. — [ByLineRt.kt](https://github.com/JetBrains/intellij-community/blob/master/platform/util/diff/src/com/intellij/diff/comparison/ByLineRt.kt) ; [ComparisonUtil.kt](https://github.com/JetBrains/intellij-community/blob/master/platform/util/diff/src/com/intellij/diff/comparison/ComparisonUtil.kt) ; [DiffConfig.kt](https://github.com/JetBrains/intellij-community/blob/master/platform/util/diff/src/com/intellij/util/diff/DiffConfig.kt)
- Variante expérimentale : la clé de registre `diff.by.word.deprioritize.line.differences` active `compareLinesWordFirst`, une comparaison par mots sur le texte entier, annotée `@ApiStatus.Experimental`. — [ComparisonManagerImpl.java](https://github.com/JetBrains/intellij-community/blob/master/platform/diff-impl/src/com/intellij/diff/comparison/ComparisonManagerImpl.java)
- `DiffConfig.DELTA_THRESHOLD_SIZE = 20000`. — [DiffConfig.kt](https://github.com/JetBrains/intellij-community/blob/master/platform/util/diff/src/com/intellij/util/diff/DiffConfig.kt)

### Inferences
- Exemple 2→3 où r1 ≈ a2 et r2 ≈ a3 : le diff de mots fait correspondre des mots de r1 à a2 et de r2 à a3. Le splitter coupe aux sauts de ligne correspondants, ce qui donne des sous-blocs du genre [∅→a1] et [r1→a2] puis [r2→a3]. En mode « Split changes » chacun est un changement distinct et l'alignement côte à côte les met en regard avec du remplissage ; en mode « Words », ils sont recollés. C'est fonctionnellement l'appariement par similarité de delta, obtenu par un diff de jetons global plutôt que par un seuil.
- L'alignement côte à côte « Align Changes » opère sur les `LineFragment`. Il est donc plus fin en mode Split, mais je n'ai pas lu le code de l'alignement.

### Gaps
- Je n'ai pas lu l'implémentation de l'alignement côte à côte (« Align Changes ») ni `TwosideTextDiffProviderBase`, qui appelle `processBlocks(squash, trim)` d'après la recherche de code.
- Je n'ai pas vérifié où `DELTA_THRESHOLD_SIZE` déclenche `DiffTooBigException`.

---

## Q8. Recherche publiée sur l'appariement de lignes dans les blocs modifiés (LHDiff, ldiff, SDiff, W_BESTI_LINE, BDiff)

### Takeaway
La littérature sur le « line tracking » partage un même schéma. On lance d'abord un diff Unix pour fixer les lignes inchangées. On apparie ensuite les lignes retirées et ajoutées restantes par une **similarité combinée contenu + contexte**, avec un seuil, en traitant éventuellement les lignes éclatées en plusieurs. LHDiff donne des seuils précis : 0,6 × contenu + 0,4 × contexte, seuil 0,45, k = 15 candidats, contexte de 4 lignes, éclatement de lignes avec un seuil de 0,85 et au plus 8 lignes. Aucun des outils industriels étudiés n'utilise ces techniques.

### Cited Findings
- **LHDiff** (Asaduzzaman, Roy, Schneider, Di Penta, ICSM 2013), étapes :
  - (A) prétraitement : espaces multiples réduits à un seul, parenthèses et ponctuation retirées sauf les accolades ;
  - (B) diff Unix (plus longue sous-séquence commune) pour les lignes inchangées. Les lignes retirées et ajoutées forment les listes gauche et droite ;
  - (C) le « contexte » d'une ligne est la concaténation des **4 lignes avant et 4 lignes après** (lignes vides ignorées, accolades gardées). Des simhash 64 bits du contenu et du contexte (fonction de hachage de Jenkins) sont comparés par distance de Hamming. Le score combiné vaut **0,6 × contenu + 0,4 × contexte**. On retient les **k = 15** meilleurs candidats ;
  - (D) pour lever les conflits, le score combiné est recalculé sur les lignes originales et la meilleure paire est retenue si elle dépasse le seuil de **0,45** (« after experimenting with various other values »). Les poids 0,6 et 0,4 sont « the same values used by Reiss » ;
  - (E) éclatement de lignes : on concatène les lignes successives tant que la similarité Levenshtein normalisée augmente. Le seuil est **0,85** et la concaténation est limitée à **8 lignes**.

  — [LHDiff, preprint PDF](https://www.cs.usask.ca/~croy/papers/2013/LHDiffFullPaper-preprint.pdf)
- Incohérence interne du papier : la section C attribue la distance de Levenshtein normalisée au contenu et le cosinus au contexte. La section D dit l'inverse (« normalized Levenshtein distance to measure context similarity and cosine similarity to measure content similarity »). — [LHDiff, preprint PDF](https://www.cs.usask.ca/~croy/papers/2013/LHDiffFullPaper-preprint.pdf)
- **ldiff** (Canfora, Cerulo, Di Penta, ICSE 2009, outil, p. 595-598) : diff Unix pour les lignes inchangées, puis métriques ensemblistes et séquentielles pour apparier le reste. D'après LHDiff, ldiff utilise par défaut la similarité cosinus pour apparier les « hunks » et la distance de Levenshtein pour les lignes. Son paramètre « iterations » à 0 ne considère que la similarité de lignes ; une valeur positive ajoute la similarité de hunks. — [LHDiff preprint (évaluation)](https://www.cs.usask.ca/~croy/papers/2013/LHDiffFullPaper-preprint.pdf) ; [ICSE 2009 (bibtex)](https://bibtex.github.io/ICSE-2009-CanforaCP.html) ; [projet ldiff (SourceForge)](https://sourceforge.net/projects/ldiff/)
- **W_BESTI_LINE** (Reiss, « Tracking source locations », ICSE 2008) : technique indépendante du langage, combinant contenu et contexte, recommandée par Reiss pour le suivi de lignes. **SDiff** (Spacco et Williams) : technique fondée sur l'arbre syntaxique, propre à Java. Résultats rapportés par LHDiff : SDiff entre 85,6 et 87 % de lignes correctement suivies sur le banc de Reiss, ldiff environ 96,2 à 96,5 %, LHDiff 97,0 %. — [LHDiff preprint (Table II, références 20 et 27)](https://www.cs.usask.ca/~croy/papers/2013/LHDiffFullPaper-preprint.pdf)
- **BDiff** (Lu et al., arXiv, 24 octobre 2025) : diff textuel « block-aware ». Il distingue deux types d'actions de bloc (déplacement, duplication) et cinq types d'actions de ligne, construit un ensemble de correspondances candidates (lignes et blocs) et choisit un appariement optimal par l'algorithme de Kuhn-Munkres pour minimiser le script d'édition. Le résumé ne donne ni mesure de similarité ni seuils. — [arXiv:2510.21094](https://arxiv.org/abs/2510.21094)

### Inferences
Synthèse transversale. Toutes les cellules résument les sections Q1 à Q7.

| Outil | Bloc affiché | Appariement des lignes du bloc | Similarité / seuil | Diff intra-ligne et suppression |
|---|---|---|---|---|
| VS Code (advanced) | Un bloc, éventuellement refusionné ou redécoupé d'après le diff caractère | Aucun : diff caractère global sur la tranche multi-ligne ; alignement vertical aux bornes des inner changes | Aucune pour l'affichage ; 0,90 (histogramme) et 0,6 (caractères) pour les déplacements | Caractères avec extension aux mots (règle des 2/3) ; programmation dynamique sous 500 caractères, Myers au-delà ; timeout 5 s |
| VS Code (legacy) | Un bloc | Aucun (diff caractère global) | Aucune | Seulement si les deux côtés font moins de 20 lignes ; fusion des écarts < 3 caractères |
| GitHub (observé) | Un bloc | Probablement par position, seulement à nombres égaux | Aucune observée | Mots ; absent si nombres inégaux ; absent pour les lignes très longues (> 584 caractères environ) |
| GitLab | Un bloc ; vue parallèle par position | Par position (k ↔ k), seulement à nombres égaux | Aucune | Caractères (diff_match_patch + cleanupSemantic) ; absent si nombres inégaux, si une ligne dépasse 500 caractères, si l'ancienne ligne est vide, ou au-delà d'un coût de 6 M par fichier |
| git diff-highlight | Un bloc | Par position, seulement à nombres égaux | Aucune | Un seul segment entre préfixe et suffixe communs ; absent si toute la ligne changerait |
| git --word-diff | Un flux | Aucun (concaténation) | Aucune | Mots sur tout le groupe |
| delta | Rangées appariées | Gloutonne, ordre conservé, par similarité | distance ≤ 0,6 (similarité ≥ 0,4) | Jetons `\w+` et caractères ; une ligne non appariée s'affiche entière |
| difflib Differ / HtmlDiff | Sous-blocs autour des paires synchronisées | Meilleure paire et récursion (≤ 3.13), ou fenêtre ±10 gloutonne (≥ 3.14) ; HtmlDiff place le reste par position | ratio > 0,75 (2M/T) | Caractères (`?` ^ - +) ; sinon ligne entière |
| IntelliJ | Un bloc (« Words ») ou sous-blocs (« Split changes ») | Découpage aux sauts de ligne et premiers mots correspondants d'un diff de mots global | Aucune | Mots ; abandon après 3 échecs « trop gros » par fichier |

- Deux familles se dégagent. La famille « position à nombres égaux » regroupe GitHub, GitLab et diff-highlight : elle est simple et ne se trompe jamais sur un bloc déséquilibré, puisqu'elle ne surligne rien. La famille « alignement par contenu » regroupe delta (seuil de similarité), difflib (seuil 0,75), IntelliJ (correspondances de mots) et VS Code (diff caractère global). Seules delta, difflib et IntelliJ produisent réellement des sous-paires dans un bloc déséquilibré.

### Gaps
- Je n'ai pas trouvé les seuils par défaut de ldiff (texte intégral DOI 10.1109/ICSE.2009.5070564 non consulté), ni la valeur par défaut du paramètre « contextWeight threshold » de l'outil LHDiff.
- Le texte intégral de BDiff n'a pas été lu (seulement le résumé arXiv).
- Je n'ai trouvé aucun billet technique d'éditeur ou de forge (GitHub, GitLab, JetBrains, Microsoft) qui explique le choix de ces règles d'appariement.
