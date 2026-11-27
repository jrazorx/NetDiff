# Décision : parcours de saisie de NetDiff

## La question

Quel parcours de saisie pour NetDiff ? Le relecteur colle, source par source, les états complets Avant / Après de chaque livraison du Work Item. Pour chaque source, il faut reconstituer la chaîne, contrôler les écarts tiers, puis lire le diff net. C'est la seule question d'interface restée ouverte après le grilling.

## Le prototype

`prototype/saisie.html` : un seul fichier, à ouvrir par double-clic (`file://`). Il ne fait aucun accès réseau (une CSP l'interdit, conformément à l'ADR-0002) et ne contient que du COBOL synthétique. Le diff net est une maquette statique : on juge le parcours, pas l'algorithme.

- `?variant=A|B|C|D|E`, ou la barre flottante en bas de la page (flèches ← → du clavier aussi).
- Jeux de données dans la barre : **Vide** (session neuve), **Exemple** (4 sources, avec une livraison connectée, une copy, un nom à compléter, un texte collé dans la mauvaise source et des paires dans le désordre), **10 × 30 000 lignes** (le cas de charge).
- Le bouton **📋 Copier « … »** met dans le presse-papiers, l'un après l'autre, les états d'une chaîne d'exemple, pour essayer un vrai Ctrl+V.

| | Variante | Geste principal | Ce qu'elle met en avant |
|---|---|---|---|
| A | **Chaîne en cartes** (point de départ du grilling) | Coller dans la carte de la livraison | Les sources à gauche, et au centre les onglets Chaîne et Diff net |
| B | **Assistant pas à pas** | Coller, puis l'assistant passe seul à l'étape suivante | Un seul texte demandé à la fois, une frise de la chaîne, un choix « autre livraison ou diff net » après chaque Après |
| C | **Frise horizontale** | Coller dans la case en bleu, puis la suivante prend la main | Toutes les sources d'un coup d'œil, une ligne par source et une case par état, les écarts tiers entre les livraisons, le diff net de la source choisie dessous |
| D | **Écran partagé, diff en direct** | Coller à gauche et voir le diff net changer à droite | Le diff net toujours visible, les sources en onglets |
| E | **Boîte de dépôt unique** | Tout coller dans une seule zone | NetDiff reconnaît la source par son nom et range le texte à la prochaine place libre. Un journal permet de corriger avec « Ranger ailleurs » |

## Ce que le prototype a déjà montré

- **Étiquette compacte.** Une zone remplie se réduit en étiquette (« PGMFACT1 — 30 000 lignes — collé ✓ », avec voir / remplacer / ✕). Avec cette étiquette, 10 livraisons × 30 000 lignes restent lisibles dans les cinq variantes : la page ne contient jamais les textes eux-mêmes. Le chargement complet prend environ 0,2 s.
- **« Tout déplier » sur 30 000 lignes.** Le rendu prend environ 2 s dans le prototype, qui reconstruit naïvement le HTML à chaque fois. Ce n'est pas représentatif de l'application finale, mais à garder en tête avec la décision « pas de virtualisation ». Dans la variante D, où le diff net reste visible, chaque collage relance ce rendu tant que tout est déplié.
- **Limite de E.** Le rangement automatique suit l'ordre des collages. Il ne distingue pas un Avant d'un Après. Si l'on oublie de cliquer « Avant = Après précédent » avant une livraison connectée, l'Après 2 atterrit dans l'Avant 2. Le journal permet de corriger, mais l'erreur passe inaperçue.
- **Un texte collé dans la mauvaise source** déclenche deux signaux : l'avertissement de nom et l'alerte d'écart tiers trop différent. Il faudra peut-être n'en garder qu'un.

## Variante retenue

**B, l'assistant pas à pas.** L'assistant demande un seul texte à la fois, dans l'ordre de la chaîne (Avant 1, Après 1, Avant 2…), et passe tout seul à l'étape suivante après chaque collage. En haut, une frise montre la chaîne de la source : un point par état, l'écart tiers entre deux livraisons, puis l'étape « Diff net ». Après chaque Après, il demande : « Le Work Item a-t-il livré cette source une autre fois ? », avec le choix entre coller l'Avant suivant et voir le diff net. Les sources sont des pastilles dans l'en-tête.

## Raison du choix

C'est le parcours le plus simple : on n'a jamais qu'une chose à faire. Et le diff net dispose de toute la largeur de l'écran.

## Éléments empruntés aux autres variantes

Aucun. L'étiquette compacte, l'avertissement de nom et l'alerte d'écart tiers sont communs aux cinq variantes et restent valables.

## Questions ouvertes par ce choix

À trancher plus tard, pendant un grilling ou au moment de l'implémentation :

- **Déplacer une livraison.** La variante B permet de supprimer une livraison, mais pas de la déplacer. Faut-il pouvoir réordonner les livraisons dans la frise, ou suffit-il de supprimer puis recoller ?
- **Repérer les signaux dans la frise.** Un point orange signale un texte qui porte un autre nom, et l'écart tiers trop différent s'affiche entre les points. Est-ce assez visible quand on revient sur une source plus tard ?
- **Beaucoup de sources.** Les pastilles de l'en-tête suffisent pour 4 sources. Tiennent-elles avec 10 ?

## À reporter dans le glossaire ou les ADR

Points que le prototype a dû trancher pour fonctionner. Ils sont à confirmer avant d'en faire des décisions :

1. **Chaîne incomplète.** Si une livraison n'a pas encore son Après, le diff net s'arrête à la dernière livraison complète, et une note le signale (« Livraison 3 incomplète : ce diff net s'arrête à l'Après 2 »).
2. **« Avant = Après précédent » est un lien.** L'Avant suit l'Après précédent. Si l'on remplace l'Après i, l'Avant i+1 change avec lui. Si l'on déplace les livraisons, le lien pointe toujours vers la livraison qui précède.
3. **Remplacer un texte.** L'ancien texte reste en place jusqu'au collage du nouveau, et « Annuler » le garde.
4. **Nom d'une copy à compléter.** Le prototype lit `:BCDEFG:-XXX` → `?BCDEFG` comme « compléter à 7 caractères par des `?` en tête ». Il faut confirmer que la règle est bien « un nom de copy fait 7 caractères ».
5. **Termes d'interface.** _Zone_ (l'emplacement d'un Avant ou d'un Après) et _état_ (un Avant ou un Après, dans la variante C) apparaissent dans l'interface. Ce sont des termes d'interface, pas encore du glossaire. À ajouter seulement si la variante retenue les rend incontournables.

## Où vit le prototype

Sur la branche jetable `prototype/saisie`, hors de `main`. Cette branche n'est pas destinée à être fusionnée. Pour le rouvrir :

```
git show prototype/saisie:prototype/saisie.html > saisie.html
```

L'issue d'implémentation du parcours de saisie devra pointer vers cette branche.
