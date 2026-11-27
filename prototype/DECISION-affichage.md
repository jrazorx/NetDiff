# Décision : affichage du diff net de NetDiff

> **Brouillon.** La variante retenue reste à choisir. Les sections marquées « à compléter » seront remplies une fois le choix fait.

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
- **Conséquence pour la charge.** Le texte replié est déjà dans le DOM, pour que Ctrl+F le trouve. Le rendu coûte donc autant replié que déplié : environ 0,7 à 0,9 s pour 40 289 lignes côte à côte, et 0,45 à 0,5 s en vue unifiée. Le prototype construit le HTML naïvement, par `innerHTML`, avec `content-visibility: auto` par blocs de 200 lignes. Ensuite, le défilement, la synchronisation de B, le dessin des bandes et les repères coûtent moins de 1 ms par frame, peinture non comprise. Passer à la différence suivante prend de 10 à 18 ms.
- **Toutes les lignes font 20 px**, zones repliées et bandeaux compris. Les positions des repères, des bandes et de la synchronisation se calculent donc sans lire le DOM.
- **Les toggles.** Avec « Ignorer les espaces », la différence `ws-mt-tva / ws-mt-ttc` disparaît. Avec « Ignorer la casse », `MOVE ZERO TO WS-NB-…` disparaît, mais `display 'Fin normale…'` reste, parce que la casse change dans un littéral. Le prototype suit ici l'ADR-0003, dans la version que la session de grilling vient de committer sur `main`, sans rien trancher de plus.
- **Le surlignage intra-ligne** compare les lignes par jetons (mots et suites d'espaces). Un simple préfixe et suffixe communs surlignait `pic s9(9)v99` pour une différence d'espaces seulement.

## Variante retenue

*À compléter après le choix.*

## Raison du choix

*À compléter.*

## Éléments empruntés aux autres variantes

*À compléter.*

## Couleurs du prototype

Contraste vérifié par calcul : tout texte coloré atteint au moins 4,5:1 sur chacun des fonds ci-dessous, et chaque repère au moins 3:1 sur le panneau. Aucune information ne repose sur la seule couleur :

- les signes + / − / × dans la marge du code ;
- la forme des repères dans le ruban (suppression = moitié gauche, côté base ; ajout = moitié droite, côté Après ; modification = toute la largeur ; chevauchement = losange) ;
- une lettre dans le marqueur de chevauchement ;
- un soulignement sous le surlignage intra-ligne ;
- un cadre en pointillé pour un côté vide (A).

| Type | Sombre : trait / repère | Sombre : fond des lignes | Clair : trait / repère | Clair : fond des lignes |
|---|---|---|---|---|
| Ajout | `#4cc276` | `#16301f` | `#18793e` | `#e1f5e6` |
| Suppression | `#f2707a` | `#3b1c21` | `#bf2930` | `#fde7e7` |
| Modification | `#6ea8ff` | `#1a2a45` (les deux côtés) | `#2462d8` | `#e4edfc` |
| Chevauchement | `#ff9a3c` | `#3a2614` (bandeau) | `#c25700` | `#fff0e0` |
| Sélection | `#f4f6fa`, cadre de 2 px + voile `rgba(255,255,255,.055)` | — | `#1b2230`, cadre de 2 px + voile `rgba(0,0,0,.045)` | — |
| Intra-ligne retiré / ajouté | `#5a2630` / `#173c24` + soulignement | — | `#fbd0d0` / `#b4e8c2` + soulignement | — |

*À confirmer avec la variante retenue.*

## À reporter dans le glossaire ou les ADR

Points que le prototype a dû trancher pour fonctionner. À confirmer avant d'en faire des décisions :

1. **Termes d'interface** : _ruban de repères_ (A, B), _plan du fichier_ (C), _cadre_ et _liaison_ (une différence et le lien entre ses deux côtés), _zone repliée_. Ce sont des termes d'interface. Ils n'iront au glossaire que si la variante retenue les rend incontournables.
2. **La modification a sa propre couleur**, le bleu, distincte de l'ajout et de la suppression. Dans une modification, les deux côtés sont sur fond bleu, et seul le surlignage intra-ligne est rouge et vert.
3. **Une lettre par nature de chevauchement** dans le marqueur orange : `É` écrasement probable, `R` réintroduction, `?` chevauchement ambigu, `!` autre chevauchement. L'info-bulle donne le détail.
4. **Sélectionner un chevauchement situé dans une différence** sélectionne aussi la différence. `C` / `⇧C` parcourent les chevauchements, bandeaux compris.
5. **Bandeau des lignes du WI supprimées par un tiers.** Une fois ouvert, il montre ces lignes côté base, barrées. Dans B, une bande orange les relie au bandeau côté Après.
6. **Raccourcis** : `N` / `P` et `Ctrl+.` / `Ctrl+,` (comme Eclipse) pour la différence suivante et précédente, `C` / `⇧C` pour les chevauchements, `Échap` pour désélectionner. Sans sélection, « suivante » part du haut de l'écran.
7. **Activer ou couper un toggle referme les zones dépliées à la main.**
8. **Lignes `D` d'une source sans clause `WITH DEBUGGING MODE`** (une copy) : colorées comme des commentaires, comme convenu pour le prototype. Ce point reste à confirmer.

## Questions ouvertes

- **Quelle échelle pour les repères** : ce qui est affiché (A, B), ou les vraies sources (C) ?
- **B : où caler la synchronisation ?** Le prototype aligne les deux panneaux au milieu de l'écran. Eclipse fait-il pareil, ou aligne-t-il en haut ?
- **B : défilement horizontal et clavier.** Les panneaux ne défilent pas horizontalement, et `Page↓` ne passe pas par l'ascenseur commun. C'est à prévoir si B est retenu.
- **« Tout déplier » garde-t-il un intérêt pour la performance ?** Le texte replié est déjà dans le DOM pour Ctrl+F : seule la lecture change.
- **Sémantique des toggles** (littéraux épargnés, effet sur le calcul des chevauchements) : elle est tranchée par la session de grilling, pas ici. Le prototype en montre seulement l'effet visuel.

## Où vit le prototype

Sur la branche jetable `prototype/affichage`, hors de `main`, *une fois committé*. Cette branche n'est pas destinée à être fusionnée. Pour le rouvrir :

```
git show prototype/affichage:prototype/affichage.html > affichage.html
```

L'issue d'implémentation de l'affichage du diff net devra pointer vers cette branche.
