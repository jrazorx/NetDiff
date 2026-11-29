# Décision : affichage du diff net de NetDiff

> La variante **A** est retenue, avec la présentation « Bloc + paires » des blocs du diff. Une piste reste ouverte pour l'orchestrateur : le diff structurel.

## La question

Comment lire les différences du diff net, les relier entre la gauche (base reconstituée) et la droite (Après du dernier change set), et sauter de l'une à l'autre ? Le relecteur veut retrouver cinq choses du COBOL Source Compare de RDz :

1. un toggle « Ignorer les espaces » ;
2. un toggle « Ignorer la casse » ;
3. des repères à côté de l'ascenseur, cliquables, avec une couleur par type de différence : ajout, suppression, modification, chevauchement ;
4. un lien visuel entre l'avant et l'après de chaque différence ;
5. la mise en évidence de toute la différence sélectionnée, des deux côtés et sur toutes ses lignes.

Les décisions déjà prises sur l'affichage (vue côte à côte par défaut, zones repliées avec 5 lignes de contexte, `hidden="until-found"`, thème sombre par défaut, etc.) n'ont pas été rouvertes.

## Le prototype

`prototype/affichage.html` : un seul fichier, à ouvrir par double-clic (`file://`). Une CSP interdit tout accès réseau (ADR-0002) ; les données sont du COBOL synthétique, et le diff net est une maquette précalculée.

- `?variant=A|B|C`, ou la barre flottante en bas de la page (flèches ← → du clavier aussi). Le bouton « À observer » résume ce qu'il faut regarder dans chaque variante.
- `?data=exemple|charge`. **Exemple** : trois sources. PGMFACT1 a sa clause `WITH DEBUGGING MODE` commentée. PGMCALC2 l'a active et contient un bloc `EXEC CICS`. CCLIENT est une copy, sans clause, avec des marqueurs `:client:`. **Charge** : PGMBATCH, 40 289 lignes, 125 différences et 41 chevauchements.
- PGMFACT1 contient tous les cas demandés : une modification de 1 → 3 lignes, une autre de 2 → 3 lignes dans un `EXEC SQL`, un ajout seul, une suppression seule, les trois natures de chevauchement plus un chevauchement simple, le bandeau des lignes du WI supprimées par un tiers, l'alerte de code déplacé, une différence d'espaces seulement, une de casse seulement, et une casse changée dans un littéral.

| | Variante | Lien entre l'avant et l'après | Repères | Sélection |
|---|---|---|---|---|
| A | **Panneaux alignés** | Lignes de remplissage hachurées. Un cadre par côté, en pointillé s'il n'y a que du remplissage. Une liaison droite et courte dans une gouttière étroite. | Un ruban à droite de l'ascenseur, à l'échelle de ce qui est affiché. | Les deux cadres et la liaison passent en blanc (sombre) ou en noir (clair), épaisseur 2 px, avec un léger voile. |
| B | **Comparateur façon Eclipse / RDz** | Deux panneaux sans remplissage, au défilement synchronisé et alignés au milieu de l'écran. Une bande en biais par différence dans la gouttière (canvas). Une suppression donne un cadre à gauche relié à un simple trait à droite. | Un ruban à droite d'un ascenseur commun, à l'échelle « virtuelle » : chaque différence y compte pour son côté le plus haut. | Les deux cadres passent en blanc et la bande se fonce. |
| C | **Bloc unique et plan du fichier** | Un seul cadre englobe les deux côtés : la liaison, c'est le cadre. Les numéros de ligne sont au centre, de part et d'autre d'une épine. Une étiquette « ~ 3 » donne le type et le rang. | Un plan du fichier à droite de l'ascenseur, à l'échelle des vraies sources : deux barres (base, Après), un trait par différence, et un cadre gris pour la portion visible. | Le cadre et l'étiquette passent en blanc. |

La vue unifiée est commune aux trois variantes : un cadre par différence, avec les lignes − puis les lignes +. A et B y gardent leur ruban, et C son plan du fichier, qui ne dépend pas de l'affichage.

