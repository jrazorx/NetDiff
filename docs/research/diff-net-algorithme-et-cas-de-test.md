# Diff net : algorithme de diff ligne à ligne, attribution des lignes et cas de test

> Note du 2026-11-27 : depuis cette recherche, le glossaire appelle **change set** ce que ce document nomme **livraison** (L1, L2…), et **change sets connectés** les livraisons connectées.

Recherche du 2026-11-27. Elle instruit trois choix : le diff ligne à ligne *histogram* écrit dans le projet, l'attribution des lignes de l'[ADR-0003](../adr/0003-diff-net-par-attribution-des-lignes.md) et l'absence de détection des blocs déplacés en v1. Elle propose ensuite une stratégie de test et un catalogue de scénarios. Le vocabulaire est celui de [`GLOSSARY.md`](../../GLOSSARY.md).

Chaque affirmation renvoie à sa source primaire : code source, article, documentation officielle ou message de commit. Les chiffres marqués **[exp]** viennent de nos expériences. Elles sont décrites dans l'[annexe A](#annexe-a--expériences) et ont été menées hors du dépôt, sur du COBOL synthétique (règle de l'[ADR-0002](../adr/0002-confidentialite-aucun-flux-reseau-aucune-persistance.md)).

## Sommaire

- [Résumé et recommandations](#résumé-et-recommandations)
- [0. Cadre et notations](#0-cadre-et-notations)
- [1. Diff ligne à ligne](#1-diff-ligne-à-ligne)
- [2. Attribution des lignes le long d'une suite de versions](#2-attribution-des-lignes-le-long-dune-suite-de-versions)
- [3. Stratégie de test](#3-stratégie-de-test)
- [4. Catalogue de scénarios](#4-catalogue-de-scénarios)
- [5. Ce qui contredit ou nuance le plan](#5-ce-qui-contredit-ou-nuance-le-plan)
- [Annexe A — Expériences](#annexe-a--expériences)
- [Sources](#sources)

---

## Résumé et recommandations

1. **Garder histogram, mais en trois composants.** Il faut l'algorithme histogram lui-même, un Myers de repli dont le coût est borné, et une passe de compaction des blocs de diff (glissement, *indent heuristic*, re-diff des groupes fusionnés). Histogram seul retombe sur Myers dès que les lignes sont trop répétées ([xhistogram.c][xhistogram], [JGit][jgit-hist], [imara-diff][imara-hist]). Sans compaction, il produit des diffs non minimaux sur les motifs `*` / `.` du COBOL ([git e417277][git-e417277], **[exp]**). Sans borne de coût, un Myers naïf en TypeScript met environ 9,5 s sur 50 000 lignes répétitives réécrites, contre 0,19 s pour git qui applique ses heuristiques **[exp]**.
2. **Ne pas surestimer l'écart entre algorithmes.** L'étude de référence porte sur du Java et seulement sur les sources où Myers et histogram diffèrent. Histogram y est jugé meilleur dans 62,6 % des cas sur du code, Myers dans 16,9 % ([Nugroho et al. 2020][nugroho]). Sur 300 éditions COBOL synthétiques, git ne donne une sortie différente que dans 2 cas, dont un où histogram est moins bon **[exp]**. Le gain de lisibilité vient autant de la compaction que du choix d'algorithme.
3. **L'ADR-0003 tient.** C'est le principe du *weave* de SCCS, de Bazaar et du linelog de Mercurial, appliqué à une histoire linéaire ([Rochkind 1975][rochkind75], [weave.py][bzr-weave], [linelog README][linelog-readme]). Il équivaut à faire commuter les livraisons du Work Item après les écarts tiers, au sens de darcs ([Roundy][roundy]). Aucun argument fort ne le contredit. Quatre raffinements sont à adopter :
   - **R1 – normalisation intra-bloc.** On re-diffe les lignes `-` contre les lignes `+` de chaque bloc du diff net. Sans elle, une modification annulée (`ADD 1` → `ADD 2` → `ADD 1`) s'affiche `-ADD 1 / +ADD 1` **[exp]**.
   - **R10 – lignes tierces caduques.** Une ligne tierce écrite sur du code du Work Item puis supprimée par une livraison intermédiaire ne doit pas revenir dans la base reconstituée. Sinon, un « ping-pong » sur une même ligne restaure dans la base toutes ses versions tierces successives **[exp]**. Ce point nuance le texte de l'ADR-0003.
   - **Chevauchements qualifiés.** On distingue « ambigu », « écrasement probable » et « réintroduction » ([§2.5](#25-verdict-sur-ladr-0003-et-raffinements)).
   - **Convention d'insertion documentée.** Une nouvelle ligne se place juste avant la ligne vivante suivante, comme dans Bazaar et linelog ([weave.py][bzr-weave], [linelog.ts][linelog-ts]).
4. **Blocs déplacés : la v1 sans détection reste acceptable pour l'affichage.** En revanche, un tiers qui déplace du code du Work Item fait disparaître ce travail des `+`. Il s'affiche alors en contexte tiers, marqué en chevauchement **[exp]**. Il faut au minimum le signaler, et idéalement réattribuer les lignes déplacées à l'intérieur d'un même écart tiers.
5. **Tests.** Le prototype a validé des invariants « durs » sur 300 à 400 chaînes aléatoires. Les propriétés plus fortes, comme l'égalité de la base reconstituée avec une vérité terrain, ne sont exactes que si toutes les lignes sont distinctes. Avec des lignes répétitives, elles deviennent des métriques de qualité : 1,4 % de chevauchements manqués **[exp]**.

---

## 0. Cadre et notations

- La chaîne d'une source est : Avant 1, Après 1, Avant 2, …, Après n. On note **L*i*** la livraison *i* (Avant *i* → Après *i*) et **T*i*** l'écart tiers *i* (Après *i* → Avant *i+1*).
- Une **clé de ligne** est la ligne réduite à ses colonnes 7 à 72, sans espaces de fin. Selon IBM, le format de référence COBOL est une ligne de 72 caractères : numéro de séquence en 1-6, indicateur en 7, zone A en 8-11, zone B en 12-72 ([IBM, Reference format][ibm-ref]). Un `*` ou un `/` en colonne 7 fait de la ligne un commentaire ([IBM, Indicator area][ibm-ind]). Les colonnes 73-80 sont hors du format de référence.
- Types de chevauchement, numérotés comme dans la demande : **(i)** un tiers modifie une ligne du Work Item, **(ii)** un tiers supprime une ligne du Work Item, **(iii)** le Work Item modifie ou supprime une ligne tierce.
- Dans le weave, chaque ligne porte une **origine** : Avant 1, L*i* ou T*i*. Elle porte aussi, le cas échéant, son **tueur** : la transition qui l'a supprimée.

---

## 1. Diff ligne à ligne

### 1.1 Les algorithmes et leurs variantes

**Myers (1986).** Il calcule un script d'édition minimal en O(ND), où N est la longueur totale et D la taille du script. Il existe une variante en espace linéaire par « serpent du milieu » ([Myers 1986][myers86]). C'est l'algorithme par défaut de git : *« The basic greedy diff algorithm. Currently, this is the default. »* ([git diff-options][diff-options]).

**Variantes de Myers dans xdiff, le moteur de git :**

- **Prétraitement.** Il ne s'applique pas à patience ni à histogram ([xprepare.c][xprepare]). Les lignes sans correspondance de l'autre côté sont écartées d'emblée. Celles qui ont plus de ≈√N correspondances (plafond 1024) sont « à examiner » : elles ne sont écartées que si elles se trouvent au milieu de lignes sans correspondance.
- **Coupure heuristique.** Sans `--minimal`, l'algorithme s'arrête à un coût `mxcost` ≈ √(nombre de diagonales), au moins 256, puis prend le point le plus avancé. Le commentaire du code dit : *« Enough is enough »*. Un échantillonnage de diagonales intervient aussi après un serpent de plus de 20 lignes ([xdiffi.c][xdiffi]). Le résultat n'est alors plus garanti minimal ; `--minimal` désactive ces raccourcis ([diff-options][diff-options]).

**Patience (Bram Cohen).** On apparie d'abord les lignes uniques des deux côtés, par plus longue sous-suite croissante, puis on recommence entre ces ancres ([Cohen 2010][cohen2010]). Un ancêtre souvent cité est la technique linéaire de [Heckel 1978][heckel78], dont nous n'avons pas pu consulter le texte. Dans git :

- les lignes non uniques ne servent jamais d'ancre ;
- sans ligne unique commune, on retombe sur Myers ;
- une ligne non unique dans toute la source peut devenir unique dans une sous-région ([xpatience.c][xpatience]).

**Histogram (JGit, Shawn Pearce, 2010 ; dans git depuis 1.7.7).** C'est une extension de patience : *« support low-occurrence common elements »* ([diff-options][diff-options] ; [RelNotes 1.7.7][relnotes-177], cité par [Nugroho][nugroho-arxiv]).

- On construit l'histogramme des occurrences du côté gauche.
- On choisit la région commune la plus longue parmi celles dont l'occurrence minimale est la plus basse. Une région de plus faible occurrence l'emporte même si elle est plus courte. À égalité, la première trouvée gagne ([xhistogram.c][xhistogram]).
- On découpe autour de cette région et on recommence.
- Les lignes présentes plus de 64 fois ne sont jamais candidates. Si la meilleure région dépasse ce seuil, on retombe sur Myers ([JGit HistogramDiff][jgit-hist], `maxChainLength = 64`, `fallback = MyersDiff.INSTANCE`).
- S'il n'y a aucune ligne commune, toute la région est remplacée ([xhistogram.c][xhistogram]).

**VS Code (diff « avancé »).**

- **Alignement.** Il se fait sur des lignes hachées après `trim()`. Sous 1700 lignes cumulées, VS Code utilise une programmation dynamique pondérée. Une ligne identique vaut `1 + log(1 + longueur)`, une ligne vide identique seulement 0,1. Au-delà de 1700 lignes, il utilise Myers. Un délai maximal s'applique ([defaultLinesDiffComputer.ts][vscode-dldc]).
- **Post-traitements** ([heuristicSequenceOptimizations.ts][vscode-heur]) :
  - blocs décalés vers une frontière de faible indentation, avec le score `1000 - (indentation avant + après)` ([lineSequence.ts][vscode-lineseq]) ;
  - fusion de deux blocs séparés par au plus 4 caractères non blancs inchangés quand l'un des blocs dépasse 5 lignes, les deux côtés comptés ensemble. Cela couvre exactement les lignes `.` et `*` du COBOL.
- **Détection optionnelle des déplacements** (`computeMovedLines`, [ibid.][vscode-dldc]).

**Ratcliff-Obershelp / difflib (Python).** Plus longue sous-chaîne contiguë, puis récursion de part et d'autre. Avec l'heuristique *autojunk*, les éléments qui forment plus de 1 % d'une séquence d'au moins 200 éléments sont ignorés. L'algorithme est quadratique dans le pire cas ([difflib][difflib]). C'est un autre traitement des lignes trop fréquentes, asymétrique et peu adapté ici.

### 1.2 Lisibilité sur du code plein de lignes répétitives

**Preuve empirique publiée.** [Nugroho, Hata et Matsumoto, *Empirical Software Engineering* 25:790–823 (2020)][nugroho] ont étudié 21 590 sources où Myers et histogram produisent des lignes différentes, dans 14 projets Java CI et 10 projets Apache. Ils en ont annoté 377 à la main, avec un kappa de 70,82 %.

| Type de modification | Histogram meilleur | Myers meilleur | Équivalents | Total |
|---|---|---|---|---|
| Code | 152 (62,6 %) | 41 (16,9 %) | 50 (20,6 %) | 243 |
| Hors code | 18 (13,4 %) | 20 (14,9 %) | 96 (71,6 %) | 134 |

Les auteurs ont utilisé `git diff -w --ignore-blank-lines` et recommandent histogram ([arXiv 1902.02467][nugroho-arxiv], tables 9 à 11). Trois limites s'appliquent à NetDiff :

- c'est du Java, pas du COBOL ;
- l'échantillon ne contient que des sources où les deux algorithmes diffèrent. Au niveau des commits, les sorties ne diffèrent que dans 1,7 % à 8,2 % des cas ;
- l'article ne discute pas la compaction des blocs de diff. Or l'indent heuristic est active par défaut depuis git 2.14 ([RelNotes 2.14][relnotes-214]), et elle s'applique aux deux algorithmes ([xdiffi.c][xdiffi]).

**Le cas des accolades selon Cohen.** Un diff qui cherche la plus longue sous-suite commune apparie les accolades de fonctions différentes au lieu des fonctions elles-mêmes. Patience l'évite grâce aux lignes uniques, comme les signatures ([Cohen 2010][cohen2010]). En COBOL, les équivalents sont `END-IF`, `.`, `*`, `MOVE SPACES TO …` et les séparateurs `*----*`, tandis que les noms de paragraphe jouent le rôle des signatures uniques.

**Ce que nous avons mesuré [exp] :**

| Expérience | Résultat |
|---|---|
| e1 : bloc `IF … END-IF` inséré entre deux blocs semblables | Les 4 algorithmes de git, avec ou sans indent heuristic, donnent le même placement correct. Notre histogram *sans compaction* le place mal (scénario G1). |
| e2 : paragraphe inséré devant un paragraphe de même structure | Même diff pour tous les algorithmes. Seule l'indent heuristic change le placement : le bloc commence au séparateur `*----*` au lieu du nom de paragraphe. |
| e3 : réécriture d'un corps de paragraphe | Sortie identique pour myers, patience et histogram. |
| e5 : motif du commit [e417277][git-e417277] (`*` vides et `.`) | Myers et patience : 1 ligne `-` et 1 ligne `+`. Histogram (git 2.45) : 4 et 4, redondant. |
| 300 éditions aléatoires de programmes COBOL synthétiques | Myers et histogram ne diffèrent que dans 2 cas. Histogram est plus long d'une ligne dans 1 cas, avec un nom de paragraphe mal apparié. Patience et histogram diffèrent aussi dans 2 cas. |

**Conclusion.** Sur du COBOL, les sorties des algorithmes divergent rarement. Quand elles divergent, histogram est en général meilleur sur du code ([Nugroho][nugroho]), mais pas toujours **[exp]**. La lisibilité dépend surtout de deux choses :

- ne pas s'ancrer sur `END-IF`, `.` ou `*`. Patience et histogram le font ; Myers l'évite en partie par son prétraitement ([xprepare.c][xprepare]) ;
- bien placer les blocs glissants ([§1.4](#14-sliders-et-indent-heuristic-pour-cobol)).

### 1.3 Pièges connus

- **Repli quand aucune ligne n'est unique ou que toutes sont trop fréquentes.** Patience bascule sur Myers en l'absence de ligne unique commune ([xpatience.c][xpatience]). Histogram bascule quand la meilleure région a plus de 64 occurrences ([xhistogram.c][xhistogram], [JGit][jgit-hist]). imara-diff le justifie ainsi : *« worst case for histogram diff with O(N^2) performance, fallback to myers »* ([imara-diff histogram.rs][imara-hist]). Le repli hérite donc des coûts de Myers.
- **Pire cas de Myers.** O(ND), donc quadratique quand D ≈ N ([Myers 1986][myers86]). Sur 50 000 lignes tirées dans un vocabulaire de 4 lignes COBOL, sans aucune ligne en commun par construction, notre Myers TypeScript sans heuristique met 9,5 s, et histogram autant puisqu'il retombe sur Myers. git prend 0,19 s grâce à `mxcost` ; la croissance est quadratique : 0,1 s à 5 000 lignes, 0,4 s à 10 000, 1,5 s à 20 000 **[exp]**. **Il faut donc une borne de coût**, à la manière de xdiff ([xdiffi.c][xdiffi]), du délai de VS Code ([defaultLinesDiffComputer.ts][vscode-dldc]) ou de `maxEditLength` et `timeout` dans jsdiff ([jsdiff][jsdiff]).
- **Profondeur de récursion.**
  - git récurse sur la partie gauche et itère sur la droite par `goto` ([xhistogram.c][xhistogram]). JGit remplace la récursion par une liste de travail explicite, `queue`, dépilée par la fin ([HistogramDiff.java][jgit-hist]).
  - La récursion à gauche d'histogram n'est pas bornée en log N. En JavaScript, la pile par défaut de Node 24 ne tient qu'environ 7 000 appels d'une fonction à 4 arguments **[exp]**. Il faut donc une **pile explicite**. Notre prototype en utilise une : sa profondeur maximale reste entre 10 et 18 sur 50 000 lignes réalistes **[exp]**.
  - Le Myers en espace linéaire coupe D en deux à chaque niveau, ce qui donne une profondeur en O(log D) ([Myers 1986][myers86]).
- **Performance sur 50 000 lignes, cas réalistes [exp].** Sur Node 24, pour un diff de 50 000 lignes :

  | Cas | Histogram | Myers | Patience | git |
  |---|---|---|---|---|
  | 500 petites éditions | 32 ms | 18 ms | 86 ms | ≈ 60 ms |
  | 5 000 éditions | 56 ms | 561 ms | 345 ms | — |
  | Deux programmes de 50 000 lignes indépendants | 181 ms | — | 457 ms | — |

  Une chaîne complète de 10 livraisons, soit 19 diffs, sur 50 000 lignes prend 0,8 s avec histogram (200 éditions par transition) et 1,2 s avec 2 000 éditions par transition. Myers met 3,4 s dans ce dernier cas.
- **Non-minimalité d'histogram.** Sur 20 000 paires aléatoires courtes à petit alphabet, histogram n'est pas minimal dans 12 % des cas, patience dans 3,4 % **[exp]**. Le commit [e417277][git-e417277] (Yee Cheng Chin, 2026, inclus dans git 2.54.0) décrit le cas suivant : après la compaction, histogram laisse des lignes identiques marquées modifiées de part et d'autre. Le correctif re-diffe les groupes fusionnés par glissement, uniquement pour histogram. Cela concerne moins de 1 % des diffs des dépôts testés ([e417277][git-e417277]). Le motif `*` / `.` du COBOL le reproduit **[exp]**.
- **Fidélité : git ≠ JGit.**
  - JGit élague le préfixe et le suffixe communs avant l'algorithme ([DiffAlgorithm.java][jgit-diffalg], ligne 81).
  - Le xdiff de git n'applique pas `xdl_trim_ends` à histogram ([xprepare.c][xprepare]).
  - Notre portage reproduit la taille du diff de git 2.45 sur 300 paires répétitives sur 300 sans élagage, mais seulement sur 276 avec élagage **[exp]**.
  - Il faut choisir une sémantique et la figer par des tests de référence.
- **Prétraitement réservé à Myers.** Dans git, le rejet des lignes multi-correspondances ne s'applique pas à histogram ni à patience ([xprepare.c][xprepare]). Un portage qui l'ajouterait changerait les résultats.

### 1.4 Sliders et indent heuristic pour COBOL

**Le problème.** Un bloc ajouté ou supprimé dont la première ou la dernière ligne égale la ligne voisine peut glisser sans changer le diff. C'est un *slider* ([diff-slider-tools][slider-tools]). En COBOL, les sliders se forment sur `END-IF`, `.`, `*` et `*----*`.

**Ce que fait git.**

- `xdl_change_compact` glisse chaque groupe vers le haut puis vers le bas, l'aligne si possible sur un groupe de l'autre côté, puis choisit sa position finale avec l'indent heuristic ([xdiffi.c][xdiffi]).
- L'heuristique ne regarde que l'indentation des lignes voisines et les lignes blanches. Ses poids ont été réglés sur 6 668 sliders annotés à la main dans 29 projets.
- Résultats : 65,9 % d'erreurs pour git 2.9.0 sans heuristique, 22,4 % avec la *compaction heuristic*, 2,2 % avec l'indent heuristic. Sur l'ensemble de test, l'erreur est de 2,6 %, signe d'absence de surapprentissage ([commit 433860f][git-433860f], [diff-slider-tools][slider-tools]).
- Elle est active par défaut depuis git 2.14 ; `diff.indentHeuristic=false` la désactive ([commit 33de716][git-33de716], [RelNotes 2.14][relnotes-214]).
- Ses constantes : `START_OF_FILE_PENALTY` 1, `END_OF_FILE_PENALTY` 21, `TOTAL_BLANK_WEIGHT` −30, `POST_BLANK_WEIGHT` 6, `RELATIVE_INDENT_PENALTY` −4, `RELATIVE_OUTDENT_PENALTY` 24, `RELATIVE_DEDENT_PENALTY` 23, `INDENT_WEIGHT` 60, glissement maximal de 100 lignes.
- Une tabulation compte jusqu'au multiple de 8 suivant. Une ligne vide ou faite d'espaces est « blanche » ([xdiffi.c][xdiffi]).

**Pertinence pour COBOL : oui, à trois conditions.**

1. **Mesurer l'indentation sur la clé de ligne (colonne 7 et au-delà), pas sur la ligne brute.** Avec des numéros de séquence en colonnes 1-6, toutes les lignes auraient une indentation de 0 et l'heuristique deviendrait aveugle.
2. **Évaluer le traitement des lignes `*` vides comme des lignes blanches.** Le COBOL n'a pas de lignes vraiment vides et les remplace par des commentaires vides. Dans l'expérience e8, insérer un paragraphe entre deux paragraphes séparés par `*` donne :
   - si `*` est traité comme du texte, un bloc `* / 2150-… / READ / .` ;
   - si `*` est traité comme une ligne blanche, un bloc `2150-… / READ / . / *`. C'est le paragraphe suivi de son séparateur, conformément à la règle « lignes blanches en bas du bloc » des annotateurs ([diff-slider-tools][slider-tools]) **[exp]**.

   Les deux placements sont défendables. Il faut trancher par des tests de référence.
3. **Appliquer le correctif [e417277][git-e417277]** (re-diff des groupes fusionnés) dès qu'on combine histogram et glissement.

**Pertinence pour l'attribution, et pas seulement pour l'affichage.** Pour les diffs intermédiaires de la chaîne, le placement d'un slider décide *quelle* ligne physique `END-IF` appartient au Work Item. Au scénario G1, sans compaction, ce sont le `PERFORM`/`END-IF` du bloc *existant* qui sont attribués au Work Item **[exp]**. Si un tiers touche ensuite l'un de ces `END-IF`, le chevauchement sera faux ou manqué. La compaction améliore donc aussi la justesse des chevauchements.

**Limite.** Le post-traitement « fusionner les blocs séparés par `.` ou `*` » de VS Code ([heuristicSequenceOptimizations.ts][vscode-heur]) ne doit s'appliquer qu'à l'affichage final. Appliqué aux diffs intermédiaires, il ferait « tuer » des lignes `.` par la mauvaise transition et créerait de faux chevauchements.

### 1.5 Implémentations de référence lisibles et licences

| Implémentation | Langage | Fichiers à lire | Licence | Intérêt |
|---|---|---|---|---|
| git xdiff | C | [`xhistogram.c`][xhistogram] | EDL 1.0 (BSD-3), © Google 2010 | Référence de comportement pour histogram |
| git xdiff | C | [`xpatience.c`][xpatience], [`xdiffi.c`][xdiffi], [`xprepare.c`][xprepare] | LGPL 2.1+ (LibXDiff) | Myers et ses heuristiques, compaction, indent heuristic |
| JGit | Java | [`HistogramDiff.java`][jgit-hist], [`DiffAlgorithm.java`][jgit-diffalg] | EDL 1.0 (SPDX BSD-3-Clause) | Histogram d'origine, pile explicite, repli configurable |
| imara-diff | Rust | [`histogram.rs`][imara-hist], `lcs.rs`, `myers.rs`, [`slider_heuristic.rs`][imara-slider] | Apache-2.0 ([Cargo.toml][imara]) | Code moderne et commenté, indent heuristic avec les mêmes constantes que git |
| VS Code | TypeScript | [`defaultLinesDiffComputer.ts`][vscode-dldc], [`heuristicSequenceOptimizations.ts`][vscode-heur] | MIT | Même langage que NetDiff, délais, post-traitements, déplacements |
| jsdiff | JavaScript | [README][jsdiff] | BSD-3-Clause | Myers O(ND) avec `maxEditLength` et `timeout` |
| Sapling linelog | TypeScript | [`linelog.ts`][linelog-ts] | MIT | Weave en TypeScript (voir §2) |
| Breezy (Bazaar) | Python | [`weave.py`][bzr-weave] | GPL 2+ | Weave et `plan_merge` |

Les licences proviennent des en-têtes et des métadonnées des dépôts. Le dépôt NetDiff n'a pas encore de licence. Porter du code sous LGPL ou GPL, comme xdiffi.c ou weave.py, peut contaminer le projet. Les codes sous EDL, Apache-2.0 et MIT se portent en conservant la notice. Ce n'est pas un avis juridique.

### 1.6 Recommandation pour NetDiff

- **Histogram.** Implémenter la sémantique de `xhistogram.c` (sans élagage, seuil de 64) avec une **pile explicite**, en s'appuyant sur JGit et imara-diff pour la lisibilité. Figer cette sémantique par des tests de référence ([§3](#3-stratégie-de-test)).
- **Myers de repli.** Le faire en espace linéaire, avec une **borne de coût** : `mxcost` façon xdiff, ou budget de temps, au-delà duquel on prend un point sous-optimal ([xdiffi.c][xdiffi]).
- **Compaction.** Glissement, alignement sur l'autre côté, indent heuristic mesurée sur la clé de ligne, et re-diff des groupes fusionnés ([e417277][git-e417277]).
- **Post-traitements d'affichage** à la VS Code, sur le diff net final uniquement.

---

## 2. Attribution des lignes le long d'une suite de versions

### 2.1 État de l'art

- **git blame.** Il annote chaque ligne avec la révision qui l'a modifiée en dernier ([git-blame][git-blame]), en propageant le blâme de parent en parent par diff. La documentation reconnaît le piège des lignes déplacées : sans `-M`, quand A et B échangent leur place, *« the traditional blame algorithm notices only half of the movement »*. `-M` et `-C` détectent les déplacements et les copies au-delà de 20 et 40 caractères alphanumériques ([git-blame][git-blame]). Pour `--ignore-rev`, git rattache les lignes par une heuristique d'empreinte floue (commit [1d028dc][git-1d028dc], Michael Platings, 2019). Les lignes sans rattachement sont marquées « unblamable » ([git-blame][git-blame]).
- **Weave de SCCS (*interleaved deltas*).**
  - Toutes les versions tiennent dans un seul texte entrelacé, avec des blocs `^AI rev` (insertion) et `^AD rev` (suppression) fermés par `^AE` ([Rochkind 1975][rochkind75] ; description détaillée dans le [README linelog][linelog-readme]).
  - L'extraction d'une version et l'annotation se font en un seul parcours.
  - Les numéros de révision doivent être comparables, ce qui impose une histoire linéaire ([linelog README][linelog-readme]).
- **Weave de Bazaar (Breezy).**
  - Une liste de lignes entrecoupées d'instructions `{` / `}` et `[` / `]`. Une ligne est active si l'insertion englobante la plus récente est incluse et qu'aucune suppression englobante n'est active ([weave.py][bzr-weave]).
  - L'ajout d'une version diffe la version de base contre la nouvelle avec `PatienceSequenceMatcher`. Les lignes insérées se placent *après* la région supprimée : *« we want to insert after this region to make sure we don't destroy ourselves »* ([weave.py][bzr-weave]).
  - `plan_merge(a, b)` étiquette chaque ligne : `unchanged`, `killed-a`, `killed-b`, `killed-both`, `killed-base`, `new-a`, `new-b`, `ghost-a`, `ghost-b`, `irrelevant` ([weave.py][bzr-weave]). C'est exactement la grille d'attribution de l'ADR-0003, avec deux acteurs.
- **Linelog de Mercurial (fastannotate) et de Sapling.**
  - Le weave est compilé en bytecode `JGE`, `JL`, `J`, `LINE`, `END`. On peut ainsi insérer sans réécrire la suite ; seule une histoire linéaire est prise en charge ([linelog README][linelog-readme]).
  - Dans `editChunk(a1, a2, …)`, les nouvelles lignes s'insèrent à `a1`, *avant* l'instruction de la ligne vivante `a1` (donc après les lignes mortes qui la précèdent). Rien n'est effacé physiquement ([linelog.ts][linelog-ts], MIT).
  - Mercurial 4.8 a introduit l'extension fastannotate : un cache précalculé et de nouvelles options comme `--deleted` ([relnotes 4.8][hg-48]).
- **darcs.**
  - Un patch se compose de hunks. Deux patches *commutent* si on peut les réordonner en produisant le même effet. Quand la commutation échoue, le second dépend du premier. La fusion se définit par inverse et commutation ([Roundy, *Theory of patches*][roundy]).
  - Dans le pire cas, la commutation et la fusion de darcs étaient exponentielles. La théorie « darcs-3 » les ramène à du quadratique ([changelog darcs 2.16.2][darcs-2162]).
- **Pijul.**
  - Une source est un graphe de lignes. Les suppressions ne retirent rien : elles marquent des arêtes « mortes ».
  - Les conflits, au sens de Pijul, sont représentés explicitement : deux insertions au même endroit sans ordre défini (conflit d'ordre), ou des « zombies » quand une suppression et une insertion voisine se croisent ([Pijul theory][pijul-theory], [Pijul conflicts][pijul-conflicts]).
  - Le fondement théorique est la complétion catégorique de [Mimram et Di Giusto][mimram], où les fichiers deviennent des ensembles de lignes munis d'un ordre partiel.

### 2.2 L'ADR-0003 vu comme un weave

L'algorithme de l'ADR-0003 est un weave de Bazaar ou de linelog alimenté par 2n−1 diffs successifs, avec deux étiquettes d'acteur :

1. Partir des lignes d'Avant 1, d'origine « Avant 1 ».
2. Pour chaque transition L*i* ou T*i*, differ les lignes vivantes contre l'état suivant. Les lignes supprimées reçoivent un tueur. Les lignes insérées naissent avec l'origine de la transition, juste avant la ligne vivante suivante.
3. **La base reconstituée** rassemble les lignes d'origine « Avant 1 » ou T*, sauf celles tuées par un T*.
   - Le diff net s'en déduit : une ligne de la base encore vivante est du contexte ; une ligne de la base tuée par une livraison est un `-` ; une ligne d'origine L* encore vivante est un `+`.
   - Le côté droit est donc exactement Après n.
4. **Les chevauchements** sont les lignes d'origine L* tuées par un T*, cas (i) et (ii), et les lignes d'origine T* tuées par une livraison, cas (iii).

On peut le lire comme une commutation au sens de darcs. La chaîne L1 T1 L2 … Ln est réordonnée en T1′ … T(n−1)′ L1′ … Ln′, et la base reconstituée vaut Avant 1 suivi des T′. Les chevauchements sont exactement les commutations impossibles, c'est-à-dire les dépendances ([Roundy][roundy]). L'ADR-0003 tranche ces dépendances par une règle fixe : les lignes tierces restent dans la base. Il évite ainsi les conflits d'une fusion 3-way.

### 2.3 Pièges

1. **Ordre des lignes supprimées entrelacées.** Un bloc du diff net mêle des lignes mortes de transitions différentes. Les regrouper toutes en tête (`-` puis `+`) peut éloigner une ligne de son remplaçant : au scénario K1, `- MOVE 'E099'` remonte au-dessus de tout un paragraphe ajouté **[exp]**. Mieux vaut garder l'ordre du weave et ne regrouper `-`/`+` que localement, ou afficher les deux côtés en vis-à-vis.
2. **Position d'insertion ambiguë entre lignes mortes.** Prenons une ligne supprimée par L1, donc présente dans la base, et une ligne insérée au même endroit par T1. Leur ordre relatif dans la base est indécidable à partir des états. Bazaar et linelog insèrent juste avant la ligne vivante suivante, donc après les lignes mortes ([weave.py][bzr-weave], [linelog.ts][linelog-ts]). Pijul refuse de choisir et en fait un conflit d'ordre ([Pijul conflicts][pijul-conflicts]). Avec des lignes toutes distinctes, nos 2 écarts sur 400 à la vérité terrain viennent uniquement de cet ordre **[exp]**. La convention doit être écrite et testée (scénario G9).
3. **Lignes identiques qui changent de place.** Imaginons qu'un tiers ajoute `PERFORM 9000-ERREUR` après une ligne et que la livraison suivante le supprime pour l'ajouter deux lignes plus haut. Deux alignements de coût égal existent. L'un donne un chevauchement (iii), l'autre aucun (scénario G7) **[exp]**. C'est le mécanisme que nous avons trouvé derrière le plus petit des chevauchements manqués du §2.4. Nous n'avons pas analysé les autres un par un.
4. **Une erreur d'alignement se propage aux diffs suivants.** Un diff intermédiaire qui apparie le mauvais `END-IF` attribue à la mauvaise origine la ligne qui survit. Tous les diffs suivants héritent de cette identité. Cela produit de faux chevauchements, ou en manque, quand un acteur touche plus tard cette ligne (scénarios G1, G6).
5. **Fausse modification `-X / +X`.** Une livraison qui supprime une ligne et une livraison ultérieure qui la rétablit, ou une modification annulée, laissent une ligne de la base tuée et une ligne du Work Item vivante de même texte. Un diff direct n'afficherait rien (scénarios F3, F4) **[exp]**.
6. **Lignes tierces caduques.** Une ligne tierce écrite sur du code du Work Item, puis supprimée par une livraison *intermédiaire*, reste dans la base d'après la règle de l'ADR. Dans un ping-pong de cinq livraisons sur une même ligne, la base contient les quatre versions tierces successives `MOVE 2`, `MOVE 4`, `MOVE 6`, `MOVE 8`, qui n'ont jamais coexisté. Le diff net affiche alors quatre `-` (scénario K3) **[exp]**.
7. **Déplacement par un tiers de code du Work Item.** Le diff de l'écart voit une suppression et une insertion. Le travail du Work Item devient une ligne tierce de contexte, marquée (ii), et son `+` disparaît (scénario H3) **[exp]**. Le choix de ce qui « bouge » dépend d'histogram : c'est le plus petit des deux blocs qui est déplacé (scénarios H1 et H2).
8. **Livraison oubliée.** Ses modifications sont attribuées à l'écart tiers. Si une livraison ultérieure les retouche, elles produisent de faux chevauchements (iii) (scénario L4). C'est indétectable à partir des seuls états.

### 2.4 Mesures sur le prototype

Le prototype ([annexe A](#annexe-a--expériences)) suit l'ADR-0003. Les chaînes sont générées avec une vérité terrain : chaque opération connaît les lignes qu'elle touche. On compare l'attribution inférée par les diffs à cette vérité, sur 400 chaînes par configuration, avec n entre 1 et 5 et de 0 à 4 opérations par transition **[exp]**.

| Configuration | Base exacte | Chevauchements exacts | Faux positifs | Manqués | Côté droit = Après n |
|---|---|---|---|---|---|
| Lignes toutes distinctes, chevauchements fréquents | 398/400 (seuls écarts : ordre, piège 2) | 400/400 | 0 | 0 / 403 | 400/400 |
| COBOL répétitif, sans chevauchement, histogram | 395/400 | 399/400 | 1 | 0 | 400/400 |
| COBOL répétitif, avec chevauchements, histogram | 386/400 | 395/400 | 0 | 5 / 356 (1,4 %) | 400/400 |
| idem, patience | 392/400 | 395/400 | 1 | 5 / 356 | 400/400 |
| idem, Myers | 386/400 | 394/400 | 0 | 6 / 356 | 400/400 |
| COBOL répétitif, écarts tiers vides | 400/400 (base = Avant 1) | 400/400 | 0 | 0 | 400/400 |

Le choix de l'algorithme compte peu pour l'attribution. En revanche, Myers reproduit moins souvent le diff net « vrai », ligne à ligne dans l'ordre du weave : dans la configuration avec chevauchements, 336/400 contre 357/400 pour histogram et 361/400 pour patience. Les erreurs résiduelles viennent des ambiguïtés de lignes identiques (pièges 3 et 4). Aucun algorithme ne peut les lever sans information supplémentaire.

### 2.5 Verdict sur l'ADR-0003 et raffinements

**Aucun argument fort contre.** L'approche est celle des outils d'annotation éprouvés : SCCS, Bazaar, linelog. Elle est linéaire, comme la chaîne. Son coût est de 2n−1 diffs et d'un parcours du weave par transition, soit 0,8 à 1,2 s pour 10 livraisons sur 50 000 lignes dans le prototype **[exp]**. Les alternatives ont chacune un défaut :

- la fusion 3-way, déjà écartée par l'ADR, produit des conflits ;
- la commutation de darcs donne le même résultat, avec les mêmes diffs et donc les mêmes ambiguïtés ;
- le graphe de Pijul représente les ambiguïtés d'ordre, mais il est disproportionné pour un affichage de revue.

**Raffinements recommandés :**

| # | Raffinement | Motif | Scénarios |
|---|---|---|---|
| R1 | Normalisation intra-bloc : dans chaque bloc du diff net, re-differ les `-` contre les `+` et convertir les paires de même clé en contexte | Pièges 5 et 4 ; analogue au re-diff de [e417277][git-e417277] | F3, F4 |
| R2 | Convention d'insertion écrite : juste avant la ligne vivante suivante | Piège 2 ; identique à Bazaar et linelog | G9 |
| R3 | Compaction et indent heuristic pour les diffs intermédiaires, sans post-traitement d'affichage | Piège 4 ; justesse des chevauchements | G1, G2 |
| R4 | Chevauchement qualifié « ambigu » quand un autre placement de même coût (bloc glissant, ligne identique adjacente) change le statut de chevauchement | Pièges 3 et 4 | G6, G7 |
| R5 | Qualifier en « écrasement probable » une ligne (iii) dont le nouveau texte égale le texte que le tiers avait remplacé, et signaler en « réintroduction » une ligne ajoutée par le Work Item identique à une ligne que l'écart tiers précédent a supprimée au même endroit | Fusions RDz qui écrasent du travail tiers ; la réintroduction n'est pas un chevauchement au sens du glossaire, c'est un terme à proposer via `/domain-modeling` | E3, E4 |
| R6 | Déplacement à l'intérieur d'un écart : une ligne tuée et réinsérée à l'identique par le même écart tiers garde son origine | Piège 7 | H3 |
| R7 | Marqueur d'affichage pour les lignes invisibles (ii) et regroupement des chevauchements par zone | ADR-0003, « Consequences » | D1, D2 |
| R8 | Contrôles de saisie : livraison vide, similarité trop faible, paire inversée ou ordre suspect (minimiser la taille des écarts), `PROGRAM-ID` constant, colonne 7 plausible | Piège 8, erreurs de saisie | L1 à L6 |
| R9 | Borne de coût et pile explicite (voir §1) | §1.3 | N3, N4 |
| R10 | Ne pas restaurer dans la base une ligne tierce née en remplaçant du code du Work Item, puis tuée par une livraison *autre que la dernière* | Piège 6 ; **nuance le texte de l'ADR-0003**, à trancher | K1, K3 |

Avec R10, le diff net du scénario K3 devient `- MOVE 8 TO WS-X / + MOVE 9 TO WS-X`, et la ligne `MOVE 'E099'` disparaît de la base au scénario K1 **[exp]**. L'historique des chevauchements reste disponible.

> _Nuance l'ADR-0003 (« Elle contient les lignes venues d'Avant 1 ou d'un écart tiers, à condition qu'aucun écart tiers ne les ait supprimées ») : à rouvrir, parce que la règle littérale restaure dans la base des versions tierces de code du Work Item que le Work Item lui-même a déjà remplacées._

---

## 3. Stratégie de test

### 3.1 Trois étages

1. **Catalogue d'exemples** ([§4](#4-catalogue-de-scénarios)), en tests de référence (*golden*). Pour chaque scénario, la chaîne est écrite en COBOL fictif. On fige le diff net attendu, les chevauchements avec leur type et leur position, et les alertes. Les scénarios dont le résultat dépend d'un choix arbitraire (G6, G7) acceptent un ensemble de résultats.
2. **Tests par propriétés** avec fast-check. Les invariants « durs » du §3.2 sont vérifiés sur des chaînes générées. En cas d'échec, fast-check affiche `seed` et `path` ; le contre-exemple se rejoue en les passant à `fc.assert` ([fast-check, rapports][fc-reports]). La génération par commandes (`fc.commands`, `fc.modelRun`) réduit les scénarios fautifs ([fast-check, model-based][fc-model]).
3. **Tests métamorphiques.** Ce sont des relations entre deux exécutions, utiles quand on n'a pas d'oracle exact ([Chen et al. 2018][chen2018]). Voir le §3.3.

### 3.2 Invariants vérifiables du diff net

**Invariants durs** : toujours vrais, ils sont vérifiés par le prototype sur toutes les chaînes générées **[exp]**.

| # | Invariant | Remarque |
|---|---|---|
| I1 | Le côté droit du diff net (contexte et `+`) est exactement Après n, en clés de ligne | 400/400 dans chaque configuration |
| I2 | Le côté gauche (contexte et `-`) est exactement la base reconstituée | Par construction ; le tester protège l'affichage |
| I3 | Si tous les écarts tiers sont vides, la base reconstituée est exactement Avant 1 | 400/400. **Nuance** : le diff net n'est *pas* toujours identique à `diff(Avant 1, Après n)`. Il l'est dans 377 cas sur 400 et a la même taille dans 399 cas sur 400. Il est plus long une fois, car c'est une composition de diffs et non un diff direct **[exp]**. Il faut donc tester l'égalité des côtés et `taille ≥ taille du diff direct`, pas l'égalité des blocs. |
| I4 | n = 1 ⇒ le diff net est le diff de l'algorithme sur (Avant 1, Après 1) | Seul cas d'égalité exacte |
| I5 | Une livraison vide insérée après n'importe quel Après *i*, c'est-à-dire la paire (Après *i*, Après *i*), ne change rien : diff net et chevauchements identiques | 300/300 **[exp]** |
| I6 | Si toutes les livraisons sont vides, il n'y a aucun `+` ni `-`, et la base est égale à Après n | |
| I7 | Sans écart tiers non vide, il n'y a aucun chevauchement | |
| I8 | Toute ligne d'origine L* encore vivante apparaît en `+` ; aucune ligne d'origine Avant 1 ou T* n'apparaît en `+` | Le tiers n'est jamais présenté comme travail du Work Item (ADR-0003) |
| I9 | La base privée de ses lignes `-` est égale à Après n privé de ses lignes `+` | Cohérence du contexte |
| I10 | Les bruits cosmétiques (CRLF, numéros 1-6, zone 73-80, espaces de fin) ne changent pas le diff net en clés de ligne | 300/300 **[exp]** ; voir M1 à M4 |

**Invariants exacts sous hypothèse**, à n'activer qu'avec des lignes toutes distinctes :

- **I11.** L'attribution (origine et tueur de chaque ligne) et les chevauchements égalent la vérité terrain du générateur : 400/400 pour les chevauchements **[exp]**.
- **I12.** S'il n'y a pas de chevauchement, la base reconstituée vaut Avant 1 plus les écarts tiers rejoués. C'est vrai à l'ordre près des paires (ligne tuée par une livraison, ligne insérée par un tiers) au même endroit, soit le piège 2 : 398/400 **[exp]**. Avec des lignes répétitives, I11 et I12 deviennent des **métriques** à suivre, avec des seuils de non-régression : base exacte ≥ 96 %, chevauchements manqués ≤ 2 % (§2.4).

### 3.3 Relations métamorphiques

| # | Transformation de l'entrée | Sortie attendue | Mesure **[exp]** |
|---|---|---|---|
| MR1 | Insérer une livraison vide | Identique (I5) | 300/300 |
| MR2 | Fusionner deux livraisons connectées en une seule (Avant *i* → Après *i+1*) | Base identique ; diff net presque toujours identique | Base : 237/237 ; diff net : 231/237 |
| MR3 | Renuméroter les colonnes 1-6, écrire dans 73-80, ajouter des espaces de fin, passer en CRLF | Identique en clés | 300/300 |
| MR4 | Renommer de façon cohérente une donnée (`WS-CLIENT` → `WS-TIERS-X`) dans tous les états | Résultat isomorphe | 299/300 : l'échec vient d'une ligne allongée au-delà de la colonne 72. La relation n'est valide qu'à longueur constante. |
| MR5 | Préfixer tous les états d'un même paragraphe inchangé | Contexte en plus, rien d'autre | — |
| MR6 | Déplacer une modification tierce qui ne touche aucune ligne du Work Item d'un écart *i* à un écart *j* | Base identique | Valide si les lignes sont distinctes |
| MR7 | Échanger Avant *i* et Après *i* | Une alerte « paire inversée » apparaît (R8) | — |

### 3.4 Générer des chaînes aléatoires réalistes

- **Générateur à modèle, pas à texte.** On tient une liste de lignes identifiées, avec leur origine et leur tueur. Chaque opération désigne une ligne par son identité, puis on en déduit les états. On obtient ainsi l'oracle de vérité des invariants I11 et I12. C'est ce que fait notre `groundtruth.js` ([annexe A](#annexe-a--expériences)).
- **Grammaire de COBOL fictif pondérée vers le répétitif :**
  - `MOVE SPACES TO`, `MOVE ZERO TO`, `PERFORM 9000-ERREUR`, `IF … END-IF` imbriqués sur au plus 2 niveaux, `.`, `*` vide, séparateurs `*----*` ;
  - noms de données tirés d'un petit lexique (`WS-CLIENT`, `WS-COMPTE`, …) ;
  - noms de paragraphe uniques `nnnn-VERBE-OBJET`.
- **Opérateurs :**
  - insérer une instruction, un bloc `IF` ou un paragraphe ;
  - modifier une ligne. La modification doit être **observable** : un texte différent de l'ancien et de ses voisins. Sinon on fabrique de « faux manqués », comme nous l'avons constaté **[exp]** ;
  - supprimer de 1 à 3 lignes, envelopper dans un `IF`, supprimer ou déplacer un paragraphe.
- **Politique des acteurs.** Avec la probabilité p, un écart tiers cible une ligne du Work Item et une livraison une ligne tierce. Avec p = 0, ils ne ciblent que leurs propres lignes et celles d'Avant 1, ce qui donne des chaînes sans chevauchement.
- **Paramètres :** n de 1 à 10 ; taille de quelques dizaines de lignes pour les propriétés, jusqu'à 50 000 pour la performance ; écarts vides forcés pour I3 ; mode « lignes distinctes » pour I11.
- **Avec fast-check.** Générer des listes d'opérations brutes, par exemple `{acteur, op, cible: fc.nat(), texte: fc.constantFrom(...)}`. Interpréter `cible` modulo le nombre de lignes vivantes. Le *shrinking* reste alors efficace et chaque opération reste applicable ([fast-check, model-based][fc-model]).
- **Bruit cosmétique.** Ajouter, comme transformation séparée pour MR3, des numéros en 1-6, des marques en 73-80, des espaces de fin et du CRLF.

### 3.5 Oracles, référence et budgets

- **Tests de référence de l'algorithme de diff.** Comparer la taille et la position des blocs à celles de `git diff --histogram` sur un corpus fixe, à faire tourner hors CI. Attention : git 2.54 et ultérieurs intègrent [e417277][git-e417277], pas git 2.45.
- **Budgets de performance** pour une chaîne de 10 livraisons et 50 000 lignes : moins de 2 s en usage normal, et terminaison bornée dans le pire cas (§1.3, N1 à N5).

---

## 4. Catalogue de scénarios

### 4.0 Source fictive de référence `PGM0`

Elle sert d'Avant 1 sauf mention contraire. Les colonnes 1-6 sont à blanc.

```cobol
       PROCEDURE DIVISION.
       0000-PRINCIPAL.
           PERFORM 1000-INIT
           PERFORM 2000-TRAITER
           GOBACK
           .
      *
       1000-INIT.
           MOVE SPACES TO WS-LIB
           MOVE ZERO TO WS-CPT
           .
      *
       2000-TRAITER.
           IF WS-CODE = SPACES
              MOVE 'E001' TO WS-ERR
              PERFORM 9000-ERREUR
           END-IF
           ADD 1 TO WS-CPT
           .
      *
       9000-ERREUR.
           DISPLAY WS-ERR
           .
```

Notation :

- `+X` : ligne ajoutée par le Work Item ;
- `-X` : ligne de la base supprimée par le Work Item ;
- `=X` : contexte remarquable.

Les chevauchements sont notés (i), (ii) ou (iii), avec la transition en cause. Une ligne « éloignée » de L2 signifie une modification sans rapport, par exemple `GOBACK` → `STOP RUN`, qui n'est pas répétée dans le diff net. Le résultat attendu des scénarios marqués ✓ a été vérifié avec le prototype **[exp]**.

`PARA-3000` désigne le paragraphe suivant, que le Work Item ajoute en fin de source avec un appel `PERFORM 3000-CONTROLER` après `PERFORM 2000-TRAITER` :

```cobol
      *
       3000-CONTROLER.
           IF WS-MONTANT < ZERO
              MOVE 'E002' TO WS-ERR
              PERFORM 9000-ERREUR
           END-IF
           .
```

### A. Cas de base

| ID | Chaîne (en bref) | Diff net attendu | Chevauchements | Le test vérifie |
|---|---|---|---|---|
| A1 ✓ | n=1. L1 : `MOVE 'E001'` → `MOVE 'E010'` | `-MOVE 'E001' TO WS-ERR` `+MOVE 'E010' TO WS-ERR` | aucun | I4 : égal au diff (Avant 1, Après 1) ; base = Avant 1 |
| A2 ✓ | n=2, livraisons connectées (T1 vide). L1 ajoute `MOVE ZERO TO WS-TOTAL` après `MOVE ZERO TO WS-CPT` ; L2 remplace `ADD 1 TO WS-CPT` par `ADD 1 TO WS-CPT WS-TOTAL` | `+MOVE ZERO TO WS-TOTAL` ; `-ADD 1 TO WS-CPT` `+ADD 1 TO WS-CPT WS-TOTAL` | aucun | I3 (base = Avant 1) ; MR2 (même résultat qu'une seule livraison) |
| A3 ✓ | n=1, Avant 1 vide. Après 1 = les 7 premières lignes de PGM0 | 7 lignes `+` | aucun | Base vide ; **pas** d'alerte « source très différente » quand Avant 1 est vide (le prototype en levait une à tort) |
| A4 ✓ | n=2, Avant 1 vide. T1 ajoute `*AJOUT TIERS` en fin ; L2 ajoute `DISPLAY WS-LIB` après `GOBACK` | Toutes les lignes du Work Item en `+`, `=*AJOUT TIERS` en contexte | aucun : une insertion tierce pure ne « touche » pas | Base = la seule ligne tierce ; I8 |
| A5 ✓ | n=3 ; L2 vide (Avant 2 = Après 2) | Identique à la chaîne sans L2 | aucun | I5 ; alerte « livraison 2 vide » |
| A6 ✓ | n=2 ; L1 et L2 vides ; T1 ajoute `MOVE ZERO TO WS-TIERS` | Aucun `+` ni `-` | aucun | I6 ; alertes « livraison vide » |

### B. Écarts tiers sans chevauchement

| ID | Chaîne (en bref) | Diff net attendu | Chevauchements | Le test vérifie |
|---|---|---|---|---|
| B1 ✓ | L1 : `ADD 1` → `ADD 2`. T1 ajoute le paragraphe `8000-TRACER` en fin. L2 ajoute `MOVE ZERO TO WS-TOTAL` | `-ADD 1 TO WS-CPT` `+ADD 2 TO WS-CPT` ; `+MOVE ZERO TO WS-TOTAL` ; `8000-TRACER` en contexte, jamais en `+` | aucun | I12 : base = Avant 1 + paragraphe tiers |
| B2 ✓ | L1 : `ADD 1` → `ADD 2`. T1 : `DISPLAY WS-ERR` → `DISPLAY WS-ERR UPON CONSOLE`. L2 éloignée | Seulement la modification du Work Item ; `=DISPLAY WS-ERR UPON CONSOLE` | aucun | Une modification tierce n'est ni `-` ni `+` |
| B3 ✓ | L1 : `ADD 1` → `ADD 2`. T1 supprime `MOVE SPACES TO WS-LIB` | Seulement la modification du Work Item ; la ligne supprimée par le tiers est absente des deux côtés | aucun | Une suppression tierce est acceptée dans la base |
| B4 ✓ | L1 ajoute `ADD 1 TO WS-TOTAL` après `ADD 1 TO WS-CPT`. T1 insère `ADD 1 TO WS-TIERS` juste après | `+ADD 1 TO WS-TOTAL` puis `=ADD 1 TO WS-TIERS` | aucun | Une insertion adjacente n'est pas un chevauchement (définition du glossaire) |
| B5 ✓ | L1 ajoute `MOVE ZERO TO WS-TOTAL` après `MOVE ZERO TO WS-CPT`. T1 remplace `MOVE ZERO TO WS-CPT` par `INITIALIZE WS-CPT` | `=INITIALIZE WS-CPT` puis `+MOVE ZERO TO WS-TOTAL` | aucun | Ordre conservé autour d'une modification tierce voisine |

### C. Chevauchement (i) : un tiers modifie une ligne du Work Item

| ID | Chaîne (en bref) | Diff net attendu | Chevauchements | Le test vérifie |
|---|---|---|---|---|
| C1 ✓ | L1 ajoute `MOVE ZERO TO WS-TOTAL`. T1 la remplace par `INITIALIZE WS-TOTAL`. L2 : `DISPLAY WS-ERR` → `DISPLAY WS-ERR WS-CODE` | `=INITIALIZE WS-TOTAL` (contexte, marqué) ; `-DISPLAY WS-ERR` `+DISPLAY WS-ERR WS-CODE` | (i) T1 sur `MOVE ZERO TO WS-TOTAL` | ADR-0003, « Consequences » : la ligne tierce reste en contexte, sans être réattribuée au Work Item |
| C2 ✓ | Comme C1, puis L2 reprend la ligne tierce : `INITIALIZE WS-TOTAL` → `INITIALIZE WS-TOTAL WS-MAX` | `-INITIALIZE WS-TOTAL` `+INITIALIZE WS-TOTAL WS-MAX` | (i) T1 et (iii) L2 sur la même position | Deux chevauchements chaînés et leur ordre |
| C3 ✓ | L1 ajoute PARA-3000 et son appel. T1 : `MOVE 'E002'` → `MOVE 'E099'` | Bloc `+` coupé par `=MOVE 'E099' TO WS-ERR` | (i) T1 sur `MOVE 'E002'` | Un bloc `+` interrompu par un contexte marqué |

### D. Chevauchement (ii) : un tiers supprime une ligne du Work Item

| ID | Chaîne (en bref) | Diff net attendu | Chevauchements | Le test vérifie |
|---|---|---|---|---|
| D1 ✓ | L1 ajoute PARA-3000. T1 supprime `MOVE 'E002' TO WS-ERR` | Bloc `+` sans cette ligne | (ii) T1, ligne invisible ; marqueur entre `IF WS-MONTANT < ZERO` et `PERFORM 9000-ERREUR` | R7 : marqueur ancré à la bonne position du weave |
| D2 ✓ | L1 ajoute PARA-3000. T1 annule toute L1 (Avant 2 = PGM0). L2 : `DISPLAY` → `DISPLAY WS-ERR WS-CODE` | Seule la modification de L2 | 8 × (ii) T1, regroupés en **une** zone | R7 ; l'heuristique « paire inversée » réagit à tort, d'où une alerte à formuler prudemment |
| D3 ✓ | L1 ajoute `MOVE ZERO TO WS-TOTAL`. T1 la supprime. L2 la rajoute à l'identique | `+MOVE ZERO TO WS-TOTAL` (origine L2) | (ii) T1 | Le rajout n'est pas confondu avec la ligne de L1 |

### E. Chevauchement (iii) : le Work Item modifie ou supprime une ligne tierce

| ID | Chaîne (en bref) | Diff net attendu | Chevauchements | Le test vérifie |
|---|---|---|---|---|
| E1 ✓ | L1 : `ADD 1` → `ADD 2`. T1 ajoute `MOVE ZERO TO WS-TIERS`. L2 la remplace par `INITIALIZE WS-TIERS` | `-MOVE ZERO TO WS-TIERS` `+INITIALIZE WS-TIERS` ; `-ADD 1` `+ADD 2` | (iii) L2 sur la ligne de T1 | Le côté gauche montre une ligne tierce |
| E2 ✓ | Comme E1, mais L2 supprime la ligne tierce | `-MOVE ZERO TO WS-TIERS` | (iii) L2 | Suppression d'une ligne tierce |
| E3 ✓ | Fusion qui écrase. T1 : `MOVE 'E001'` → `MOVE 'E101'`. L2, partie d'une copie périmée, remet `MOVE 'E001'` | `-MOVE 'E101' TO WS-ERR` `+MOVE 'E001' TO WS-ERR` | (iii) L2, qualifié « écrasement probable » (R5) | La qualification ; l'heuristique « paire 2 inversée » se déclenche aussi, d'où une alerte commune « livraison qui défait un écart tiers » |
| E4 ✓ | Fusion qui réintroduit. T1 supprime `MOVE SPACES TO WS-LIB`. L2 la rajoute au même endroit | `+MOVE SPACES TO WS-LIB` | aucun au sens du glossaire ; signalement « réintroduction » (R5, proposé) | Que le signalement apparaisse, ou documenter l'angle mort |
| E5 ✓ | T1 : `DISPLAY WS-ERR` → `DISPLAY WS-ERR UPON CONSOLE`. L2 : → `DISPLAY WS-ERR WS-CODE UPON CONSOLE` | `-DISPLAY WS-ERR UPON CONSOLE` `+DISPLAY WS-ERR WS-CODE UPON CONSOLE` | (iii) L2 | Le côté gauche montre la version tierce, pas celle d'Avant 1 |

### F. Travail annulé

| ID | Chaîne (en bref) | Diff net attendu | Chevauchements | Le test vérifie |
|---|---|---|---|---|
| F1 ✓ | L1 ajoute `MOVE ZERO TO WS-TOTAL` ; L2 la retire | rien | aucun | La ligne n'apparaît pas |
| F2 ✓ | `ADD 1` → `ADD 2` (L1) → `ADD 3` (L2) | `-ADD 1 TO WS-CPT` `+ADD 3 TO WS-CPT` | aucun | Double modification : la version intermédiaire est invisible |
| F3 ✓ | `ADD 1` → `ADD 2` (L1) → `ADD 1` (L2) | rien avec R1 (sinon `-ADD 1` `+ADD 1`) | aucun | R1 |
| F4 ✓ | L1 supprime `MOVE SPACES TO WS-LIB`. T1 modifie `DISPLAY` ailleurs. L2 rétablit la ligne | rien pour cette ligne avec R1 ; `=DISPLAY WS-ERR UPON CONSOLE` | aucun | R1 dans un bloc voisin d'un contexte tiers |
| F5 ✓ | L1 ajoute PARA-3000. T1 : `'E002'` → `'E099'`. L2 retire tout PARA-3000 et son appel | `-MOVE 'E099' TO WS-ERR` seule (ligne tierce « orpheline » dans la base) | (i) T1 et (iii) L2 | Conséquence assumée de l'ADR-0003 : afficher assez de contexte pour comprendre |
| F6 ✓ | L1 ajoute `MOVE ZERO TO WS-TOTAL` ; L2 la change en `INITIALIZE WS-TOTAL` | `+INITIALIZE WS-TOTAL` | aucun | Une modification de sa propre ligne est invisible |

### G. Lignes répétitives et alignements piégeux

| ID | Chaîne (en bref) | Diff net attendu | Chevauchements | Le test vérifie |
|---|---|---|---|---|
| G1 | n=1. `2000-TRAITER` contient deux blocs `IF … MOVE … PERFORM 9000-ERREUR … END-IF` ; L1 insère un troisième bloc `IF WS-DATE = SPACES … 'E003' …` entre eux | Les 4 lignes du nouveau bloc `IF WS-DATE … END-IF`, placées après le premier `END-IF`. C'est ce que donne git, vérifié en e1 | aucun | R3 : sans compaction, le prototype affiche `+PERFORM / +END-IF / +IF WS-DATE / +MOVE 'E003'`, décalé, et attribue au Work Item le `PERFORM`/`END-IF` du bloc existant |
| G2 | n=1 (expérience e2). Insertion d'un paragraphe complet (séparateurs `*----*`, nom, corps, `.`, `*`) devant un paragraphe de même structure | Bloc commençant au séparateur `*----*` et finissant au `*` vide, comme l'indent heuristic de git | aucun | L'indent heuristic est calculée à partir de la colonne 7 |
| G3 | n=1 (expérience e7). Six paires `MOVE SPACES TO WS-LIB` / `.` ; L1 change la 4ᵉ en `MOVE LOW-VALUE TO WS-LIB` | `-` et `+` exactement sur la 4ᵉ occurrence | aucun | Pas de décalage d'occurrence |
| G4 | n=1. Motif de [e417277][git-e417277] : `* . * * * . * * *` ; L1 remplace le 4ᵉ `*` par `MOVE ZERO TO WS-X` | `-*` `+MOVE ZERO TO WS-X` (2 lignes), comme Myers et patience dans git 2.45, ou histogram de git ≥ 2.54 | aucun | Re-diff après glissement : histogram sans correctif (git 2.45, prototype) donne 4 `+` et 4 `-` **[exp]** |
| G5 ✓ | L1 ajoute `PERFORM 9000-ERREUR` après `MOVE ZERO TO WS-CPT`. T1 ajoute une ligne identique après `DISPLAY WS-ERR` | `+PERFORM 9000-ERREUR` au premier endroit ; `=PERFORM 9000-ERREUR` au second | aucun | Identité conservée entre lignes identiques |
| G6 ✓ | L1 double `PERFORM 9000-ERREUR` (ligne identique ajoutée juste après). T1 supprime l'une des deux | Deux résultats valables : (a) rien, avec (ii) T1 (choix du prototype) ; (b) `+PERFORM 9000-ERREUR` et la base sans la ligne d'origine | (a) (ii) ; (b) aucun | R4 : résultat ∈ {a, b} et chevauchement « ambigu » |
| G7 | T1 insère `PERFORM 9000-ERREUR` après `MOVE ZERO TO WS-CPT`. L2 le supprime et insère la même ligne avant `MOVE SPACES TO WS-LIB` (2 lignes plus haut) | Deux alignements de même coût : (a) `-` ligne tierce et `+` ligne du Work Item ; (b) rien sur `PERFORM` et un `-`/`+` sur la ligne intermédiaire | (a) (iii) ; (b) aucun | R4 ; cas réel tiré du générateur **[exp]** |
| G8 ✓ | L1 ajoute `IF WS-CPT > 100 / PERFORM 9000-ERREUR / END-IF` après le `END-IF` existant. T1 supprime ce `END-IF` existant | Les 3 lignes `+` ; le `END-IF` d'origine absent de la base | aucun | Pas de confusion entre les deux `END-IF` |
| G9 ✓ | L1 supprime `MOVE SPACES TO WS-LIB`. T1 insère `MOVE LOW-VALUE TO WS-LIB2` au même endroit | Base : `1000-INIT.`, `MOVE SPACES …`, `MOVE LOW-VALUE …` ; diff : `-MOVE SPACES TO WS-LIB` puis `=MOVE LOW-VALUE TO WS-LIB2` | aucun | R2 : la ligne insérée suit les lignes mortes |

### H. Blocs déplacés (hors v1 : comportement documenté)

| ID | Chaîne (en bref) | Diff net attendu | Chevauchements | Le test vérifie |
|---|---|---|---|---|
| H1 ✓ | n=1. L1 déplace `2000-TRAITER` (8 lignes) en fin de source | `-` et `+` sur le *plus petit* bloc (`9000-ERREUR`, 4 lignes), qui « change de place » | aucun | Référence figée ; égal au diff (Avant 1, Après 1) |
| H2 ✓ | L1 : `ADD 1` → `ADD 2` dans `2000-TRAITER`. T1 déplace `2000-TRAITER` en fin | `-ADD 1` `+ADD 2` ; `9000-ERREUR` en contexte | aucun (histogram s'ancre sur le gros bloc) | Le gros bloc garde son identité |
| H3 ✓ | L1 : `DISPLAY WS-ERR` → `DISPLAY WS-ERR WS-CODE` dans `9000-ERREUR`. T1 déplace `9000-ERREUR` en tête | `-DISPLAY WS-ERR` à l'ancienne place ; `=DISPLAY WS-ERR WS-CODE` à la nouvelle (contexte tiers) | (ii) T1 sur la ligne de L1 | **Limite** : le travail du Work Item n'est plus un `+`. R6 (réattribution) ou une alerte « code du WI déplacé par un tiers » |
| H4 ✓ | T1 ajoute `8000-TRACER` en fin. L2 le déplace après `0000-PRINCIPAL` | 4 `-` (lignes tierces) et 4 `+` | 4 × (iii) L2 | Bruit de chevauchements : regroupement en une zone (R7) |

### I. Réécriture complète

| ID | Chaîne (en bref) | Diff net attendu | Chevauchements | Le test vérifie |
|---|---|---|---|---|
| I1 ✓ | n=1. Après 1 = 9 lignes (`PROCEDURE DIVISION.`, `0000-PRINCIPAL.`, `PERFORM 1500-NOUVEAU`, `GOBACK`, `.`, `*`, `1500-NOUVEAU.`, `INITIALIZE WS-ZONES`, `.`) | Presque tout en `-` ; peu de `+` ; contexte limité aux lignes de structure (`GOBACK`, `.`, `*`) | aucun | Pas d'entrelacement de lignes `.` / `*` ; alerte « similarité 0,38 » |
| I2 ✓ | L1 ajoute `MOVE ZERO TO WS-TOTAL`. T1 réécrit la source (5 lignes, `CALL "SOUSPGM"`). L2 ajoute `DISPLAY "FIN"` | `+DISPLAY "FIN"` ; le reste est du contexte tiers | (ii) T1 sur la ligne de L1 | Alerte « écart tiers 1 très différent (0,28) » |
| I3 | Comme I1, sur 50 000 lignes | Terminaison en temps borné | — | Voir N3 |

### J. Plusieurs tiers entre deux livraisons

| ID | Chaîne (en bref) | Diff net attendu | Chevauchements | Le test vérifie |
|---|---|---|---|---|
| J1 ✓ | T1 réunit le travail de deux autres Work Items : ajout de `MOVE ZERO TO WS-T1` et modification de `DISPLAY` | Seule la modification de L1 ; les deux lignes tierces en contexte | aucun | Tout est attribué à « écart tiers 1 » ; impossible de distinguer les Work Items tiers |
| J2 | Dans T1, un tiers ajoute X et un autre le modifie en X′ (seul Avant 2 est visible) | X′ en contexte ; X n'existe pas | aucun | Pas de « churn » tiers visible |
| J3 ✓ | T1 : `DISPLAY WS-ERR` → `… UPON CONSOLE`. T2 : → `… UPON SYSOUT`. L3 ajoute `MOVE ZERO TO WS-TOTAL` | Modifications du Work Item seulement ; `=DISPLAY WS-ERR UPON SYSOUT` | aucun | Un tiers qui touche une ligne tierce n'est pas un chevauchement |

### K. n=5 avec interactions croisées

| ID | Chaîne (en bref) | Diff net attendu | Chevauchements | Le test vérifie |
|---|---|---|---|---|
| K1 ✓ | L1 : PARA-3000. T1 : `'E002'` → `'E099'`. L2 : `'E099'` → `'E002'` + `MOVE WS-MONTANT TO WS-LIB`. T2 vide. L3 : `MOVE ZERO TO WS-TOTAL`. T3 : supprime cette ligne et change `DISPLAY` en `… UPON CONSOLE`. L4 : `INITIALIZE WS-TOTAL`. T4 : paragraphe `8000-TRACER`. L5 : supprime `GOBACK` | `-GOBACK` ; `+PERFORM 3000-CONTROLER` ; `+INITIALIZE WS-TOTAL` ; `=DISPLAY WS-ERR UPON CONSOLE` ; PARA-3000 en `+`, avec `MOVE 'E002'` et `MOVE WS-MONTANT` venant de L2 ; `8000-TRACER` en contexte. **Selon l'ADR littéral**, il faut ajouter `-MOVE 'E099' TO WS-ERR` ; **avec R10**, cette ligne disparaît | (i) T1 sur `'E002'` ; (iii) L2 sur `'E099'`, « écrasement probable » ; (ii) T3 sur `MOVE ZERO TO WS-TOTAL` | Interactions croisées ; R10 ; regroupement `-`/`+` local (piège 1) |
| K2 ✓ | Une seule ligne modifiée à chaque livraison : `ADD 1` → `ADD 2` → … → `ADD 6` ; écarts vides | `-ADD 1 TO WS-CPT` `+ADD 6 TO WS-CPT` | aucun | Versions intermédiaires invisibles ; I3 |
| K3 ✓ | Ping-pong : L1 ajoute `MOVE 1 TO WS-X` ; T*i* la change en `2i`, L*i+1* en `2i+1` | ADR littéral : `-MOVE 2`, `-MOVE 4`, `-MOVE 6`, `-MOVE 8`, `+MOVE 9`. Avec R10 : `-MOVE 8 TO WS-X` `+MOVE 9 TO WS-X` | 4 × (i), 4 × (iii) | Le piège 6 et R10 |

### L. Erreurs de saisie

| ID | Chaîne (en bref) | Diff net attendu | Chevauchements | Le test vérifie |
|---|---|---|---|---|
| L1 ✓ | n=3 ; Avant 2 et Après 2 collés à l'envers | Diff incohérent, avec de faux (i) et (iii) | faux | Alerte « paire 2 peut-être inversée » : la taille des écarts passe de 5 à 1 si on échange (R8) |
| L2 ✓ | n=3 ; paires 2 et 3 collées dans le désordre | Diff incohérent | faux (i) | Alerte « livraisons 2 et 3 dans le désordre » : écarts de 4 à 0 |
| L3 ✓ | Paire 2 issue d'un autre programme (`0000-AUTRE`) | Sans objet | faux (ii) | Alerte « similarité 0,21 » ; contrôle de `PROGRAM-ID` (R8). Bloquer plutôt qu'afficher ? |
| L4 ✓ | Livraison 2 oubliée (sur 3) : son `MOVE ZERO TO WS-TOTAL` passe dans l'écart, puis L3 le modifie | `-MOVE ZERO TO WS-TOTAL` `+INITIALIZE WS-TOTAL` | faux (iii) | Documente un angle mort : aucune alerte fiable possible |
| L5 | Même texte collé en Avant *i* et Après *i* | Livraison vide | — | Alerte « livraison vide » (A5) |
| L6 | Un état collé sans les colonnes 1-6 (copie commencée en colonne 7) | Tout l'état est décalé de 6 colonnes, d'où un diff massif | faux | Alerte si l'indicateur `*` des commentaires apparaît surtout en colonne 1 et non en 7 (R8) |

### M. CRLF, espaces, colonnes

| ID | Chaîne (en bref) | Diff net attendu | Chevauchements | Le test vérifie |
|---|---|---|---|---|
| M1 ✓ | Avant 1 en CRLF, numéroté en 1-6 (`000100`…), avec `T0007` en 73-80 ; Après 1 en LF sans numéros mais avec espaces de fin ; une seule vraie modification | `-ADD 1 TO WS-CPT` `+ADD 2 TO WS-CPT` | aucun | I10 ; MR3 |
| M2 | Lignes complétées à 72 ou 80 colonnes par des espaces, ou non | Aucune différence | — | Espaces de fin ignorés |
| M3 | Renumérotation complète des colonnes 1-6 entre deux états | Aucune différence | — | Colonnes 1-6 ignorées ; l'affichage montre le texte d'Après n |
| M4 | Marques de modification en 73-80 sur les lignes changées | Seules les vraies modifications | — | Colonnes 73-80 ignorées |
| M5 | Une ligne avec tabulation, ou espace insécable U+00A0, au lieu d'espaces | Différence visible, avec alerte « caractère inattendu » | — | Comportement explicite : on ne normalise pas en silence |
| M6 | Du code dépasse la colonne 72 (texte collé en format libre) | La partie au-delà de 72 est ignorée, donc une modification peut devenir invisible | — | Alerte si des lignes ont du texte non blanc au-delà de 72 |

Remarque : un `textarea` HTML renvoie toujours sa valeur avec des sauts de ligne normalisés en LF ([WHATWG HTML, textarea][whatwg-textarea]). Le CRLF ne passe donc que par un chargement de fichier ou une API. Il faut le tester tout de même.

### N. Performance

| ID | Chaîne (en bref) | Attendu | Le test vérifie |
|---|---|---|---|
| N1 | 10 livraisons, 50 000 lignes, 200 éditions par transition | < 2 s pour 19 diffs et le weave ; le prototype met 0,8 s **[exp]** | Budget nominal |
| N2 | 50 000 lignes, 5 000 petits blocs de diff dans un seul diff ; puis 2 000 éditions par transition sur 10 livraisons | Histogram ≈ 60 ms par diff ; chaîne ≈ 1,2 s (Myers 3,4 s) **[exp]** | Nombreux petits blocs |
| N3 | Réécriture complète de 50 000 lignes tirées dans 4 lignes répétitives | Terminaison < 1 s avec un script valide, non minimal (borne de coût) ; sans borne, 9,5 s **[exp]** | R9 |
| N4 | Entrée adversaire pour histogram : régions trouvées en fin, imbrication profonde | Aucun débordement de pile | Pile explicite |
| N5 | 10 livraisons qui réécrivent chacune 30 % de 50 000 lignes | Weave de l'ordre de 10⁵ à 10⁶ nœuds ; mémoire bornée. Le prototype naïf, un objet par ligne, consomme 140 à 184 Mo de tas **[exp]**, d'où l'intérêt de tableaux typés | Mémoire |

---

## 5. Ce qui contredit ou nuance le plan

1. **« Histogram écrit dans le projet »**
   - **Confirmé** comme choix par défaut ([Nugroho][nugroho], [diff-options][diff-options]).
   - **Nuancé** : sur du COBOL, histogram diffère rarement de Myers et n'est pas toujours meilleur **[exp]**.
   - Histogram seul ne suffit pas. Il faut aussi un Myers de repli borné (pire cas de 9,5 s sans borne) et la compaction avec l'indent heuristic et le correctif [e417277][git-e417277].
   - La sémantique de référence (git ou JGit) est à choisir.
   - Les licences pèsent sur ce qu'on peut porter : xhistogram.c et JGit sont sous EDL, imara-diff sous Apache-2.0 ; xdiffi.c est sous LGPL.
2. **ADR-0003**
   - **Confirmé** : c'est le weave de SCCS, Bazaar et linelog, et l'équivalent d'une commutation au sens de darcs.
   - **Nuancé** sur trois points :
     - il faut une normalisation intra-bloc (R1) ;
     - la règle de la base restaure des lignes tierces caduques (piège 6). **R10 contredit la lettre de l'ADR** et doit être tranché ;
     - avec des lignes répétitives, environ 1,4 % des chevauchements sont indécidables. Il faut les qualifier « ambigus » plutôt que les cacher.
3. **« Pas de détection des blocs déplacés »**
   - **Acceptable pour l'affichage des déplacements faits par le Work Item** (H1). git blame lui-même n'en voit que la moitié sans `-M` ([git-blame][git-blame]).
   - **Contredit pour l'attribution.** Un tiers qui déplace du code du Work Item le fait passer du `+` au contexte tiers (H3). Il faut au minimum une alerte, et idéalement R6 : une ligne tuée puis réinsérée à l'identique par le même écart tiers garde son origine.
   - Un Work Item qui déplace du code tiers produit un chevauchement par ligne (H4), donc beaucoup de bruit.

---

## Annexe A — Expériences

Ces expériences ont été menées avec Git 2.45.2 (Windows) et Node 24.16 dans un répertoire temporaire hors du dépôt. Les scripts ne sont pas versionnés.

- **Comparaison git.** On exécute `git diff --no-index --diff-algorithm={myers,minimal,patience,histogram} --[no-]indent-heuristic` sur 8 paires de COBOL fictif, de e1 à e8 :
  - e1 : bloc IF entre deux blocs semblables ;
  - e2 : paragraphe devant un paragraphe semblable ;
  - e3 : réécriture d'un corps ;
  - e4 : déplacement ;
  - e5 : motif de [e417277][git-e417277] ;
  - e6 : numéros de séquence ;
  - e7 : `MOVE SPACES` répétés ;
  - e8 : paragraphes séparés par `*`.
- **Aléatoire git.** 300 programmes synthétiques de 12 paragraphes, chacun avec 1 à 4 éditions réalistes (insertion d'instruction, modification, suppression, insertion ou suppression de paragraphe, enveloppe `IF`). On compare les sorties de git avec `-U0`.
- **Prototype.** Il réunit plusieurs composants :
  - **histogram** : portage de la sémantique de `xhistogram.c`, avec seuil de 64, repli sur Myers, pile explicite, élagage optionnel ;
  - **Myers** : espace linéaire, minimal, sans heuristique ;
  - **patience** : lignes uniques, plus longue sous-suite croissante, repli sur Myers ;
  - **weave** : ADR-0003 avec insertion avant la ligne vivante suivante, plus R1 et R10 en option ;
  - **heuristiques d'alerte** : livraison vide, similarité < 0,5, échange de paire ou de livraisons qui divise par 2 la taille des écarts.

  Correction : sur 20 000 paires aléatoires, Myers est toujours valide et minimal, comparé à une programmation dynamique, et histogram comme patience sont toujours valides. Fidélité : la taille du diff de notre histogram égale celle de git 2.45 sur 300 paires répétitives sur 300.
- **Vérité terrain.** Un générateur à modèle (§3.4) produit des chaînes avec n entre 1 et 5, des programmes de 6 paragraphes et p ∈ {0 ; 0,3}. Il existe aussi un mode à lignes toutes distinctes. Les résultats sont au §2.4.
- **Performance.** Programmes de 50 000 lignes générés par paragraphes, mesures `process.hrtime` sur Node 24. La comparaison git utilise `git diff --no-index --stat`.
- **Limites.** Le COBOL synthétique est moins varié que du code réel. Le prototype n'implémente ni la compaction ni l'indent heuristic, d'où G1. Les mesures de temps viennent d'un seul poste.

---

## Sources

[nugroho]: https://doi.org/10.1007/s10664-019-09772-z
[nugroho-arxiv]: https://arxiv.org/abs/1902.02467
[myers86]: https://doi.org/10.1007/BF01840446
[heckel78]: https://doi.org/10.1145/359460.359467
[cohen2010]: https://bramcohen.livejournal.com/73318.html
[xhistogram]: https://github.com/git/git/blob/master/xdiff/xhistogram.c
[xpatience]: https://github.com/git/git/blob/master/xdiff/xpatience.c
[xdiffi]: https://github.com/git/git/blob/master/xdiff/xdiffi.c
[xprepare]: https://github.com/git/git/blob/master/xdiff/xprepare.c
[git-e417277]: https://github.com/git/git/commit/e417277ae99687b576e48cb477a7a50241ea0096
[git-433860f]: https://github.com/git/git/commit/433860f3d0beb0c6f205290bd16cda413148f098
[git-33de716]: https://github.com/git/git/commit/33de7163879ca83be7d6e1583c125f84e1e7c329
[git-1d028dc]: https://github.com/git/git/commit/1d028dc682d0cb4420fb124419ebc60e913d421c
[relnotes-214]: https://www.kernel.org/pub/software/scm/git/docs/RelNotes/2.14.0.adoc
[relnotes-177]: https://github.com/git/git/blob/77bd3ea9f54f1584147b594abc04c26ca516d987/Documentation/RelNotes/1.7.7.txt#L68-L70
[diff-options]: https://git-scm.com/docs/diff-options
[git-blame]: https://git-scm.com/docs/git-blame
[slider-tools]: https://github.com/mhagger/diff-slider-tools
[jgit-hist]: https://github.com/eclipse-jgit/jgit/blob/master/org.eclipse.jgit/src/org/eclipse/jgit/diff/HistogramDiff.java
[jgit-diffalg]: https://github.com/eclipse-jgit/jgit/blob/master/org.eclipse.jgit/src/org/eclipse/jgit/diff/DiffAlgorithm.java
[imara]: https://github.com/pascalkuthe/imara-diff/blob/master/Cargo.toml
[imara-hist]: https://github.com/pascalkuthe/imara-diff/blob/master/src/histogram.rs
[imara-slider]: https://github.com/pascalkuthe/imara-diff/blob/master/src/slider_heuristic.rs
[vscode-dldc]: https://github.com/microsoft/vscode/blob/main/src/vs/editor/common/diff/defaultLinesDiffComputer/defaultLinesDiffComputer.ts
[vscode-heur]: https://github.com/microsoft/vscode/blob/main/src/vs/editor/common/diff/defaultLinesDiffComputer/heuristicSequenceOptimizations.ts
[vscode-lineseq]: https://github.com/microsoft/vscode/blob/main/src/vs/editor/common/diff/defaultLinesDiffComputer/lineSequence.ts
[jsdiff]: https://github.com/kpdecker/jsdiff
[difflib]: https://docs.python.org/3/library/difflib.html
[rochkind75]: https://doi.org/10.1109/TSE.1975.6312866
[linelog-readme]: https://github.com/facebook/sapling/blob/main/eden/scm/lib/linelog/README
[linelog-ts]: https://github.com/facebook/sapling/blob/main/addons/isl/src/linelog.ts
[hg-48]: https://www.mercurial-scm.org/relnotes/4.8
[bzr-weave]: https://github.com/breezy-team/breezy/blob/upstream-3.2.1/breezy/bzr/weave.py
[roundy]: https://www.cs.tufts.edu/~nr/cs257/archive/david-roundy/Theory%20of%20patches.html
[darcs-2162]: https://hackage.haskell.org/package/darcs-2.16.2/changelog
[pijul-theory]: https://pijul.org/manual/theory.html
[pijul-conflicts]: https://pijul.org/manual/conflicts.html
[mimram]: https://arxiv.org/abs/1311.3903
[fc-model]: https://fast-check.dev/docs/advanced/model-based-testing/
[fc-reports]: https://fast-check.dev/docs/tutorials/quick-start/read-test-reports/
[chen2018]: https://doi.org/10.1145/3143561
[ibm-ref]: https://www.ibm.com/docs/en/cobol-zos/6.4.0?topic=structure-reference-format
[ibm-ind]: https://www.ibm.com/docs/en/cobol-zos/6.4.0?topic=format-indicator-area
[whatwg-textarea]: https://html.spec.whatwg.org/multipage/form-elements.html#the-textarea-element

**Articles**

- Y. S. Nugroho, H. Hata, K. Matsumoto, « How different are different diff algorithms in Git? », *Empirical Software Engineering* 25(1):790–823, 2020 — [doi:10.1007/s10664-019-09772-z][nugroho] ; [arXiv:1902.02467][nugroho-arxiv].
- E. W. Myers, « An O(ND) Difference Algorithm and Its Variations », *Algorithmica* 1:251–266, 1986 — [doi:10.1007/BF01840446][myers86].
- P. Heckel, « A technique for isolating differences between files », *CACM* 21(4):264–268, 1978 — [doi:10.1145/359460.359467][heckel78].
- M. J. Rochkind, « The Source Code Control System », *IEEE TSE* SE-1(4):364–370, 1975 — [doi:10.1109/TSE.1975.6312866][rochkind75].
- S. Mimram, C. Di Giusto, « A Categorical Theory of Patches », MFPS 2013, ENTCS 298 — [arXiv:1311.3903][mimram].
- T. Y. Chen et al., « Metamorphic Testing: A Review of Challenges and Opportunities », *ACM Computing Surveys* 51(1), art. 4, 2018 — [doi:10.1145/3143561][chen2018].
- D. Roundy, *Theory of patches* (darcs) — [archive Tufts][roundy].

**Code et commits**

- git : [xhistogram.c][xhistogram], [xpatience.c][xpatience], [xdiffi.c][xdiffi], [xprepare.c][xprepare].
- Commits git :
  - [433860f][git-433860f] (indent heuristic, M. Haggerty, 2016) ;
  - [33de716][git-33de716] (heuristique activée par défaut, 2017) ;
  - [1d028dc][git-1d028dc] (empreintes floues pour blame, 2019) ;
  - [e417277][git-e417277] (re-diff après glissement pour histogram, 2026, dans git 2.54.0).
- JGit : [HistogramDiff.java][jgit-hist], [DiffAlgorithm.java][jgit-diffalg].
- imara-diff : [histogram.rs][imara-hist], [slider_heuristic.rs][imara-slider], [Cargo.toml][imara].
- VS Code : [defaultLinesDiffComputer.ts][vscode-dldc], [heuristicSequenceOptimizations.ts][vscode-heur], [lineSequence.ts][vscode-lineseq].
- Sapling : [linelog README][linelog-readme], [linelog.ts][linelog-ts].
- Breezy : [weave.py][bzr-weave].
- [jsdiff][jsdiff], [diff-slider-tools][slider-tools].

**Documentation**

- git : [diff-options][diff-options], [git-blame][git-blame], [RelNotes 2.14.0][relnotes-214], [RelNotes 1.7.7][relnotes-177].
- [Mercurial 4.8][hg-48] ; [darcs 2.16.2 changelog][darcs-2162] ; Pijul : [theory][pijul-theory], [conflicts][pijul-conflicts].
- Python [difflib][difflib] ; fast-check : [model-based testing][fc-model], [rapports d'échec][fc-reports].
- IBM Enterprise COBOL 6.4 : [Reference format][ibm-ref], [Indicator area][ibm-ind] ; [WHATWG HTML, textarea][whatwg-textarea].
- Blog de Bram Cohen : [Patience Diff Advantages (2010)][cohen2010].
