# Diff net par attribution des lignes le long de la chaîne

Pour calculer le diff net, on compare chaque état de la chaîne au suivant (Avant 1 → Après 1 → Avant 2 → … → Après n). Pour chaque ligne, on retient qui l'a ajoutée et qui l'a supprimée : le Work Item ou un écart tiers.

Cette attribution sert à deux choses seulement :

- **Reconstituer la base.** La base reconstituée contient les lignes venues d'Avant 1 ou d'un écart tiers, à condition qu'aucun écart tiers ne les ait supprimées. Une exception : une ligne tierce écrite sur du code du Work Item, puis supprimée par un change set du Work Item autre que le dernier, ne revient pas dans la base. Elle n'aurait pas existé si le Work Item avait livré une seule fois. Les derniers change sets de la chaîne, quand ils sont connectés entre eux, comptent ensemble comme le dernier change set.
- **Repérer les chevauchements**, et leur nature : écrasement probable, réintroduction, chevauchement ambigu.

Le diff net affiché est un diff ligne à ligne ordinaire entre la base reconstituée et l'Après n. Les marqueurs de chevauchement sont posés sur ses lignes. Aucun conflit n'est possible.

Un tiers peut déplacer du code du Work Item : un même écart tiers supprime alors des lignes et les réinsère à l'identique ailleurs. Ces lignes restent attribuées au Work Item, à condition que chacune n'apparaisse qu'une fois dans la source. Une alerte « code du Work Item déplacé par un tiers » s'affiche dans tous les cas.

Deux options, « Ignorer les espaces » et « Ignorer la casse », s'appliquent à tout le calcul : l'attribution, la base, les chevauchements et le diff affiché. Si elles ne portaient que sur le diff affiché, un tiers qui réindente du code du Work Item le lui retirerait quand même. Dans les littéraux, les espaces et la casse comptent toujours, parce qu'ils changent ce que le programme affiche ou écrit. Les deux options sont désactivées à chaque ouverture.

## Considered Options

- **Annuler les change sets intermédiaires par fusion 3-way**, comme un `git revert`, en partant de l'Avant n : écarté. La fusion part en conflit dès qu'un écart tiers touche des lignes du Work Item. Il faudrait alors trancher ces conflits arbitrairement, justement là où la revue a besoin d'y voir clair.
- **Afficher directement l'attribution**, puis corriger chaque bloc après coup : écarté. Une modification annulée (`ADD 1` → `ADD 2` → `ADD 1`) s'afficherait `-ADD 1` / `+ADD 1`, et des lignes `-` remonteraient loin de la ligne qui les remplace. Le diff direct de la base vers l'Après n règle ces deux défauts sans correction.
- **Garder dans la base toute ligne tierce qu'aucun écart tiers n'a supprimée**, sans l'exception ci-dessus : écarté. Quand le Work Item et un tiers modifient tour à tour la même ligne, la base gardait toutes les versions tierces successives, qui n'ont jamais coexisté.
- **Ne compter comme dernier change set, pour cette exception, que la dernière paire collée** : écarté. Le même travail donnerait deux bases différentes, selon que le relecteur colle deux change sets connectés en deux paires ou en une seule. Ajouter un change set vide à la fin changerait aussi la base.

## Consequences

Prenons une ligne écrite par un tiers sur du code du Work Item. Elle fait partie de la base reconstituée, donc elle s'affiche en contexte dans le diff net, signalée comme chevauchement. C'est voulu : il ne faut pas la « corriger » en l'attribuant au Work Item.

Le diff net ne montre pas l'historique. Le travail que le Work Item a lui-même annulé reste invisible. Quand tous les écarts tiers sont vides, le diff net est exactement le diff entre l'Avant 1 et l'Après n.