## Ce que le prototype a déjà montré

- **Mettre en évidence toute la différence** est simple quand chaque différence est un seul élément du DOM, qui regroupe ses lignes : la sélection ne pose qu'une classe. Attention, une `outline` est masquée par les cellules de code positionnées : il faut dessiner les cadres avec un pseudo-élément placé au-dessus.
- **Une liaison ne traverse jamais une zone repliée.** Une zone repliée ne contient que des lignes inchangées, et une différence n'est jamais coupée par un repli. Le cas « zone repliée » se réduit donc à : que montrent les repères ?
  - A et B : les repères sont à l'échelle de ce qui est affiché, donc alignés sur le curseur de l'ascenseur. Une zone repliée n'y compte que pour une ligne, ce qui resserre les repères quand on déplie tout.
  - C : le plan est à l'échelle des vraies sources. Il ne bouge pas quand on déplie ou replie, seul le cadre gris change, mais il n'est plus aligné sur le curseur de l'ascenseur.
- **Ctrl+F et `hidden="until-found"`.** L'événement `beforematch` déplie la zone, des deux côtés dans B, et les repères et les liaisons se recalent. Vérifié par un événement simulé : le vrai Ctrl+F reste à essayer à la main.
- **Conséquence pour la charge.** Le texte replié est déjà dans le DOM, pour que Ctrl+F le trouve. Le rendu coûte donc autant replié que déplié : environ 0,7 à 0,9 s pour 40 289 lignes côte à côte, et 0,45 à 0,5 s en vue unifiée. Le prototype construit le HTML naïvement, par `innerHTML`, avec `content-visibility: auto`. Ensuite, le défilement, la synchronisation de B, le dessin des bandes et les repères coûtent moins de 1 ms par frame, peinture non comprise. Passer à la différence suivante prend de 10 à 18 ms.
- **Le défilement ralentit au premier passage sur la grosse source**, comme l'a constaté l'utilisateur. Chaque bloc `content-visibility` qui apparaît pour la première fois doit être stylé, mis en page et peint en entier ; les passages suivants sont fluides. Avec des blocs de 200 lignes, un défilement rapide perdait une frame sur cinq (21 à 23 frames de plus de 17 ms sur 119, mesuré dans Chromium sans écran). Avec des blocs de 50 lignes, il n'en perd plus que 0 ou 1. Le prototype passe donc à 50 lignes par bloc.
- **La barre de défilement « téléportée » au bord droit de l'écran.** `contain-intrinsic-size: auto 4000px` fixe aussi la largeur des blocs pas encore rendus. Le document mesurait alors 4 000 px de large, et le ruban suivait l'ascenseur jusqu'au bord de la fenêtre. Correctif : ne donner que la hauteur (`contain-intrinsic-height`) et fixer la largeur du document, qui est connue (colonnes 7 à 72, numéros, marges).
- **Les repères de colonnes** (8, 12, 72) étaient trois dégradés peints sur chaque ligne. Ce sont maintenant six traits sur toute la hauteur du document. Les mesures n'ont pas montré de différence nette, mais c'est plus simple.
- **Toutes les lignes font 20 px**, zones repliées et bandeaux compris. Les positions des repères, des bandes et de la synchronisation se calculent donc sans lire le DOM.
- **Les toggles.** Avec « Ignorer les espaces », la différence `ws-mt-tva / ws-mt-ttc` disparaît. Avec « Ignorer la casse », `MOVE ZERO TO WS-NB-…` disparaît, mais `display 'Fin normale…'` reste, parce que la casse change dans un littéral. Le prototype suit ici l'ADR-0003, dans la version que la session de grilling vient de committer sur `main`, sans rien trancher de plus.
- **Le surlignage intra-ligne** compare les lignes par jetons (mots et suites d'espaces). Un simple préfixe et suffixe communs surlignait `pic s9(9)v99` pour une différence d'espaces seulement.

## Variante retenue

**A, panneaux alignés** : lignes de remplissage, un cadre par côté, une liaison droite et courte dans une gouttière étroite, un ruban de repères à droite de l'ascenseur, à l'échelle de ce qui est affiché.

## Raison du choix

L'utilisateur a essayé les trois variantes et trouve A **plus facile à lire**.

## Éléments empruntés aux autres variantes

Aucun. L'utilisateur n'a rien demandé à B ni à C.

## Retouches demandées après le choix

Elles sont faites dans le prototype, et valent pour les trois variantes sauf mention contraire :

1. **Pas de soulignement** sous le surlignage intra-ligne : il gênait la lecture.
2. **Un surlignage intra-ligne plus voyant en thème sombre.** Le fond est franc (vert `#2a7a47`, rouge `#a23542`) et le texte y est blanc, ce qui garde le contraste AA. En thème clair, les couleurs du code restent sur un fond pâle.
3. **Plus de choses réagissent au survol** :
   - toute ligne, avec ou sans différence, s'éclaircit légèrement ;
   - dans A, la ligne correspondante de l'autre côté s'éclaircit aussi ;
   - la différence survolée reçoit un léger voile sur ses deux cadres, et son repère s'encadre finement ;
   - un fragment intra-ligne survolé s'encadre, ainsi que son vis-à-vis de l'autre côté (`30` ↔ `45`) ;
   - les bandeaux et les marqueurs de chevauchement réagissent aussi.
4. **Les repères prennent au survol l'aspect de la sélection** (cadre de 2 px), pour savoir sur lequel on va cliquer. Leur zone cliquable déborde de 3 px.
5. **Des repères de même largeur.** La forme codait le type (moitié gauche pour une suppression, moitié droite pour un ajout), ce qui n'était pas compréhensible. Seules la couleur et la hauteur varient. La hauteur est proportionnelle au nombre de lignes de la différence, avec un minimum de 4 px.
6. **Des infobulles en clair** sur les repères. Par exemple : « Différence 5 / 10 — modification · ligne 177 de la base → lignes 181 à 183 de l'Après · Cliquer pour la sélectionner ». Ou, pour un ajout : « lignes 386 à 394 de l'Après, insérées après la ligne 383 de la base ». La même formulation sert dans la barre d'outils.
7. **Le survol ne change pas la couleur du texte.** Seul un voile léger couvre le bloc et la ligne survolés. Un bug faisait passer en rose tout le texte du bloc survolé : la classe CSS du survol portait le même nom que celle des variables hôtes SQL.
8. **La ligne d'état de la sélection** (« Différence 3 / 8 — modification : … ») a sa propre rangée, de hauteur fixe, avec des points de suspension si elle déborde (texte complet en infobulle). Elle ne fait plus bouger l'écran.
9. **Seul ce qui change vraiment est marqué.** La présentation retenue est « Bloc + paires » : voir « Découper les blocs du diff » ci-dessous.

## Découper les blocs du diff

**Ce que fait un diff ligne à ligne.** Il ne connaît que deux cas : une ligne identique des deux côtés, ou une ligne différente. Toutes les lignes différentes qui se suivent forment un seul bloc : des lignes retirées suivies de lignes ajoutées. Le diff ne sait pas qu'une ligne retirée « correspond » à une ligne ajoutée.

Exemple, `p0300-lecture-client` de PGMFACT1 : `select …` et `into …` sont prolongées, puis `:ws-t0007-taux` est ajoutée. Pour le diff, c'est un seul bloc, « 2 lignes remplacées par 3 ». L'ADR-0003 dit que le diff affiché est un diff ligne à ligne ordinaire : c'est cette logique qui donne un bloc unique.

À notre connaissance, le comparateur d'Eclipse, donc probablement celui de RDz, montre lui aussi un seul bloc dans ce cas, avec un surlignage dans les lignes. C'est à vérifier dans RDz.

**Pour couper ce bloc** en « 2 lignes modifiées + 1 ligne ajoutée », il faut une étape de plus, qui décide quelle ligne retirée correspond à quelle ligne ajoutée. Il n'y a que deux façons de le décider :

- **Par position** : la 1re ligne retirée face à la 1re ajoutée, et ainsi de suite ; les lignes en trop deviennent un ajout ou une suppression. C'est simple et prévisible. Mais cela se trompe dès qu'une ligne est insérée au-dessus d'une ligne modifiée. Dans `p0420-edition`, une ligne `D … display` est insérée au-dessus d'un `move` modifié : la position apparie le `move` retiré avec le `display`.
- **Par ressemblance** : deux lignes se correspondent si elles ont au moins la moitié de leurs mots en commun. Dans `p0420-edition`, la ressemblance donne le bon résultat : ajout du `display`, puis modification du `move`. Cette règle est propre au prototype. WinMerge (« Align similar lines », désactivée par défaut) n'a aucun seuil, et Beyond Compare (« closeness matching ») ne publie pas le sien. Les règles les plus proches sont celles d'Araxis (environ la moitié des caractères) et de delta (similarité d'au moins 0,4, pondérée par la longueur des mots).

Ce que font les autres outils, COBOL compris, est détaillé dans le rapport de recherche `prototype/reports/Découpage des blocs de diff COBOL.md`. En bref, le comparateur d'Eclipse (donc RDz) garde un seul bloc. Les outils qui apparient les lignes le font presque toujours à l'intérieur du bloc, sans le couper. Le découpage en blocs séparés n'existe qu'en option désactivée par défaut (WinMerge, Araxis) ou en mode de surlignage (IntelliJ).

Une fois les lignes appariées, les paires consécutives forment un bloc « modification », et les lignes seules un bloc « ajout » ou « suppression ». Chacun de ces blocs a son cadre, sa liaison, son repère, et compte pour `N` / `P`. Le diff net lui-même ne change pas : seul son découpage à l'écran change.

**Ce que font les autres outils** (rapport de recherche) : presque tous gardent le bloc du diff comme une seule différence, et ceux qui apparient les lignes le font à l'intérieur du bloc. D'où une quatrième présentation, essayée à la demande de l'utilisateur et proposée par défaut.

**« Bloc + paires »** sépare deux décisions :

- **La navigation suit le bloc du diff** : un cadre, une liaison, un repère, un arrêt pour `N` / `P`, comme dans RDz.
- **Les paires sont dessinées dans le cadre** : fond bleu et surlignage intra-ligne pour une paire, vert ou rouge pour une ligne seule. Un trait pointillé sépare les lignes modifiées des lignes ajoutées ou supprimées. La ligne d'état et l'infobulle donnent la composition, par exemple « modification (2 lignes modifiées, 1 ajoutée) ».

Les garde-fous de l'appariement viennent des autres outils :

- **Un bloc 1→1 ou N→N** s'apparie par position, sans seuil : forges, WinMerge, Araxis « Adaptively ».
- **Un bloc déséquilibré** s'apparie par ressemblance. Ne comptent que les noms de données, les littéraux et les nombres, jamais les mots réservés COBOL, SQL ou CICS. Ils sont pondérés par leur longueur, comme dans delta, et un nom prolongé (`WS-CPT` → `WS-CPT-T0007`) compte pour sa partie commune. Seuil : 0,4, celui de delta.
- **Pas d'appariement** si aucune paire n'est trouvée, si les paires s'émiettent (plus de 3 suites de nature différente) ou si le bloc dépasse 400 couples de lignes. Le bloc est alors montré entier, comme le diff le produit, sans surlignage intra-ligne.

Résultat sur les cas du prototype :

- `p0300-lecture-client` : 2 lignes modifiées, puis 1 ajoutée.
- `p0420-edition` : 1 ajoutée, puis 1 modifiée.
- `p0430-categorie` (if → evaluate) et `p0440-cumuls` (des move sans rapport) : blocs entiers.
- `p0445-seuil` (1→1) : une modification.
- Les `move` qui ne partagent que des mots-clés ne s'apparient plus.

La barre noire propose les quatre présentations (« Blocs » : bloc + paires, du diff, par position, par ressemblance ; `?blocs=paires|diff|position|ressemblance`). Le mode « par ressemblance » applique les mêmes garde-fous, mais coupe le bloc.

**Retenu : « Bloc + paires ».** L'utilisateur l'a essayée et l'a validée. Les trois autres présentations restent sur la branche du prototype, comme référence.

## Couleurs du prototype

Contraste vérifié par calcul : tout texte coloré atteint au moins 4,5:1 sur chacun des fonds ci-dessous, y compris éclairci par le survol et par la sélection. Chaque repère atteint au moins 3:1 sur le panneau. Ce qui ne repose pas sur la seule couleur :

- les signes + / − / × dans la marge du code ;
- une lettre dans le marqueur de chevauchement, et un losange pour le chevauchement dans le ruban ;
- un cadre en pointillé pour un côté vide (A) ;
- l'infobulle de chaque repère, qui en donne le type.

Deux exceptions assumées après les retouches : le type d'une différence dans le ruban (couleur seule, la forme n'était pas comprise), et le surlignage intra-ligne (couleur seule, le soulignement gênait la lecture). Dans les deux cas, l'information est aussi dans le diff lui-même.

| Type | Sombre : trait / repère | Sombre : fond des lignes | Clair : trait / repère | Clair : fond des lignes |
|---|---|---|---|---|
| Ajout | `#4cc276` | `#16301f` | `#18793e` | `#e1f5e6` |
| Suppression | `#f2707a` | `#3b1c21` | `#bf2930` | `#fde7e7` |
| Modification | `#6ea8ff` | `#1a2a45` (les deux côtés) | `#2462d8` | `#e4edfc` |
| Chevauchement | `#ff9a3c` | `#3a2614` (bandeau) | `#c25700` | `#fff0e0` |
| Sélection | `#f4f6fa`, cadre de 2 px + voile `rgba(255,255,255,.045)` | — | `#1b2230`, cadre de 2 px + voile `rgba(0,0,0,.035)` | — |
| Intra-ligne retiré / ajouté | `#a23542` / `#2a7a47`, texte blanc | — | `#fbd0d0` / `#b4e8c2`, couleurs du code | — |
| Intra-ligne survolé | `#b33b49` / `#2f8550` + cadre blanc de 1 px | — | `#fde0e0` / `#c6efd1` + cadre noir de 1 px | — |
| Survol | ligne : voile `rgba(255,255,255,.05)` ; différence : `rgba(255,255,255,.03)` | — | ligne : `rgba(0,0,0,.045)` ; différence : `rgba(0,0,0,.035)` | — |

Les commentaires du thème sombre sont passés de `#93a1b5` à `#a9b5c7` pour rester lisibles dans une différence sélectionnée et survolée.

## À reporter dans le glossaire ou les ADR

Points que le prototype a dû trancher pour fonctionner. À confirmer avant d'en faire des décisions :

1. **Termes d'interface** : _ruban de repères_, _cadre_ et _liaison_ (une différence et le lien entre ses deux côtés), _zone repliée_. Ce sont des termes d'interface. Avec A retenue, _ruban de repères_ et _liaison_ deviennent les mots de l'écran ; à ajouter au glossaire seulement s'ils servent hors de l'interface.
2. **La modification a sa propre couleur**, le bleu, distincte de l'ajout et de la suppression. Dans une modification, les paires de lignes ressemblantes sont sur fond bleu des deux côtés, et seul leur surlignage intra-ligne est rouge et vert. Les lignes sans vis-à-vis gardent le vert de l'ajout ou le rouge de la suppression (voir le point 8).
3. **Une lettre par nature de chevauchement** dans le marqueur orange : `É` écrasement probable, `R` réintroduction, `?` chevauchement ambigu, `!` autre chevauchement. L'info-bulle donne le détail.
4. **Sélectionner un chevauchement situé dans une différence** sélectionne aussi la différence. `C` / `⇧C` parcourent les chevauchements, bandeaux compris.
5. **Bandeau des lignes du WI supprimées par un tiers.** Une fois ouvert, il montre ces lignes côté base, barrées. Dans B, une bande orange les relie au bandeau côté Après.
6. **Raccourcis** : `N` / `P` et `Ctrl+.` / `Ctrl+,` (comme Eclipse) pour la différence suivante et précédente, `C` / `⇧C` pour les chevauchements, `Échap` pour désélectionner. Sans sélection, « suivante » part du haut de l'écran.
7. **Activer ou couper un toggle referme les zones dépliées à la main.**
8. **Règle d'appariement des lignes d'un bloc du diff** (affichage seulement : le diff net ne change pas). Les garde-fous sont décrits dans « Découper les blocs du diff ». En plus :
   - L'appariement garde l'ordre des lignes et maximise la ressemblance totale.
   - Entre deux paires, les suppressions passent avant les ajouts.
   - La ressemblance ignore la colonne 7, la casse et les espaces. Elle devra aussi ignorer les colonnes 1-6 et 73-80 et suivre les toggles, comme la comparaison elle-même.
   - Les seuils (0,4, 3 suites, 400 couples) sont à éprouver sur de vraies sources : aucune source ne traite des mots-clés COBOL.
9. **Lignes `D` d'une source sans clause `WITH DEBUGGING MODE`** (une copy) : colorées comme des commentaires, comme convenu pour le prototype. Ce point reste à confirmer.

## Questions ouvertes

- **Échelle des repères.** A les place à l'échelle de ce qui est affiché : une zone repliée n'y compte que pour une ligne, et les repères se resserrent quand on déplie tout. Le plan de C, à l'échelle des vraies sources, est-il à emprunter ?
- **« Tout déplier » garde-t-il un intérêt pour la performance ?** Le texte replié est déjà dans le DOM pour Ctrl+F : seule la lecture change.
- **Premier défilement de la grosse source.** Des blocs de 50 lignes suffisent dans Chromium sans écran ; c'est à confirmer sur le poste réel, dans Edge. Si ce n'est pas assez, on peut préparer les blocs en tâche de fond après le premier affichage.
- **Un petit modèle d'IA local pour apparier les lignes ?** Écarté pour l'instant.
  - L'ADR-0004 exclut le WebAssembly, dont dépendent les moteurs d'inférence pour navigateur.
  - Les poids d'un modèle, même petit, pèseraient des dizaines à des centaines de Mo dans le fichier HTML unique.
  - Une paire proposée par un modèle ne s'explique pas et se teste mal, alors qu'une règle déterministe se teste par propriétés.
  - La piste sérieuse, si les règles ne suffisent pas, est structurelle plutôt que statistique : voir « Piste pour l'orchestrateur : un diff structurel » ci-dessous.
- **Le survol dans la vue unifiée** n'éclaire que la ligne survolée, pas la ligne correspondante, puisque les lignes − et + d'une modification n'y sont pas face à face.
- **Sémantique des toggles** (littéraux épargnés, effet sur le calcul des chevauchements) : elle est tranchée par la session de grilling, pas ici. Le prototype en montre seulement l'effet visuel.

## Piste pour l'orchestrateur : un diff structurel

> Piste notée à la demande de l'utilisateur, **non tranchée** : l'orchestrateur décide quoi en faire. Consigne de fond de l'utilisateur : partir de l'existant et des bonnes pratiques du diff COBOL plutôt que réinventer la roue.

**L'idée.** Apparier des unités COBOL (instructions, phrases, paragraphes) plutôt que des lignes. Une instruction coupée sur plusieurs lignes, ou une ligne insérée dans une phrase, se lirait mieux qu'avec un appariement de lignes. Les cas limites du prototype (`p0430-categorie`, `p0440-cumuls`) viennent justement de lignes qui ne sont pas des unités de sens.

**Ce qui existe** (notes : `prototype/research_notes/Diff structurel COBOL/notes.md`) :

- **Aucun outil libre de diff structurel ne gère le COBOL** : GumTree, Difftastic, diffsitter, Mergiraf, SemanticDiff, srcDiff. Aucun ne s'embarque non plus : ils sont écrits en Java, Rust ou C++, souvent sous GPL ou LGPL, et ceux qui passent par tree-sitter demandent du WebAssembly, exclu par l'ADR-0004. Le seul diff structurel COBOL trouvé est commercial (Semantic Designs, COBOL Smart Differencer).
- **Analyseurs COBOL** : une seule voie passe la CSP. C'est la grammaire ANTLR `cobol85` de grammars-v4 (MIT), avec le runtime JavaScript `antlr4` 4.13.2 (BSD-3, environ 30 Ko gzip, sans `eval`).
  - Son préprocesseur (format fixe, COPY/REPLACING, `EXEC`) n'existe qu'en Java.
  - Son REPLACING s'écarte des règles d'IBM.
  - La taille de l'analyseur généré n'est pas mesurée.
  - ProLeap, Che4z et Koopa (Java), GnuCOBOL (C, GPL) et les grammaires tree-sitter (WebAssembly) sont exclus.
- **Algorithmes publiés et réutilisables** :
  - **ChangeDistiller** (2007) apparie des instructions par bigrammes (coefficient de Dice, seuil 0,6) ;
  - **srcDiff** propose des règles : même nom, même condition, code enveloppé dans un `if` ;
  - **GumTree** apparie d'abord les sous-arbres identiques, par hachage ;
  - **LHDiff** (2013) score 0,6 × contenu + 0,4 × contexte et recolle les lignes coupées ;
  - **SDiff** et **BDiff** utilisent l'algorithme hongrois.
- **Bonnes pratiques du diff COBOL** :
  - La seule pratique constante est de comparer les colonnes 7 à 72 (Endevor, Endevor Bridge for Git, SuperC, IDz).
  - La meilleure base de normalisation est la règle de comparaison du `COPY … REPLACING` d'IBM : virgule, point-virgule ou suite d'espaces valent un seul espace, les commentaires et lignes blanches sont ignorés, les mots d'une ligne `D` comptent.
  - Aucun guide d'éditeur ne décrit de comparaison par instruction ou par phrase. Les détecteurs de clones COBOL de la recherche normalisent, eux, au niveau de l'instruction.

**Ce que la recherche propose** (déduction, à éprouver) :

1. Découper chaque côté en unités avec le lexer maison prévu pour la coloration : en-tête de paragraphe, phrase (jusqu'au point), instruction (verbe, terminateur `END-xxx`), bloc `EXEC`, `COPY`, commentaire, ligne `D`. IBM définit précisément ces unités, et un lexer suffit à les repérer, sans analyseur complet.
2. Normaliser ces unités selon la règle de comparaison du `COPY … REPLACING`.
3. S'en servir d'abord pour apparier les instructions à l'intérieur des blocs modifiés du diff actuel, à la manière de ChangeDistiller ; revenir à l'appariement de lignes quand le découpage échoue.
4. Seulement ensuite, envisager un diff (histogram) sur la suite des unités de tout le fichier.
5. Garder ANTLR en réserve, pour le cas où un vrai arbre imbriqué deviendrait nécessaire ; mesurer d'abord sa taille et sa vitesse en JavaScript.

**Deux remarques à reporter** (la session de grilling tient ces fichiers) :

- Le `:TAG:` des copys est la forme officielle d'IBM pour remplacer un mot partiel avec `COPY … REPLACING`, pas une simple convention maison (nuance à `docs/research/stack-technique.md` §5.1).
- Des standards de site écrivent des marques de modification en colonnes 73-80 : il faut les exclure de la comparaison sans les cacher à l'affichage.

## Où vit le prototype

Sur la branche jetable `prototype/affichage`, hors de `main`. Elle garde les trois variantes, et n'est pas destinée à être fusionnée. Pour le rouvrir :

```
git show prototype/affichage:prototype/affichage.html > affichage.html
```

L'issue d'implémentation de l'affichage du diff net devra pointer vers cette branche.
