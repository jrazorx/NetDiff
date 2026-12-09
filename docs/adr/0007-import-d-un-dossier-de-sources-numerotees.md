# Import d'un dossier de sources numérotées, au format documenté par NetDiff

NetDiff remplit aussi une session depuis un dossier local, déposé sur la page ou choisi par un bouton. Chaque sous-dossier du dossier déposé est une source et lui donne son nom ; il contient ses états, `<n>-avant.<ext>` et `<n>-apres.<ext>`, numérotés dans l'ordre de la chaîne, de 1 à 999 : un numéro hors de cet intervalle, une date par exemple, met le nom hors format, comme tout autre nom. Le format est celui de NetDiff : il ne nomme aucun outil, et un outil d'export hors de ce dépôt, qui lit les change sets dans RTC, ou une personne à la main, peut le produire. NetDiff ne lit que ces fichiers, jamais l'arborescence autour ni les autres fichiers du dossier. La lecture est locale, sans requête (ADR-0002), et NetDiff ne lit toujours pas RTC lui-même (ADR-0001).

Un Avant suivi de l'Après du numéro suivant forme une paire, donc un change set. Un Après seul est une source créée (Avant vide), un Avant seul une source supprimée (Après vide), un trou dans la numérotation un état manquant. Les fichiers se lisent en UTF-8 strict : un fichier invalide n'est pas importé, son état reste à coller, comme un état manquant, et le résumé de l'import le nomme.

## Considered Options

- **Déposer le dossier du sujet et y lire un sous-dossier de nom convenu** : écarté. NetDiff est public, il ne doit pas imposer l'arborescence d'un outil de l'équipe.
- **Lire la fiche en prose que l'outil d'export écrit à côté du dossier** : écarté. Elle est rédigée pour un lecteur humain ou un agent, et sa formulation peut changer sans que NetDiff le sache.
- **Un fichier lisible par machine, écrit par l'outil d'export, qui donne le statut de chaque paire** : écarté. Le seul cas qu'il couvrirait, une modification que RTC rend inaccessible, n'a jamais été vu, et un second contrat entre deux dépôts coûte plus que ce risque.

## Consequences

NetDiff ne sait que ce que disent les noms de fichiers. Trois cas lui échappent, et c'est à l'outil qui prépare le dossier de les signaler :

- une paire absente du dossier (une modification inaccessible, par exemple) se lit comme un écart tiers ;
- un Après illisible en fin de chaîne se lit comme une suppression de la source ;
- une suppression suivie d'une recréation se lit comme une seule paire.

Le format ne change plus sans repasser par cet ADR : d'autres outils peuvent le produire. Le dossier déposé ne dit rien du sujet : NetDiff n'en affiche aucun nom. Un dossier importé est aussi confidentiel qu'un texte collé, et l'alerte avant la fermeture de l'onglet (ADR-0002) joue de la même façon.
