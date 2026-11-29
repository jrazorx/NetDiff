# Diff structurel de sources COBOL : ce qui existe et ce qu'on peut réutiliser

Notes de recherche du 2026-11-29.

Conventions :
- **[primaire]** : dépôt, fichier source, licence, registre npm, documentation officielle ou article lu directement.
- **[secondaire]** : information rapportée par un tiers (autre article, forum), ou résumé d'un article que je n'ai pas lu en entier.
- **[extrait de recherche]** : vu seulement dans l'extrait d'un moteur de recherche, page non lue. À confirmer.
- **[déduction]** : mon raisonnement, pas une source.

Méthode :
- Les dépôts GitHub ont été lus par l'API GitHub (`gh api`) le 2026-11-29. Les commits de tête lus sont listés en annexe.
- Les paquets npm ont été téléchargés dans un dossier temporaire, hors du dépôt, pour être mesurés et fouillés (`grep`). Aucun n'a été exécuté. Les tailles gzip sont celles de `gzip -c` au niveau par défaut.
- Les articles PDF ont été lus avec `pdftotext`.
- Le site de Semantic Designs n'a pas pu être lu : son certificat TLS est expiré. Seuls les extraits du moteur de recherche sont disponibles.
- Je n'ai pas exécuté l'outil ANTLR. La taille d'un analyseur COBOL généré en JavaScript n'est donc **pas mesurée**.

Ce qui est déjà documenté ailleurs dans le dépôt, et que je ne refais pas ici :
- Options SuperC et bascules IDz : [ibm_rdz_superc.md](../Découpage%20des%20blocs%20de%20diff%20COBOL/ibm_rdz_superc.md).
- Présentation des blocs dans BMC, Endevor, Rocket, Zowe : [autres_outils_mainframe.md](../Découpage%20des%20blocs%20de%20diff%20COBOL/autres_outils_mainframe.md).
- Règles IBM du format fixe, et colorateurs COBOL (Prism, highlight.js, CodeMirror, Shiki, tree-sitter-cobol, Che4z) : [stack-technique.md §5](../../../docs/research/stack-technique.md).

---

## Sommaire

