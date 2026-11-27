# Diff net par attribution des lignes le long de la chaîne

Pour calculer le diff net, on compare chaque état de la chaîne au suivant (Avant 1 → Après 1 → Avant 2 → … → Après n). Pour chaque ligne, on retient qui l'a ajoutée et qui l'a supprimée : le Work Item ou un écart tiers.

La base reconstituée en découle. Elle contient les lignes venues d'Avant 1 ou d'un écart tiers, à condition qu'aucun écart tiers ne les ait supprimées. Les chevauchements en découlent aussi. Aucun conflit n'est possible.

## Considered Options

- **Annuler les livraisons intermédiaires par fusion 3-way**, comme un `git revert`, en partant de l'Avant n : écarté. La fusion part en conflit dès qu'un écart tiers touche des lignes du Work Item. Il faudrait alors trancher ces conflits arbitrairement, justement là où la revue a besoin d'y voir clair.

## Consequences

Prenons une ligne écrite par un tiers sur du code du Work Item. Elle fait partie de la base reconstituée, donc elle s'affiche en contexte dans le diff net, signalée comme chevauchement. C'est voulu : il ne faut pas la « corriger » en l'attribuant au Work Item.
