# Outline dans une colonne à droite, un côté à la fois, repères par le nom

L'outline liste les divisions, les sections et les paragraphes d'un côté du diff net, comme la vue Outline de RDz. Elle occupe une colonne d'environ 260 px à droite du diff, repliable en bande, et reste visible pendant toute la lecture : on y voit dans quel paragraphe on est, et on y saute à un autre. Elle ne montre qu'un côté à la fois, celui du dernier clic dans le code (la base reconstituée pour la colonne de gauche, l'Après pour celle de droite) ou de la bascule Base / Après de son en-tête : la navigation (N/P, C, F7, le saut depuis l'outline) garde le côté affiché, pour que l'outline ne bascule pas sous les yeux. Le nœud mis en évidence, lui, suit la dernière ligne désignée : un clic, une différence ou un chevauchement sélectionné, une occurrence atteinte par F7. À l'ouverture, c'est l'Après, comme l'outline de l'éditeur de diff de VS Code.

Chaque nœud porte un repère du diff net : ajouté, supprimé ou modifié, et un losange s'il contient un chevauchement. Un nœud est reconnu d'un côté à l'autre par son nom, casse ignorée, celui d'un paragraphe qualifié par sa section, comme dans le comparateur d'Eclipse : « ajouté » veut dire que ce nom n'existait pas. Le repère se pose sur le nœud le plus profond qui contient la différence, et ses parents sont marqués modifiés. Un nœud s'étend de son en-tête jusqu'à l'en-tête suivant, comme dans les outils COBOL qui le documentent.

## Considered Options

- **Une section du panneau de gauche, sous la saisie**, comme l'Outline dans l'explorateur de VS Code : écartée. Elle ne coûtait aucune largeur, mais elle partageait la hauteur avec la liste des sources, la frise et les alertes, et disparaissait avec le panneau replié, alors que l'outline sert pendant toute la lecture.
- **Des repères qui suivent les lignes du diff** (l'en-tête du paragraphe ajouté, supprimé ou apparié) : écartés. Un paragraphe renommé passerait pour une retouche, alors que les PERFORM qui l'appellent sont à vérifier. Un paragraphe déplacé passerait pour un paragraphe nouveau.
- **Rattacher au paragraphe suivant les commentaires placés juste au-dessus de son en-tête** : écarté. Cela colle mieux à l'œil quand chaque paragraphe a sa boîte de commentaires, mais aucun outil ne le fait, et la règle de l'en-tête à l'en-tête suivant est prévisible.

## Consequences

La colonne s'ajoute à la largeur que demandent déjà le panneau de gauche (280 px) et le côte à côte (environ 1 150 px, ADR-0006). Dans une fenêtre de moins de 1 700 px environ, le côte à côte défile en largeur tant que l'on ne replie pas le panneau ou l'outline. Repliée, l'outline laisse une bande qui garde le nom du nœud mis en évidence.

Quand le Work Item ne modifie que la boîte de commentaires d'un paragraphe, c'est le paragraphe précédent qui est marqué modifié. Il ne faut pas « corriger » ce repère : c'est la règle de l'en-tête à l'en-tête suivant.
