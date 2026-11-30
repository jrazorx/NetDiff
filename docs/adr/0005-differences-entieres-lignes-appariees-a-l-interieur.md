# Différences entières, lignes appariées à l'intérieur

Une différence est toujours un bloc entier du diff ligne à ligne de l'ADR-0003 : un cadre de chaque côté, une liaison, un repère, un seul arrêt pour la navigation. On ne la coupe jamais.

À l'intérieur, on apparie les lignes qui se correspondent, pour ne surligner que ce qui change vraiment :

- **Bloc équilibré** (1 → 1, ou N → N) : appariement par position.
- **Bloc déséquilibré** : appariement par ressemblance. Deux lignes se correspondent si leur ressemblance atteint 0,4. Elle se calcule sur les noms de données, les littéraux et les nombres, pondérés par leur longueur, jamais sur les mots réservés COBOL, SQL ou CICS. Un nom prolongé (`WS-CPT` → `WS-CPT-T0007`) compte pour sa partie commune. L'appariement garde l'ordre des lignes.
- **Pas d'appariement** si aucune paire n'est trouvée, si les paires s'émiettent (plus de 3 suites de nature différente) ou si le bloc dépasse 400 couples de lignes. Le bloc est alors montré entier, sans surlignage dans les lignes.

Le surlignage dans une paire marque des **mots COBOL entiers** : un nom de donnée, avec ses tirets, compte pour un seul mot. Dans les littéraux et les commentaires, ce sont les mots du texte.

Le diff net lui-même ne change pas : seule sa présentation à l'écran en dépend. Les seuils sont à éprouver pendant la recette sur de vrais cas.

## Considered Options

- **Un bloc entier sans appariement, comme le comparateur Eclipse de RDz** : écarté. Eclipse compare les jetons du bloc entier d'un seul tenant, et coupe un nouveau jeton à chaque changement de catégorie de caractère. Un nom COBOL comme `WS-T0007-NumCli` y devient plusieurs morceaux, dont un seul s'allume. Et quand le bloc mêle des lignes sans rapport, les morceaux communs (`MOVE`, `TO`, `-T0007-`) s'apparient d'une ligne à l'autre et le surlignage s'éparpille.
- **Couper le bloc par position** : écarté. L'appariement se trompe dès qu'une ligne est insérée au-dessus d'une ligne modifiée.
- **Couper le bloc par ressemblance** : écarté. Les arrêts de navigation deviennent imprévisibles, et presque aucun outil ne le fait par défaut. Le détail est dans le rapport `prototype/reports/Découpage des blocs de diff COBOL.md` de la branche `prototype/affichage`.

## Consequences

Le relecteur parcourt les mêmes différences que dans RDz, mais il y lit des modifications de mots entiers plutôt que des fragments.

Un diff structurel, qui apparierait des instructions COBOL plutôt que des lignes, est hors v1. Si la recette montre que l'appariement de lignes échoue souvent, on essaiera d'abord d'apparier les instructions à l'intérieur des différences, sans remplacer le diff ligne à ligne.