1. [Outils et algorithmes de diff structurel](#q1-outils-et-algorithmes-de-diff-structurel)
2. [Analyseurs COBOL utilisables dans un navigateur, sans WebAssembly ni eval](#q2-analyseurs-cobol-utilisables-dans-un-navigateur-sans-webassembly-ni-eval)
3. [Bonnes pratiques documentées pour comparer du COBOL](#q3-bonnes-pratiques-documentées-pour-comparer-du-cobol)
4. [« Structurel allégé » : découper en instructions ou en phrases, puis comparer ces unités](#q4-structurel-allégé--découper-en-instructions-ou-en-phrases-puis-comparer-ces-unités)
5. [Ce qu'on pourrait réutiliser pour NetDiff](#ce-quon-pourrait-réutiliser-pour-netdiff)
6. [Annexe : versions et commits lus](#annexe--versions-et-commits-lus)

---

## Q1. Outils et algorithmes de diff structurel

### Takeaway

Aucun outil libre de diff structurel ne gère COBOL : ni GumTree, ni Difftastic, ni diffsitter, ni Mergiraf, ni SemanticDiff, ni srcDiff. Le seul diff structurel COBOL trouvé est un produit commercial, le *COBOL Smart Differencer* de Semantic Designs. Les outils libres sont écrits en Java, en Rust ou en C++, et ceux qui reposent sur tree-sitter auraient besoin de WebAssembly dans un navigateur. Aucun n'est donc embarquable tel quel dans NetDiff. Ce qui se réutilise, ce sont leurs **algorithmes**, publiés et bien décrits. Le plus proche du besoin de NetDiff est ChangeDistiller : ses feuilles sont des **instructions**, appariées par similarité de bigrammes. Côté JavaScript, il n'existe aucun portage sérieux de GumTree. On ne trouve que de petites bibliothèques de distance d'édition d'arbres (Zhang-Shasha) et des paquets très jeunes.

### Vue d'ensemble

| Outil | COBOL ? | Algorithme | Langage, licence, version | Portable dans NetDiff ? |
|---|---|---|---|---|
| GumTree | Non | Haut-bas glouton sur sous-arbres identiques, puis bas-haut (Dice), puis RTED sur les petits sous-arbres | Java, LGPL-3.0, v4.1.0 du 2026-10-09 | Non (Java). L'algorithme se réimplémente. |
| Difftastic | Non | Plus court chemin (Dijkstra) dans un graphe de positions sur deux arbres | Rust, MIT, 0.72.0 du 2026-10-29 | Non (Rust + tree-sitter natif) |
| diffsitter | Non | LCS sur les feuilles de l'arbre tree-sitter | Rust, MIT, v0.9.0 du 2025-04-27 | Non |
| Mergiraf | Non | GumTree « classique » + fusion de triplets PCS (lignée Spork) | Rust, GPL-3.0, v0.20.0 du 2026-09-26 | Non (Rust, et GPL) |
| SemanticDiff | Non | Non publié (propriétaire) | Extension VS Code et application GitHub | Non (propriétaire) |
| ChangeDistiller | Non (Java seulement) | Chawathe adapté : feuilles = instructions, bigrammes (Dice) | Java, Apache-2.0 | Non (Java). L'algorithme se réimplémente. |
| srcDiff | Non (C, C++, Java) | Règles métier (« match », « convertibility », « nesting ») sur l'arbre srcML | C++, GPL-3.0 | Non |
| COBOL Smart Differencer (Semantic Designs) | **Oui** | Diff d'AST COBOL | Propriétaire | Non |

### Cited Findings

**GumTree**
- [primaire] Le README le présente comme un diff qui suit la syntaxe et détecte les éléments déplacés ou renommés. Langages cités : C, Java, JavaScript, Python, R, Ruby. — [README](https://github.com/GumTreeDiff/gumtree/blob/main/README.md)
- [primaire] Licence LGPL-3.0. — [LICENSE](https://github.com/GumTreeDiff/gumtree/blob/main/LICENSE)
- [primaire] Dernière version v4.1.0 du 2026-10-09. — [releases](https://github.com/GumTreeDiff/gumtree/releases)
- [primaire] La page *Languages* du wiki liste C, C++, C#, CMake, CSS, Go, Haskell, Java, JavaScript, Kotlin, OCaml, PHP, Python, R, Ruby, Rust, Swift, TSX, TypeScript, JSON, YAML et XML. La plupart passent par tree-sitter, et srcML demande un exécutable externe. COBOL n'y figure pas. — [wiki Languages](https://github.com/GumTreeDiff/gumtree/wiki/Languages)
- [primaire] Les générateurs tree-sitter du code (`gen.treesitter-ng`) couvrent CMake, C#, C, C++, Go, Haskell, JavaScript, Java, Kotlin, OCaml, PHP, Python, R, Ruby, Rust, Swift, TSX et TypeScript. Aucun fichier du dépôt ne contient « cobol » dans son chemin. — [gen.treesitter-ng](https://github.com/GumTreeDiff/gumtree/tree/main/gen.treesitter-ng/src/main/java/com/github/gumtreediff/gen/treesitterng)
- [primaire] L'enveloppe Python `tree-sitter-parser` est sous AGPL-3.0. Sa liste ne contient pas COBOL. Seule la configuration de règles Java y est dite opérationnelle. — [tree-sitter-parser README](https://github.com/GumTreeDiff/tree-sitter-parser)
- [primaire] Aucun ticket ne mentionne COBOL. — [recherche « cobol » dans les tickets](https://github.com/GumTreeDiff/gumtree/issues?q=cobol)
- [primaire] Algorithme (article ASE 2014). La phase haut-bas cherche, de la plus grande hauteur à la plus petite, les sous-arbres isomorphes (test en O(1) par hachage) et en fait des « ancres ». La phase bas-haut associe deux nœuds internes de même étiquette quand la mesure de Dice sur leurs descendants déjà appariés dépasse `minDice`. Elle applique ensuite un algorithme optimal sans déplacement (RTED) aux descendants restants, si les deux sous-arbres font moins de `maxSize` nœuds. Valeurs recommandées : `minHeight = 2`, `minDice = 0.5`, `maxSize = 100`. Pire cas annoncé : O(n²). — [Falleri et al., ASE 2014 (HAL)](https://hal.science/hal-01054552/document), [DOI 10.1145/2642937.2642982](https://doi.org/10.1145/2642937.2642982)
- [primaire] Le code contient aussi les apparieurs ChangeDistiller, RTED, Zhang-Shasha, un apparieur « simple » et un « hybrid ». — [matchers](https://github.com/GumTreeDiff/gumtree/tree/main/core/src/main/java/com/github/gumtreediff/matchers)
- [primaire] Deux articles plus récents sont cités : optimisation des hyperparamètres (TSE 2023) et version passant à l'échelle (ICSE 2024). — [README, section « Citing GumTree »](https://github.com/GumTreeDiff/gumtree/blob/main/README.md). [secondaire] DOI de l'article ICSE 2024 : 10.1145/3597503.3639148 — [page ICSE 2024](https://conf.researchr.org/details/icse-2024/icse-2024-research-track/148/Fine-grained-accurate-and-scalable-source-differencing)
- [primaire] Le seul composant JavaScript de l'organisation est `jsparser`, un analyseur JS qui alimente GumTree. Ce n'est pas un portage de l'algorithme. — [GumTreeDiff/jsparser](https://github.com/GumTreeDiff/jsparser)

**Difftastic**
- [primaire] MIT, Rust, version 0.72.0 du 2026-10-29. — [dépôt](https://github.com/Wilfred/difftastic), [releases](https://github.com/Wilfred/difftastic/releases)
- [primaire] La liste des langages (Ada, Apex, Assembly, Bash, C, … Fortran, …) ne contient pas COBOL. Chaque langage correspond à une grammaire tree-sitter. — [languages_supported.md](https://github.com/Wilfred/difftastic/blob/master/manual/src/languages_supported.md)
- [primaire] Pour ajouter un langage, il faut une grammaire tree-sitter « raisonnablement complète et maintenue », de préférence publiée comme crate Rust. La configuration déclare les nœuds atomiques et les paires de délimiteurs. — [adding_a_parser.md](https://github.com/Wilfred/difftastic/blob/master/manual/src/adding_a_parser.md)
- [primaire] Le diff y est un problème de plus court chemin. Un sommet est une paire de positions dans les deux arbres. Les arêtes sont « nœud nouveau à gauche », « nœud nouveau à droite » ou « les nœuds correspondent ». Dijkstra parcourt le graphe en construisant les voisins à la volée. — [diffing.md](https://github.com/Wilfred/difftastic/blob/master/manual/src/diffing.md)
- [déduction] Ces trois types d'arêtes ne comprennent pas d'opération « déplacé ». Un paragraphe déplacé apparaît donc comme une suppression et un ajout.
- [primaire] En cas d'erreur d'analyse, Difftastic revient à un diff ligne. Le seuil se règle avec `DFT_PARSE_ERROR_LIMIT`. — [tricky_cases.md, « Invalid Syntax »](https://github.com/Wilfred/difftastic/blob/master/manual/src/tricky_cases.md)
- [primaire] Aucun ticket ne mentionne COBOL. — [recherche « cobol »](https://github.com/Wilfred/difftastic/issues?q=cobol)

**diffsitter**
- [primaire] MIT, Rust. Le README dit l'outil loin d'être prêt pour la production. Langages : Bash, C#, C++, CSS, Go, Java, OCaml, PHP, Python, Ruby, Rust, TypeScript/TSX, HCL. Pas de COBOL. — [README](https://github.com/afnanenayet/diffsitter)
- [primaire] Dernière version stable v0.9.0 du 2025-04-27, plus des builds `nightly`. — [releases](https://github.com/afnanenayet/diffsitter/releases)
- [secondaire] Selon le manuel de Difftastic, diffsitter calcule une LCS sur les feuilles de l'arbre. — [tree_diffing.md](https://github.com/Wilfred/difftastic/blob/master/manual/src/tree_diffing.md)

**Mergiraf**
- [primaire] GPL-3.0, Rust. Version v0.20.0 du 2026-09-26. — [LICENSE.txt](https://codeberg.org/mergiraf/mergiraf/src/branch/main/LICENSE.txt), [releases](https://codeberg.org/mergiraf/mergiraf/releases)
- [primaire] Langages : une trentaine de langages de programmation, dont Fortran, plus des formats déclaratifs. Pas de COBOL. — [languages.md](https://codeberg.org/mergiraf/mergiraf/src/branch/main/doc/src/languages.md)
- [primaire] Architecture reprise de Spork. Les trois révisions sont analysées par tree-sitter, puis appariées avec l'algorithme GumTree « classique ». Les feuilles qui s'étendent sur plusieurs lignes (commentaires, littéraux) sont redécoupées en lignes. Une erreur d'analyse fait revenir à la fusion ligne à ligne. — [architecture.md](https://codeberg.org/mergiraf/mergiraf/src/branch/main/doc/src/architecture.md)

**SemanticDiff**
- [primaire] Diff « conscient du langage », livré comme extension VS Code et comme application GitHub. Langages listés : Go, JavaScript, TypeScript, Python, C#, Java, CSS, SCSS, JSON, Rust, Vue, HTML, Lua, XML. Pas de COBOL. — [semanticdiff.com](https://semanticdiff.com/)
- [primaire] Le code doit être syntaxiquement correct, sinon l'outil affiche un diff de repli ou échoue. — [Limitations](https://semanticdiff.com/docs/limitations/)
- [primaire] Le dépôt public ne sert qu'au support communautaire, et aucun ticket ne mentionne COBOL. — [Sysmagine/SemanticDiff](https://github.com/Sysmagine/SemanticDiff), [recherche « cobol »](https://github.com/Sysmagine/SemanticDiff/issues?q=cobol)

**ChangeDistiller**
- [primaire] Article : Fluri, Würsch, Pinzger, Gall, *Change Distilling: Tree Differencing for Fine-Grained Source Code Change Extraction*, IEEE TSE 33(11), 2007. — [DOI 10.1109/TSE.2007.70731](https://doi.org/10.1109/TSE.2007.70731). Lu dans la [copie PDF publique](https://notes.billmill.org/images/Change_DistillingTree_Differencing_for_Fine-Graine.pdf).
- [primaire] Dans l'arbre, les feuilles sont les **instructions** (appels de méthode, conditions…) et les nœuds internes sont les structures (`if`, boucles). Les feuilles sont appariées par similarité de bigrammes (coefficient de Dice sur les n-grammes), les structures par la similarité de sous-arbres de Chawathe. — même article, résumé et §3
- [primaire] Configuration retenue : deux feuilles s'apparient si elles ont la même étiquette et une similarité de bigrammes d'au moins f = 0,6. On garde la **meilleure** correspondance, pas la première. Deux nœuds internes s'apparient si la part de feuilles communes atteint t = 0,6 et si leurs valeurs (par exemple la condition d'un `if`) sont aussi similaires. Si les valeurs diffèrent mais que la part de feuilles communes atteint 0,8, l'appariement tient quand même. Quand les deux racines comparées ont quatre descendants ou moins, t descend à 0,4. — même article, §3.4 et §5
- [primaire] Les auteurs ont choisi les bigrammes parce qu'ils résistent mieux que Levenshtein aux renommages qui changent l'ordre des mots dans un identifiant. — même article, §3.1.2
- [primaire] La réimplémentation dans GumTree utilise une distance de q-grammes avec un seuil par défaut de 0,5 pour les feuilles. — [ChangeDistillerLeavesMatcher.java](https://github.com/GumTreeDiff/gumtree/blob/main/core/src/main/java/com/github/gumtreediff/matchers/heuristic/cd/ChangeDistillerLeavesMatcher.java)
- [primaire] Code original : miroir GitHub d'un dépôt Bitbucket, sans fichier LICENSE, mais les en-têtes des sources indiquent Apache-2.0. Dernier push en 2018. Il analyse le Java avec JDT. — [dépôt](https://github.com/sealuzh/tools-changedistiller), [en-tête de ChangeDistiller.java](https://github.com/sealuzh/tools-changedistiller/blob/master/src/main/java/ch/uzh/ifi/seal/changedistiller/ChangeDistiller.java)

**srcDiff**
- [primaire] Diff syntaxique construit sur srcML (arbre XML qui conserve tout le texte d'origine). Il est piloté par des règles plutôt que par la recherche d'un script d'édition minimal. Langages : C, C++ et Java ; C# et Python sont en cours. — [Decker et al., outil srcDiff, PDF](https://www.cs.kent.edu/~jmaletic/papers/ICSME26-srcDiff.pdf)
- [primaire] Les règles se rangent en trois familles :
  - **Match** : deux éléments du même type sont appariés plutôt que remplacés. Exemples : une fonction de même nom, ou une boucle de même condition même si son corps est réécrit.
  - **Convertibility** : un `for` devenu `while` est signalé comme converti, et ses enfants sont comparés.
  - **Nesting** : du code existant enveloppé dans une nouvelle structure, par exemple un `if` ajouté autour d'un bloc.

  Sinon, srcDiff se rabat sur une similarité syntaxique et textuelle. — même PDF, §II.C
- [primaire] Dans une étude auprès d'environ 70 participants, srcDiff a été jugé plus compréhensible que GumTree et que les diffs ligne. — même PDF, §II.D ; article de revue : [DOI 10.1002/smr.2226](https://doi.org/10.1002/smr.2226)
- [primaire] GPL-3.0, C++. — [srcDiff/srcDiff](https://github.com/srcDiff/srcDiff)

**Autres algorithmes à connaître**
- [extrait de recherche] *truediff* (Erdweg, Szabó, Pacak, PLDI 2021) : diff structurel en temps linéaire. L'équivalence des sous-arbres, avec et sans littéraux, y est décidée par hachage cryptographique plutôt que par des scores de similarité. Ses patchs sont de taille comparable à ceux de GumTree, en environ dix fois moins de temps. — [PDF](https://www.pl.informatik.uni-mainz.de/files/2021/06/truediff.pdf)
- [primaire] RefactoringMiner AST diff (Alikhanifard, Tsantalis, TOSEM) : part d'un meilleur appariement des **instructions** et tient compte des refactorisations. Java. — [arXiv 2403.05939](https://arxiv.org/abs/2403.05939)
- [primaire] BDiff (2025) : diff **textuel** qui reconnaît deux actions de bloc (déplacement, copie) et cinq actions de ligne. Il construit l'ensemble des correspondances possibles de lignes et de blocs, puis choisit avec l'algorithme de Kuhn-Munkres. Aucun lien vers le code ni licence sur la page. — [arXiv 2510.21094](https://arxiv.org/abs/2510.21094)

**Le seul diff structurel COBOL trouvé : Semantic Designs**
- [extrait de recherche] Le *COBOL Smart Differencer* compare deux sources COBOL. Il analyse la syntaxe COBOL (mots-clés, identifiants, constantes) et ignore blancs et commentaires. Il rend les écarts en opérations du langage : insertion, suppression, copie, fusion, renommage global, par portée ou ponctuel. Dialectes cités : ANSI85, IBM VS II, IBM Enterprise. — [COBOL Smart Differencer](https://www.semanticdesigns.com/Products/SmartDifferencer/COBOLSmartDifferencer.html), [famille Smart Differencer](https://www.semanticdesigns.com/Products/SmartDifferencer/). Page non lue : certificat TLS expiré.
- [extrait de recherche] L'éditeur reconnaît que ses versions ignorent encore les réordonnancements de déclarations sans effet. — même source

**Bibliothèques JavaScript / TypeScript de diff d'arbres**

| Paquet | Version, date | Licence | Taille, dépendances | Remarque |
|---|---|---|---|---|
| [edit-distance](https://www.npmjs.com/package/edit-distance) | 1.0.5, 2022-02-08 | Apache-2.0 | 25,8 Ko décompressé, aucune dépendance | Levenshtein et distance d'édition d'arbres Zhang-Shasha (1989), avec l'appariement ([README](https://github.com/schulzch/edit-distance-js)). Environ 15 500 téléchargements par semaine. |
| [zhang-shasha](https://www.npmjs.com/package/zhang-shasha) | 1.0.0, 2018-03-25 | **License Zero Reciprocal** ([LICENSE](https://github.com/kemitchell/zhang-shasha.js/blob/master/LICENSE)) | 16 Ko | Licence réciproque, donc pas une licence permissive de type MIT |
| [jqgram](https://www.npmjs.com/package/jqgram) | 0.2.5, 2013-07-03 | MIT | 2 dépendances | Approximation pq-gram, abandonné |
| [@se2p/pq-distance](https://www.npmjs.com/package/@se2p/pq-distance) | 1.1.0, 2025-10-06 | LGPL-3.0-only | 53 Ko | pq-gram |
| [@dovyih/x-tree-diff](https://www.npmjs.com/package/@dovyih/x-tree-diff) | 0.0.2-alpha.21, 2020 | MPL-2.0 | dépend de `md5` et `xml2js` | Alpha, pour arbres XML |
| [@ossl-dev/differens-core](https://www.npmjs.com/package/@ossl-dev/differens-core) | 0.2.0, 2026-08-13 | MIT | 32 Ko | Appariement « dans la lignée de GumTree ». Dépôt créé en 2026-08, 1 étoile, et le README annonce un passage à Rust ([dépôt](https://github.com/ossl-dev/differens)). |
| [@phoenixaihub/diffsense](https://www.npmjs.com/package/@phoenixaihub/diffsense) | 1.0.0, 2026-04-18 | MIT | dépend de `tree-sitter` natif | Inutilisable sans tree-sitter |

Les données de la table (versions, dates, licences, tailles, téléchargements) viennent du registre npm (`registry.npmjs.org/<paquet>/latest`) et de `api.npmjs.org/downloads`, consultés le 2026-11-29 [primaire]. Une recherche GitHub ne trouve aucun portage TypeScript ou JavaScript de GumTree [primaire] — [recherche](https://github.com/search?q=gumtree+language%3ATypeScript&type=repositories).

---

## Q2. Analyseurs COBOL utilisables dans un navigateur, sans WebAssembly ni eval

### Takeaway

Une seule voie passe techniquement la CSP de NetDiff : la grammaire ANTLR `cobol85` de grammars-v4, sous MIT, avec le runtime JavaScript `antlr4`, sous BSD-3. Le runtime ne contient ni `eval` ni `new Function` (vérifié), et le code généré est un tableau de nombres désérialisé au chargement. Mais cette grammaire suppose une entrée déjà **prétraitée**. Le préprocesseur (format fixe, lignes de suite, COPY/REPLACING, balisage des `EXEC SQL/CICS`) n'existe qu'en Java et serait à porter. Les tests JavaScript de grammars-v4 ne portent que sur un « Hello World » en majuscules et en format libre. Et la taille de l'analyseur généré (595 règles, 565 jetons) n'est pas connue. Toutes les autres options ont un défaut rédhibitoire :
- Java : ProLeap, Che4z, Koopa ;
- C et GPL : GnuCOBOL ;
- WebAssembly : toutes les grammaires tree-sitter.

Constat transversal : **tous** les analyseurs lus traitent les lignes `D` comme du code ordinaire (ProLeap, Che4z, tree-sitter-cobol), sauf GnuCOBOL. Ce dernier les supprime tant que son drapeau `cb_flag_debugging_line` n'est pas levé, ce que fait `WITH DEBUGGING MODE`.

### Vue d'ensemble

| Analyseur | Licence | Langage | Navigateur sans WASM ni eval ? | Colonnes, lignes D | COPY/REPLACING | EXEC SQL/CICS |
|---|---|---|---|---|---|---|
| grammars-v4 `cobol85` + `antlr4` (JS) | MIT (grammaire), BSD-3 (runtime) | ANTLR → JS/TS | **Oui**, techniquement | Dans le préprocesseur **Java** ; D = code | Préprocesseur Java : remplacement par regex | Balisés `*>EXECSQL` par le préprocesseur, gardés comme texte |
| idem + `antlr4ng` (TS) | BSD-3 | TS | Oui, techniquement | idem | idem | idem |
| ProLeap | MIT | Java | Non | D = code | Oui | Extraits comme texte |
| Che4z COBOL LS | **EPL-2.0** | Java (serveur) | Non : la version web n'a pas d'analyseur | D = code | Oui | Grammaires Db2 et CICS complètes |
| tree-sitter-cobol (yutaro-sakamoto) | MIT | C → WASM | Non (WASM) | Scanner en colonnes ; D lu comme du code | `copy_statement` analysé, non exécuté | Aucune règle |
| tree-sitter-cobol-enterprise (Spantree) | MIT | C → WASM | Non (WASM) | Format fixe 1-80 | Directives analysées | Nœuds typés |
| Koopa | BSD | Java | Non | Fixe, libre, variable | Oui, avec REPLACING | Accepte des fragments |
| GnuCOBOL | GPL-3.0 (cobc) | C, Bison, Flex | Non | D supprimées sauf mode débogage | Oui | Hors compilateur |

### Cited Findings

**grammars-v4 `cobol85` (ANTLR 4)**
- [primaire] Deux grammaires : `Cobol85.g4` (84 396 octets) et `Cobol85Preprocessor.g4` (21 063 octets), plus un préprocesseur Java sous `cobol85/Java/io/proleap/cobol/preprocessor`. Dernier commit sur le dossier : 2026-11-28 (simple changement de lien). — [dossier cobol85](https://github.com/antlr/grammars-v4/tree/master/cobol85)
- [primaire] En-tête : copyright Ulrich Wolffgang (ProLeap) 2017, licence MIT. La grammaire passe la suite de tests NIST et doit être utilisée avec le préprocesseur fourni, qui exécute les COPY et REPLACE. — [Cobol85.g4](https://github.com/antlr/grammars-v4/blob/master/cobol85/Cobol85.g4)
- [primaire] Cibles testées par la CI de grammars-v4 : CSharp, Dart, Java, JavaScript, Python3, TypeScript, Antlr4ng. — [desc.xml](https://github.com/antlr/grammars-v4/blob/master/cobol85/desc.xml)
- [primaire] Le seul exemple de test fait 256 octets : un « Hello World » en majuscules, sans colonnes de séquence. — [examples/example1.txt](https://github.com/antlr/grammars-v4/blob/master/cobol85/examples/example1.txt)
- [déduction] La CI prouve donc que l'analyseur se génère et lit un programme trivial dans chaque cible. Elle ne prouve rien sur du COBOL réel en JavaScript.
- [primaire] Structure de la PROCEDURE DIVISION :
  - `procedureDivisionBody : paragraphs procedureSection*` ;
  - `paragraphs : sentence* paragraph*` ;
  - `paragraph : paragraphName DOT_FS (alteredGoTo | sentence*)` ;
  - `sentence : statement* DOT_FS` ;
  - `statement` est une alternative entre les verbes (`acceptStatement | addStatement | …`).

  C'est exactement la hiérarchie paragraphe / phrase / instruction. — [Cobol85.g4](https://github.com/antlr/grammars-v4/blob/master/cobol85/Cobol85.g4)
- [primaire] Les mots-clés sont insensibles à la casse : chaque lettre est un fragment du type `A : 'a' | 'A'`. `DOT_FS` est un point suivi d'un blanc ou de la fin du fichier. — même fichier
- [primaire] La grammaire principale attend des lignes `EXEC` déjà balisées par le préprocesseur (`*>EXECSQL`, `*>EXECCICS`, `*>EXECSQLIMS`) et des commentaires réécrits en `*>`. — même fichier, jetons `EXECSQLLINE`, `EXECCICSLINE`, `COMMENTLINE`
- [primaire] Le préprocesseur reconnaît `COPY … REPLACING`, `REPLACE`, `EXEC CICS … END-EXEC`, `EXEC SQL … END-EXEC`, le pseudo-texte `==…==` et les options `PROCESS`/`CBL`. Pas de `LEADING`/`TRAILING`, donc pas de remplacement de mot partiel au sens de la norme. — [Cobol85Preprocessor.g4](https://github.com/antlr/grammars-v4/blob/master/cobol85/Cobol85Preprocessor.g4)
- [primaire] Formats du préprocesseur Java : `FIXED` (1-6 séquence, 7 indicateur, 8-12 zone A, 13-72 zone B, 73-80 commentaire), `VARIABLE` et `TANDEM`. Dialectes : ANSI85, MF, OSVS. — [CobolPreprocessor.java](https://github.com/antlr/grammars-v4/blob/master/cobol85/Java/io/proleap/cobol/preprocessor/CobolPreprocessor.java)
- [primaire] Les lignes `D` ou `d` deviennent le type `DEBUG`. Le traitement de l'indicateur remplace alors l'indicateur par un espace et garde la ligne comme du code. — [CobolLineReaderImpl.java](https://github.com/antlr/grammars-v4/blob/master/cobol85/Java/io/proleap/cobol/preprocessor/sub/line/reader/impl/CobolLineReaderImpl.java), [CobolLineIndicatorProcessorImpl.java](https://github.com/antlr/grammars-v4/blob/master/cobol85/Java/io/proleap/cobol/preprocessor/sub/line/rewriter/impl/CobolLineIndicatorProcessorImpl.java)
- [primaire] REPLACING est appliqué par `Pattern.compile(...).matcher(texte).replaceAll(...)`. Les mots du texte à remplacer sont cités littéralement et reliés par `[\r\n\s]+`. Il n'y a ni bornes de mot ni option d'insensibilité à la casse. — [CobolReplacementMapping.java](https://github.com/antlr/grammars-v4/blob/master/cobol85/Java/io/proleap/cobol/preprocessor/sub/document/impl/CobolReplacementMapping.java)
- [déduction] Ce remplacement n'obéit donc pas aux règles d'IBM, qui comparent des mots de texte (voir Q3). Il remplacerait `:TAG:` partout où la chaîne apparaît.
- [primaire] Retours d'utilisateurs :
  - Le rôle des deux grammaires déroute (#3716). On est renvoyé vers le code ProLeap pour l'enchaînement. — [#3716](https://github.com/antlr/grammars-v4/issues/3716)
  - Utilisée sans le préprocesseur, la grammaire échoue sur un simple commentaire `*` en colonne 7 (#2203). — [#2203](https://github.com/antlr/grammars-v4/issues/2203)
  - Un utilisateur dit avoir dû beaucoup modifier la grammaire. Il a eu des problèmes de mémoire liés aux caches DFA d'ANTLR sur 100 000 fichiers (#2315). — [#2315](https://github.com/antlr/grammars-v4/issues/2315)
- [primaire] Taille de la grammaire, comptée par expression régulière sur les noms de règle seuls sur leur ligne : environ 595 règles d'analyse et 565 règles lexicales. — [Cobol85.g4](https://github.com/antlr/grammars-v4/blob/master/cobol85/Cobol85.g4)
- [déduction] L'analyseur généré embarque un ATN sérialisé proportionnel à ces nombres. Je n'ai pas mesuré sa taille, et il faut la mesurer avant toute décision.

**Runtimes ANTLR pour JavaScript et TypeScript**
- [primaire] `antlr4` 4.13.2 du 2024-08-03, BSD-3-Clause, aucune dépendance. Mesures :
  - bundle navigateur `dist/antlr4.web.mjs` : 115 719 octets, 30 075 octets en gzip ;
  - aucune occurrence de `eval(`, de `new Function(` ni de `WebAssembly` ;
  - les 7 occurrences de « Function( » sont `equalsFunction(` et `hashFunction(` ;
  - rien non plus dans `src/`.

  — [npm antlr4](https://www.npmjs.com/package/antlr4)
- [primaire] Le gabarit de génération JavaScript écrit `const serializedATN = [ … ]` puis `new antlr4.atn.ATNDeserializer().deserialize(serializedATN)`. Le gabarit TypeScript fait de même avec `_serializedATN: number[]`. Aucun `eval` dans les deux. — [JavaScript.stg](https://github.com/antlr/antlr4/blob/dev/tool/resources/org/antlr/v4/tool/templates/codegen/JavaScript/JavaScript.stg), [TypeScript.stg](https://github.com/antlr/antlr4/blob/dev/tool/resources/org/antlr/v4/tool/templates/codegen/TypeScript/TypeScript.stg)
- [primaire] `antlr4ng` 3.0.16 du 2025-03-03, BSD-3-Clause, aucune dépendance. `dist/index.mjs` fait 480 925 octets non minifié (107 288 en gzip), sans `eval`. Le générateur `antlr-ng` (MIT, 1.0.10 du 2025-06-12) est écrit en TypeScript, sans Java. — [npm antlr4ng](https://www.npmjs.com/package/antlr4ng), [npm antlr-ng](https://www.npmjs.com/package/antlr-ng), [dépôt antlr4ng](https://github.com/mike-lischke/antlr4ng)
- [primaire] Preuve d'usage réel : les extensions de dialecte d'Eclipse Che4z (IDMS, DaCo) génèrent leurs analyseurs avec `antlr-ng -Dlanguage=TypeScript` et importent `antlr4ng` à l'exécution. — [idms-dialect-support/package.json](https://github.com/eclipse-che4z/che-che4z-lsp-for-cobol/blob/development/clients/idms-dialect-support/package.json), [parsing.ts](https://github.com/eclipse-che4z/che-che4z-lsp-for-cobol/blob/development/clients/idms-dialect-support/src/engine/parsing.ts)

**ProLeap COBOL parser**
- [primaire] Analyseur Java fondé sur ANTLR 4. Il produit un AST et un graphe sémantique (flux de données et de contrôle). `EXEC SQL`, `EXEC SQLIMS` et `EXEC CICS` sont extraits comme texte. La suite NIST passe. Licence MIT. L'exemple d'AST montre `paragraphs → sentence → statement`. Artefact Maven `io.github.uwol:proleap-cobol-parser:4.0.0`. Dernier commit le 2026-03-01 (CI). — [README](https://github.com/uwol/proleap-cobol-parser)
- [déduction] La grammaire est la même que `cobol85` de grammars-v4 (même auteur, même en-tête). Le préprocesseur Java lu dans grammars-v4 vient du même code (`io.proleap.cobol.preprocessor`). La version actuelle de ProLeap peut en différer.

**Eclipse Che4z COBOL Language Support (Broadcom/Zowe)**
- [primaire] Version 2.5.2 du 2026-11-19, licence EPL-2.0. — [releases](https://github.com/eclipse-che4z/che-che4z-lsp-for-cobol/releases), [LICENSE.md](https://github.com/eclipse-che4z/che-che4z-lsp-for-cobol/blob/development/LICENSE.md)
- [primaire] Le serveur de langage tourne sur Java, ou à défaut sur un binaire natif `engine.exe`. — [README](https://github.com/eclipse-che4z/che-che4z-lsp-for-cobol/blob/development/README.md)
- [primaire] L'extension a un point d'entrée `browser` (`dist/web/extension.js`). Mais la version web n'enregistre que des extraits de code, des complétions et la tabulation intelligente : aucun analyseur. — [package.json](https://github.com/eclipse-che4z/che-che4z-lsp-for-cobol/blob/development/clients/cobol-lsp-vscode-extension/package.json), [src/web/extension.ts](https://github.com/eclipse-che4z/che-che4z-lsp-for-cobol/blob/development/clients/cobol-lsp-vscode-extension/src/web/extension.ts)
- [primaire] Grammaires du serveur :
  - [CobolParser.g4](https://github.com/eclipse-che4z/che-che4z-lsp-for-cobol/blob/development/server/parser/src/main/antlr4/org/eclipse/lsp/cobol/core/CobolParser.g4) : 52 Ko ;
  - CobolLexer.g4 : 30 Ko ;
  - [CICSParser.g4](https://github.com/eclipse-che4z/che-che4z-lsp-for-cobol/blob/development/server/engine/src/main/antlr4/org/eclipse/lsp/cobol/implicitDialects/cics/CICSParser.g4) : 173 Ko ;
  - [Db2SqlExecParser.g4](https://github.com/eclipse-che4z/che-che4z-lsp-for-cobol/blob/development/server/engine/src/main/antlr4/org/eclipse/lsp/cobol/implicitDialects/sql/Db2SqlExecParser.g4) : 133 Ko.

  [déduction] À en juger par leur taille, ce sont les grammaires CICS et SQL les plus complètes trouvées, mais elles tournent côté Java.
- [primaire] Lignes `D` : le lecteur IBM range `d` et `D` dans le type `DEBUG`. Le traitement de l'indicateur ne traite à part que les commentaires, les directives et les suites. Une ligne `DEBUG` est donc gardée comme du code. — [IbmCobolLineReader.java](https://github.com/eclipse-che4z/che-che4z-lsp-for-cobol/blob/development/server/engine/src/main/java/org/eclipse/lsp/cobol/dialects/ibm/IbmCobolLineReader.java), [LineIndicatorProcessor.java](https://github.com/eclipse-che4z/che-che4z-lsp-for-cobol/blob/development/server/engine/src/main/java/org/eclipse/lsp/cobol/core/preprocessor/delegates/rewriter/LineIndicatorProcessor.java)
- **EPL-2.0 et MIT** :
  - [primaire] Distribuer le « Program » sous une forme autre que le source, par exemple minifié dans un bundle, oblige à rendre le source disponible sous EPL et à le dire (§3.1 a). Une autre licence n'est permise que si elle ne restreint pas les droits sur le source (§3.1 b). Le source distribué reste sous EPL (§3.2). — [LICENSE.md, §3](https://github.com/eclipse-che4z/che-che4z-lsp-for-cobol/blob/development/LICENSE.md)
  - [primaire] Un « Modified Work » est tout fichier qui contient du contenu du Program. Ne sont pas concernés les fichiers qui se contentent de s'y lier par nom ou par sous-classe. — même fichier, définitions
  - [déduction, pas un avis juridique] L'EPL-2.0 est un copyleft faible, au niveau du fichier. On peut en combiner du code avec du code MIT, mais les parties EPL restent EPL. Le fichier HTML unique deviendrait un artefact à licences mêlées, avec l'obligation de publier le source EPL embarqué. La question est de toute façon théorique, puisqu'il n'y a pas d'analyseur COBOL Che4z en JavaScript à embarquer.
  - [secondaire] La FAQ EPL-2.0 d'Eclipse n'a pas pu être lue : la page est rendue en JavaScript. — [FAQ](https://www.eclipse.org/legal/epl-2.0/faq/)

**tree-sitter-cobol (plusieurs variantes)**
- [primaire] `web-tree-sitter` 0.27.2 du 2026-11-07, MIT. Ce sont des liaisons WebAssembly, qui chargent `web-tree-sitter.wasm` ou `tree-sitter.wasm`. — [npm web-tree-sitter](https://www.npmjs.com/package/web-tree-sitter)
- [déduction] Exclu par la CSP de l'ADR-0002, comme déjà noté dans [stack-technique.md §5.2](../../../docs/research/stack-technique.md).
- [primaire] Variante yutaro-sakamoto/tree-sitter-cobol (MIT, dernier commit le 2026-09-09) :
  - grammaire COBOL85 dérivée d'opensource-cobol, testée avec la suite NIST ([README](https://github.com/yutaro-sakamoto/tree-sitter-cobol)) ;
  - le scanner externe en C gère les colonnes 1-6, la colonne 7 (`*` et `/` pour les commentaires) et les colonnes 73 et plus ;
  - un autre caractère en colonne 7, `D` compris, est simplement sauté, donc la ligne est analysée comme du code ([scanner.c](https://github.com/yutaro-sakamoto/tree-sitter-cobol/blob/main/src/scanner.c)) ;
  - `copy_statement` et `replacing_clause` sont des règles de grammaire ; aucune règle `EXEC` ([grammar.js](https://github.com/yutaro-sakamoto/tree-sitter-cobol/blob/main/grammar.js)).
- [primaire] Variante Spantree/tree-sitter-cobol-enterprise (MIT, créée le 2026-03-01, dernier push le 2026-04-24, 8 étoiles) :
  - IBM Enterprise COBOL en format fixe, `EXEC CICS` et `EXEC SQL` en nœuds typés, `COPY`/`REPLACE` analysés ;
  - 65 fichiers sur 66 de AWS CardDemo passent sans erreur, mais seulement 6,3 % de la suite NIST ;
  - pas de format libre.

  — [README](https://github.com/Spantree/tree-sitter-cobol-enterprise), [LICENSE](https://github.com/Spantree/tree-sitter-cobol-enterprise/blob/main/LICENSE)
- [primaire] D'autres variantes existent (Neppord 2020, BloopAI 2024, willswire 2025…), toutes peu suivies. — [recherche GitHub](https://github.com/search?q=tree-sitter-cobol&type=repositories)

**Koopa**
- [primaire] Générateur d'analyseurs à **grammaires d'îlots**. L'analyseur COBOL lit les fichiers isolément, sans prétraitement, et tolère les fragments CICS/SQL. Il accepte les formats libre, fixe et variable. Il offre un préprocesseur (copybooks avec `REPLACING`, `REPLACE`). Licence BSD. Java. Dernier commit le 2026-10-31. — [krisds/koopa](https://github.com/krisds/koopa), [site historique](https://koopa.sourceforge.net/)

**GnuCOBOL**
- [primaire] Le compilateur `cobc` est sous GPL-3.0 (en-tête de `pplex.l`). Le miroir GitHub annonce LGPL-3.0, qui est la licence de la bibliothèque d'exécution. La grammaire `cobc/parser.y` (Bison) fait 476 756 octets. — [OCamlPro/gnucobol](https://github.com/OCamlPro/gnucobol), [pplex.l](https://github.com/OCamlPro/gnucobol/blob/gitside-gnucobol-3.x/cobc/pplex.l)
- [primaire] Le préprocesseur supprime les lignes de débogage tant que les lignes de débogage ne sont pas activées (`cb_flag_debugging_line`). `WITH DEBUGGING MODE` les active. Il connaît l'indicateur en colonne 7, `d` et `D` compris, ainsi que les formats fixe et libre. — [pplex.l](https://github.com/OCamlPro/gnucobol/blob/gitside-gnucobol-3.x/cobc/pplex.l)

**Grammaires d'îlots (idée réutilisable)**
- [extrait de recherche] Moonen, *Generating Robust Parsers Using Island Grammars* (WCRE 2001). Des productions détaillées décrivent les constructions d'intérêt (les « îlots »), et des productions libérales absorbent le reste (l'« eau »). Le but est d'avoir la précision syntaxique avec la tolérance d'une analyse lexicale. — [rapport CWI SEN-R0118](https://ir.cwi.nl/pub/4325)
- [primaire] Ducasse, Nierstrasz et Rieger citent Baxter et al. : analyser du code legacy demande souvent une grammaire de dialecte qu'il faut écrire soi-même. — [JSME 2006, PDF](https://scg.unibe.ch/archive/papers/Duca06iDuplocJSMEPaperSCG.pdf)

---

## Q3. Bonnes pratiques documentées pour comparer du COBOL

### Takeaway

La pratique documentée par les éditeurs est simple et constante : **ne comparer que les colonnes 7 à 72**, et en option ignorer la casse, les commentaires et les lignes blanches. On la trouve dans Endevor (`COMPARE FROM 7`, `COMPARE TO 72`), Endevor Bridge for Git (`trimmed-types`), SuperC (`COBOL`, `SEQ`) et IDz. Une demande client sur IBM Ideas décrit le cas contraire : renuméroter les colonnes de séquence fait apparaître toutes les lignes comme modifiées. Je n'ai trouvé **aucun guide d'éditeur ni de forge** qui décrive une comparaison au niveau instruction, phrase ou paragraphe. Ni Git, ni le guide DevOps Z d'IBM ne proposent quoi que ce soit pour COBOL : Git n'a pas de pilote `userdiff` COBOL. La meilleure base normative pour une normalisation plus fine est le **COPY REPLACING d'IBM** lui-même :
- un séparateur virgule, un séparateur point-virgule ou une suite d'espaces valent un seul espace ;
- les commentaires et les lignes blanches sont ignorés ;
- les mots d'une ligne `D` participent à la comparaison comme si le `D` n'était pas là.

Côté recherche, les détecteurs de clones appliqués au COBOL normalisent au niveau de l'**instruction**, pas de la ligne. Ils montrent aussi qu'une normalisation trop forte produit des faux positifs.

### Cited Findings

**Colonnes 1-6 et 73-80**
- [primaire] Endevor : le type COBOL n'est vérifié que sur les colonnes 7 à 72 (`COMPARE FROM ===> 7`, `COMPARE TO ===> 72`), et ce qui est hors de ces colonnes ne compte pas comme un changement. Quand une vraie modification est détectée, la ligne entière est réécrite, colonnes exclues comprises. — [Broadcom KB 203478](https://knowledge.broadcom.com/external/article/203478/discrepancy-reported-in-endevor-source-c.html)
- [primaire] Endevor Bridge for Git 2.12.5 : contre un conflit de fusion COBOL causé par la comparaison au-delà de la colonne 72, Broadcom recommande le paramètre `trimmed-types` dans `application.yml`. Ce paramètre remplace par des blancs les zones non comparées, selon les bornes déclarées dans Endevor. — [Broadcom KB 262251](https://knowledge.broadcom.com/external/article/262251/endevor-b4g-trimmedtypes-parameter-in-ym.html)
- [primaire, via les notes existantes] SuperC : `COBOL` ignore les colonnes 1-6, `SEQ` les colonnes 73-80, `ANYC` met tout en majuscules, `DPCBCMT` retire les commentaires `*` en colonne 7, `DPBLKCL` les lignes blanches. — [IBM z/OS, Process options](https://www.ibm.com/docs/en/SSLTBW_2.2.0/com.ibm.zos.v2r2.f54u200/procopt.htm), détail dans [ibm_rdz_superc.md](../Découpage%20des%20blocs%20de%20diff%20COBOL/ibm_rdz_superc.md)
- [extrait de recherche] Une demande sur le portail IBM Ideas explique que, si les numéros de séquence ont été retirés ou réordonnés entre deux versions, la comparaison montre toutes les lignes comme modifiées. — [ENGEWM-I-533](https://ibm-ai-apps.ideas.ibm.com/ideas/ENGEWM-I-533)
- [primaire] IBM Z Open Editor a des commandes *Renumber* et *Unnumber*. *Unnumber* retire la numérotation des colonnes 1-6, 73-80 ou des deux, et le réglage « COBOL: Sequence Numbers » vaut `column-1`, `column-73` ou `column-1-and-73`. — [Making COBOL and PL/I code changes](https://www.ibm.com/docs/en/SSQ2R2_16.0.0/com.ibm.wazi.developer.vscode.doc/editor_codechanges.html)
- [primaire, secondaire quant à la représentativité] Des standards de site mettent des **marques de modification** en colonnes 73-80. Exemple : initiales et date en 73-78 sur chaque instruction modifiée (Auburn University, OIT, © 1999). — [Cobol Standards](https://webhome.auburn.edu/~isysadm/stds/language/cobol.html)
- [déduction] Ignorer les colonnes 73-80 pour la comparaison ne veut donc pas dire les cacher. Elles peuvent porter une information utile à la revue.

**Normalisation : séparateurs, commentaires, lignes D, casse**
- [primaire] Règles de comparaison du COPY REPLACING (Enterprise COBOL 6.4) :
  - les commentaires, commentaires en ligne et lignes blanches du texte de bibliothèque, du pseudo-texte-1 ou du mot partiel 1 sont ignorés ;
  - les lignes de débogage sont permises, et leurs mots participent à la comparaison comme si le `D` n'était pas là ;
  - chaque séparateur virgule, séparateur point-virgule ou suite d'espaces vaut un seul espace ;
  - la comparaison porte sur la suite ordonnée des mots de texte.

  — [Comparison and replacement rules](https://www.ibm.com/docs/en/SS6SG3_6.4.0/lr/ref/rlcdscopa.html)
- [primaire] Les exemples officiels utilisent la forme `:TAG:`, comme `02 :TAG:-WEEK PIC S99.` avec `COPY PAYLIB REPLACING ==:TAG:== BY ==Payroll==`. La page précise que les deux-points et les parenthèses sont les seuls délimiteurs valides, et recommande les deux-points. — [Comparison and replacement examples](https://www.ibm.com/docs/en/SS6SG3_6.4.0/lr/ref/rlcdscopb.html)
- [déduction] Les marqueurs `:XXXXXX:` de l'atelier suivent donc l'usage documenté par IBM pour le remplacement de mots partiels. C'est une nuance à ajouter à [stack-technique.md §5.1](../../../docs/research/stack-technique.md), qui les présente comme une simple convention maison.
- [primaire] Le texte copié remplace logiquement toute l'instruction COPY, du mot COPY au point inclus. Les COPY peuvent s'imbriquer sans récursion, et un seul COPY d'une chaîne imbriquée peut porter REPLACING. — [COPY statement](https://www.ibm.com/docs/en/SS6SG3_6.4.0/lr/ref/rlcdscop.html)
- [primaire, via les notes existantes] Majuscules et minuscules sont équivalentes dans les mots COBOL (LR p. 11). — [stack-technique.md §5.1](../../../docs/research/stack-technique.md)

**Expansion des copybooks**
- [primaire] L'option de compilation `MDECK` écrit une copie du source mis à jour après traitement de bibliothèque : COPY, BASIS, REPLACE, `EXEC SQL INCLUDE`. `MDECK(NOCOMPILE)` arrête la compilation après cette étape. Valeur par défaut : `NOMDECK`. — [IBM, MDECK](https://www.ibm.com/docs/en/cobol-zos/6.4.0?topic=options-mdeck)
- [déduction] C'est le moyen officiel d'obtenir le source « tel que vu par le compilateur ». Je n'ai trouvé aucune documentation qui recommande de comparer les sources expansés pour la revue. NetDiff ne reçoit de toute façon pas les copybooks (ADR-0001, copier-coller).

**Git et les guides DevOps mainframe**
- [primaire] Les pilotes `userdiff` intégrés à Git sont ada, bash, bibtex, cpp, csharp, css, dts, elixir, fortran, fountain, golang, html, ini, java, kotlin, markdown, matlab, objc, pascal, perl, php, python, r, ruby, rust, scheme, swift et tex. Pas de COBOL. — [userdiff.c](https://github.com/git/git/blob/master/userdiff.c)
- [primaire] Pour les déplacements, Git offre `--color-moved`. Le mode `blocks` détecte de façon gloutonne les blocs déplacés d'au moins 20 caractères alphanumériques, `zebra` alterne deux couleurs et `--color-moved-ws` règle la prise en compte des blancs. — [diff-options.adoc](https://github.com/git/git/blob/master/Documentation/diff-options.adoc)
- [primaire] Le guide DevOps Z d'IBM présente la revue par pull request et les diffs ligne à ligne des IDE. Il ne dit rien des colonnes de séquence ni de la comparaison de COBOL, ni dans la page SCM, ni dans la page de migration. — [Source code management](https://ibm.github.io/z-devops-acceleration-program/docs/scm), [Migrating data from z/OS to Git](https://ibm.github.io/z-devops-acceleration-program/docs/intro-migrating-data)
- [primaire, via les notes existantes] BMC, Endevor, Zowe et Code4z délèguent tous l'affichage à Eclipse Compare ou au diff de VS Code. — [autres_outils_mainframe.md](../Découpage%20des%20blocs%20de%20diff%20COBOL/autres_outils_mainframe.md)
- [extrait de recherche] Aucun guide GitHub ou GitLab sur la revue de COBOL n'a été trouvé.

**Paragraphes : prudence**
- [secondaire] Field et Ramalingam (PASTE 1999) : avec PERFORM, des procédures distinctes peuvent partager du code de façon arbitraire et produire des transferts de contrôle qui ne suivent pas le modèle appel/retour. Les auteurs transforment le programme en procédures classiques. — [résumé, Microsoft Research](https://www.microsoft.com/en-us/research/?p=324443), DOI 10.1145/316158.316163
- [déduction] Un paragraphe est une bonne unité **textuelle** de comparaison (nom en zone A, terminé par le paragraphe suivant). Ce n'est pas une unité **sémantique** : `PERFORM … THRU`, l'enchaînement d'un paragraphe au suivant et `GO TO` le traversent.

**Recherche : clones COBOL et niveau d'unité**
- [primaire] Juergens et al., *Do Code Clones Matter?* (ICSE 2009) :
  - le scanner découpe en jetons, les commentaires sont filtrés et le normaliseur **reconstitue des instructions** ;
  - les noms d'identifiants et les valeurs de constantes sont neutralisés, l'ordre des opérations est gardé ;
  - le travail en instructions évite les clones qui commencent ou finissent au milieu d'une instruction.

  — [arXiv 1701.05472](https://arxiv.org/abs/1701.05472), §4.1
- [primaire] Même article, pour COBOL :
  - la détection est limitée aux sections de la PROCEDURE DIVISION, équivalent des méthodes ;
  - à cause de la verbosité de COBOL, longueur minimale et distance d'édition maximale passent à 20 et 10 instructions (10 et 5 pour C# et Java) ;
  - la normalisation des identifiants est adaptée au langage.

  — même article, §5
- [primaire] Même article : les grammaires manquent pour les langages legacy comme COBOL ou PL/I. Leur approche par jetons et instructions s'en passe. — même article, §2
- [primaire] Ducasse, Nierstrasz, Rieger (JSME 2006) :
  - comparaison de lignes normalisées par simple correspondance de chaînes, appliquée entre autres à COBOL ;
  - adapter le lexer à un nouveau langage a toujours pris moins de 45 minutes ;
  - rappel élevé, précision acceptable, mais une normalisation trop zélée donne trop de faux positifs.

  — [PDF](https://scg.unibe.ch/archive/papers/Duca06iDuplocJSMEPaperSCG.pdf), DOI 10.1002/smr.317

---

## Q4. « Structurel allégé » : découper en instructions ou en phrases, puis comparer ces unités

### Takeaway

Je n'ai trouvé **aucun outil libre** qui compare du COBOL au niveau de l'instruction ou de la phrase. L'idée a pourtant des antécédents solides :
- les détecteurs de clones COBOL comparent des suites d'**instructions** reconstituées par un lexer (Juergens et al.) ;
- SDiff suit des instructions d'une version à l'autre avec un découpage en jetons, `diff` et l'algorithme hongrois ;
- LHDiff apparie, dans les blocs modifiés, les lignes restantes par contenu et contexte, puis essaie de recoller les lignes coupées, faute de connaître les limites d'instruction ;
- ChangeDistiller et srcDiff donnent des règles éprouvées pour apparier des instructions (bigrammes et meilleure correspondance ; même nom, même condition, enveloppement).

COBOL s'y prête bien, parce que sa grammaire définit des unités nettes : la phrase se termine par un point séparateur, l'instruction commence par un verbe, et un `END-xxx` ferme une instruction sans fermer la phrase. Un lexer, sans analyse complète, suffit à les repérer.

### Cited Findings

**Unités définies par IBM**
- [primaire] Section : subdivision logique du traitement. Paragraphe : subdivision d'une section, d'une procédure ou d'un programme. Phrase : suite d'une ou plusieurs instructions terminée par un point. Instruction : impérative (`ADD`, `MOVE`…), conditionnelle (`IF`, `EVALUATE`, `SEARCH`, ou impérative avec phrase conditionnelle) ou directive de compilation. IBM recommande les terminateurs explicites plutôt que les points. — [How logic is divided in the PROCEDURE DIVISION](https://www.ibm.com/docs/en/SS6SG3_6.3.0/pg/concepts/cppgm37.html)
- [primaire] Un terminateur explicite (`END-IF`, `END-READ`…) termine une instruction sans terminer la phrase. Le point est un terminateur implicite qui clôt toutes les instructions encore ouvertes, imbriquées comprises. Déplacer un point peut donc changer ce qui s'exécute sous condition. — [Scope terminators](https://www.ibm.com/docs/en/SS6SG3_6.3.0/pg/concepts/cppgm42.html)
- [déduction] Pour la revue, un point ajouté, retiré ou déplacé est une modification **sémantique** à mettre en évidence. Une unité « phrase » doit donc garder son point comme jeton significatif.

**Antécédents de diff par unités plus grosses que la ligne**
- [primaire] LHDiff (Asaduzzaman, Roy, Schneider, Di Penta, ICSM 2013), en quatre étapes :
  1. Normaliser les blancs et retirer la ponctuation sauf les accolades.
  2. Lancer `diff` pour trouver les lignes inchangées.
  3. Pour chaque paire (ligne retirée, ligne ajoutée), calculer un score qui combine le **contenu** (la ligne) et le **contexte** (les 4 lignes non blanches avant et après) : 0,6 × contenu + 0,4 × contexte, seuil 0,45. Un simhash de 64 bits sert à présélectionner les candidats.
  4. Détecter les lignes coupées en concaténant les lignes non appariées tant que la similarité monte.

  Les auteurs notent qu'ils parlent de lignes coupées plutôt que d'instructions coupées, parce que LHDiff ignore où finit une instruction. — [preprint PDF](https://www.cs.usask.ca/~croy/papers/2013/LHDiffFullPaper-preprint.pdf), §III ; DOI 10.1109/ICSM.2013.34
- [secondaire, via LHDiff] SDiff (Spacco et Williams, SCAM 2009) suit des **instructions** Java d'une version à l'autre avec un découpage en jetons, `diff` et l'algorithme de Kuhn-Munkres. Ses limites : le code doit s'analyser sans erreur, et les commentaires ne sont pas suivis. — même preprint, §II
- [secondaire, via LHDiff] ldiff (Canfora, Cerulo, Di Penta, 2007-2009) : `diff`, puis des mesures d'ensembles et de séquences pour apparier les lignes restantes, avec un appariement préalable de blocs à blocs au-delà d'un seuil. — même preprint, §II et §V
- [primaire] ChangeDistiller : feuilles = instructions, bigrammes avec f = 0,6, meilleure correspondance d'abord, seuil abaissé pour les petits sous-arbres (détail en Q1). — [DOI 10.1109/TSE.2007.70731](https://doi.org/10.1109/TSE.2007.70731)
- [primaire] srcDiff : règles *Name Match*, *Condition Match*, *Nesting* et *Convertibility*, puis repli sur une similarité syntaxique et textuelle (détail en Q1). — [PDF](https://www.cs.kent.edu/~jmaletic/papers/ICSME26-srcDiff.pdf)
- [primaire] BDiff : déplacements et copies de **blocs** dans un diff textuel, avec choix optimal par Kuhn-Munkres. — [arXiv 2510.21094](https://arxiv.org/abs/2510.21094)
- [primaire] Juergens et al. : un normaliseur reconstruit des **instructions COBOL** à partir des jetons, puis la comparaison se fait par distance d'édition sur la suite d'instructions. — [arXiv 1701.05472](https://arxiv.org/abs/1701.05472)
- [primaire] Repli sur le diff ligne : Difftastic, Mergiraf et SemanticDiff y reviennent quand l'analyse échoue. — [tricky_cases.md](https://github.com/Wilfred/difftastic/blob/master/manual/src/tricky_cases.md), [architecture.md](https://codeberg.org/mergiraf/mergiraf/src/branch/main/doc/src/architecture.md), [Limitations](https://semanticdiff.com/docs/limitations/)

### Ce que cela donnerait dans NetDiff [déduction]

Cette section est entièrement de la déduction.

- **Découpage.** Le lexer COBOL prévu pour la coloration produit déjà les jetons utiles : point séparateur, verbes, `END-xxx`, mots en zone A, `EXEC … END-EXEC`, `COPY … .`, pseudo-texte `==…==`, lignes `*` et `D`. Une passe linéaire en tire des unités :
  - en-tête de paragraphe ou de section ;
  - phrase ;
  - instruction : un verbe ouvre une nouvelle instruction, sauf à l'intérieur d'un `EXEC` ou d'un pseudo-texte ;
  - bloc `EXEC` ;
  - `COPY` ;
  - ligne de commentaire ;
  - ligne `D`.

  Chaque unité garde ses lignes d'origine. Une instruction qui s'étale sur plusieurs lignes devient une seule unité.
- **Normalisation de comparaison**, calquée sur les règles du COPY d'IBM :
  - colonnes 8-72 ;
  - majuscules hors littéraux ;
  - séparateurs ramenés à un espace ;
  - commentaires exclus de la clé de comparaison mais gardés pour l'affichage ;
  - lignes `D` comparées sans leur `D`, mais signalées comme telles.
- **Deux usages possibles, du moins risqué au plus ambitieux :**
  1. **Dans un bloc modifié**, apparier des instructions plutôt que des lignes. Un `MOVE` coupé sur deux lignes face à un `MOVE` sur une ligne s'apparie alors naturellement. C'est le point faible de LHDiff, et sans doute des heuristiques actuelles. Le score peut reprendre ChangeDistiller (bigrammes, Dice, meilleure correspondance), contraint par srcDiff (même verbe ; `IF` de même condition), avec repli sur l'appariement de lignes existant.
  2. **Sur tout le fichier**, lancer le diff histogram existant sur la suite des clés d'unités, puis redescendre aux lignes pour l'affichage. Les déplacements de paragraphes se repèrent par le nom, à la manière du *Name Match* de srcDiff.
- **Repli.** Si le découpage échoue ou ne s'applique pas (fragment collé, DATA DIVISION, texte non COBOL), on garde l'appariement de lignes actuel, comme Difftastic et Mergiraf reviennent au diff ligne.

---

## Ce qu'on pourrait réutiliser pour NetDiff

Contraintes, d'après l'ADR-0004 et la demande :
- (1) tout dans le fichier HTML unique ;
- (2) aucun accès réseau ;
- (3) CSP sans `eval` ni WebAssembly ;
- (4) licence compatible avec MIT ;
- (5) version exacte figée ;
- (6) faire mieux que du code maison testé. — [ADR-0004](../../../docs/adr/0004-dependances-d-execution-admises-sur-criteres.md)

### Classement

| Rang | Option | (1) à (5) | (6) mieux que le maison ? | Verdict |
|---|---|---|---|---|
| 1 | **Idées publiées, réimplémentées** dans le lexer et le diff maison : bigrammes et meilleure correspondance (ChangeDistiller), contenu + contexte (LHDiff), règles *match* et *nesting* (srcDiff), ancres par hachage de sous-arbres identiques (GumTree haut-bas, truediff), Kuhn-Munkres (SDiff, BDiff) | Pas de code tiers, donc rien à vérifier | Sans objet : c'est du code maison | **Recommandé** |
| 2 | **Règles normatives IBM** comme spécification : comparaison du COPY, phrase, instruction, terminateurs, colonnes 7-72 | Sans objet | Sans objet | **Recommandé** comme base de tests |
| 3 | **Grammaire `cobol85` (MIT)** lue comme **référence** : liste des verbes, hiérarchie paragraphe / phrase / instruction. Pas exécutée. | Sans objet si on ne l'embarque pas ; attribution MIT si on copie des listes | Sans objet | Utile pour le lexer |
| 4 | **ANTLR `cobol85` + `antlr4` 4.13.2** (ou `antlr4ng` 3.0.16) embarqués | (1) oui ; (2) oui ; (3) oui, pas d'`eval` (vérifié) ; (4) BSD-3 et MIT ; (5) oui | Inconnu, probablement non | **En réserve**, seulement si un vrai AST devient nécessaire |
| 5 | **`edit-distance` 1.0.5** (Apache-2.0) : distance d'arbres Zhang-Shasha | Oui (petit, sans dépendance) | Peu probable : les unités COBOL sont surtout des suites, rarement des arbres profonds | Pas utile maintenant |

Pourquoi ANTLR n'est qu'en réserve :
- le préprocesseur est en Java et serait à porter ;
- la taille de l'analyseur généré n'est pas mesurée ;
- la CI ne teste en JavaScript qu'un « Hello World » ;
- il faut des programmes complets et syntaxiquement corrects, ce qui est fragile sur du collé.

Écartés, avec la raison principale :
- **tree-sitter-cobol**, toutes variantes : WebAssembly.
- **GumTree**, **ChangeDistiller** (code) : Java, et LGPL-3.0 pour GumTree.
- **Difftastic**, **diffsitter**, **Mergiraf** : Rust natif, aucun ne gère COBOL. Mergiraf est en plus sous GPL-3.0.
- **Che4z** : serveur Java, et EPL-2.0. Sa version web n'a pas d'analyseur.
- **ProLeap**, **Koopa** : Java.
- **GnuCOBOL** : C et GPL-3.0.
- **SemanticDiff**, **COBOL Smart Differencer** : propriétaires, sans COBOL pour SemanticDiff.
- **srcDiff** : C++, GPL-3.0, pas de COBOL.
- **zhang-shasha.js** : License Zero Reciprocal.
- **@se2p/pq-distance** : LGPL-3.0.
- **@dovyih/x-tree-diff** : MPL-2.0, alpha de 2020.
- **differens**, **diffsense** : paquets de 2026, quasi inutilisés ; l'un passe à Rust, l'autre dépend de tree-sitter natif.

### Ce qui est sourcé

- Aucun outil libre de diff structurel ne gère COBOL : GumTree, Difftastic, diffsitter, Mergiraf, SemanticDiff, srcDiff (Q1).
- Le runtime `antlr4` 4.13.2 et le code ANTLR généré n'utilisent pas `eval`. Le runtime `antlr4` pèse 115,7 Ko (30,1 Ko en gzip), et `antlr4ng` 480,9 Ko non minifié (107,3 Ko en gzip). Mesures sur les paquets npm (Q2).
- La grammaire `cobol85` est sous MIT, insensible à la casse, et a besoin d'un préprocesseur qui n'existe qu'en Java. Ses tests JavaScript se limitent à un exemple trivial (Q2).
- Les analyseurs ProLeap, Che4z et tree-sitter-cobol (yutaro-sakamoto) traitent les lignes `D` comme du code. GnuCOBOL les supprime hors mode débogage (Q2).
- Les éditeurs comparent les colonnes 7-72 : Endevor, Bridge for Git, SuperC. Les règles du COPY d'IBM donnent la normalisation des séparateurs, des commentaires et des lignes `D`. La forme `:TAG:` est l'exemple officiel d'IBM (Q3).
- Les antécédents de comparaison par instructions sont SDiff, ChangeDistiller, Juergens et al. (sur du COBOL), LHDiff (lignes coupées), srcDiff (règles) et BDiff (blocs) (Q4).

### Ce qui est déduit

- L'approche la plus rentable est le « structurel allégé ». Le lexer maison découpe en unités, et ces unités servent d'abord à l'appariement **dans** les blocs modifiés, avec repli sur les heuristiques actuelles. Un diff de suites d'unités sur tout le fichier ne viendrait qu'ensuite.
- Un analyseur complet (ANTLR) n'apporterait guère plus pour la revue de changements, et coûterait cher : préprocesseur à porter, taille, échec sur du code incomplet. À reconsidérer seulement si on veut un arbre imbriqué (`IF` dans `EVALUATE`…) pour des règles de type *nesting*. Dans ce cas, il faudrait d'abord mesurer la taille générée et le temps d'analyse en JavaScript.
- Les lignes `D` méritent leur propre type d'unité. Les analyseurs les mélangent au code. La revue gagne à les comparer entre elles et à les signaler, ce qui rejoint la règle d'IBM : leurs mots comptent, mais le `D` est un attribut.
- Les colonnes 73-80 sont à exclure de la clé de comparaison mais à garder affichables, car elles peuvent porter des marques de modification.
- Réimplémenter un algorithme à partir d'un article ne crée pas de dépendance de licence. Porter le code LGPL de GumTree ou le code EPL de Che4z en créerait une. Ce n'est pas un avis juridique.

### Non vérifié, à confirmer

- Taille et vitesse d'un analyseur `cobol85` généré en JavaScript ou TypeScript, avec un préprocesseur porté.
- Pages de Semantic Designs (certificat expiré) : seuls des extraits de recherche ont été lus.
- FAQ EPL-2.0 (page rendue en JavaScript, non lue).
- Article truediff et rapport de Moonen : non lus en entier (extraits et résumés).
- Articles SDiff et ldiff : connus seulement par LHDiff.

---

## Annexe : versions et commits lus

Tous consultés le 2026-11-29.

| Dépôt | Branche | Commit de tête | Date |
|---|---|---|---|
| GumTreeDiff/gumtree | main | `ab7cb0da2593` | 2026-11-23 |
| Wilfred/difftastic | master | `4b834ef576fa` | 2026-11-15 |
| afnanenayet/diffsitter | main | `a5a6681b0f50` | 2026-08-25 |
| mergiraf/mergiraf (Codeberg) | main | `015107470334` | 2026-11-21 |
| srcDiff/srcDiff | develop | `466d3aa758df` | 2026-11-02 |
| antlr/grammars-v4 | master | `66cf58a009bf` | 2026-11-29 |
| antlr/antlr4 | dev | `45be27daf036` | 2026-10-30 |
| uwol/proleap-cobol-parser | main | `d1bfe75bdd6d` | 2026-03-01 |
| eclipse-che4z/che-che4z-lsp-for-cobol | development | `e51698ae6dc4` | 2026-11-19 |
| yutaro-sakamoto/tree-sitter-cobol | main | `550020ddf42e` | 2026-09-09 |
| Spantree/tree-sitter-cobol-enterprise | main | `86a2c479cb7e` | 2026-04-24 |
| krisds/koopa | master | `4fa7939a3a61` | 2026-10-31 |
| OCamlPro/gnucobol | gitside-gnucobol-3.x | `0e597f1834cd` | 2026-11-28 |
| git/git | master | `acba8bf97531` | 2026-11-25 |

Paquets npm mesurés : `antlr4@4.13.2`, `antlr4ng@3.0.16`. Métadonnées seulement : `antlr-ng@1.0.10`, `web-tree-sitter@0.27.2`, `edit-distance@1.0.5`, `zhang-shasha@1.0.0`, `jqgram@0.2.5`, `@se2p/pq-distance@1.1.0`, `@dovyih/x-tree-diff@0.0.2-alpha.21`, `@ossl-dev/differens-core@0.2.0`, `@phoenixaihub/diffsense@1.0.0`.
