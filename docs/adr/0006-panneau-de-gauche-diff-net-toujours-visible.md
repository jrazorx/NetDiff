# Panneau de gauche, diff net toujours visible

La gestion des sources occupe un panneau à gauche du diff. Il contient la liste des sources, la frise de la chaîne de la source choisie et la carte de collage de l'étape en cours, puis les alertes une fois la chaîne finie. Le diff net reste affiché à droite et se met à jour à chaque change set complété. Un diff COBOL se lit en hauteur : chaque ligne tient en 66 colonnes, et ce qui manquait, c'étaient des lignes à l'écran.

## Considered Options

- **L'assistant pas à pas au-dessus du diff** (variante B du prototype de saisie, retenue pour la v1) : abandonné. Il donnait toute la largeur au diff, mais l'en-tête, la frise et la barre d'outils lui prenaient de la hauteur, et le diff n'apparaissait qu'à la dernière étape.
- **Un panneau limité à la navigation** (les sources et la frise), la carte de collage restant au centre, à la place du diff : écarté. Le diff disparaissait à chaque collage.

## Consequences

Un côte à côte de 2 × 66 colonnes demande environ 1 150 px. Pour les écrans étroits, le panneau d'environ 280 px se replie d'un clic en une bande qui garde le nom de la source. Depuis l'ADR-0008, l'outline occupe aussi une colonne d'environ 260 px, à droite du diff, repliable de la même façon.

Le diff se reconstruit dès qu'un change set devient complet ou qu'un texte est remplacé, et non plus seulement à l'étape « Diff net ». Un Avant collé seul ne change pas le diff net, donc il ne déclenche pas de reconstruction.
