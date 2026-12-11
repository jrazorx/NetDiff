# NetDiff

Outil de revue de code qui isole le travail net d'un Work Item RTC sur des sources COBOL, quand ses change sets se sont intercalés avec ceux d'autres Work Items sur le même stream.

## Language

### Ce qu'on relit

**Work Item** (Work Item, abrégé WI):
L'évolution RTC dont on relit le travail, identifiée par son numéro (ex. `T0007`). Le diff net porte sur le Work Item, ou sur le Sujet quand plusieurs Work Items se complètent, jamais sur la personne qui livre.
_Avoid_: Personne A, évolution, développeur

**Sujet** (Subject):
Ce qu'on relit d'un seul tenant : une évolution portée par un ou plusieurs Work Items qui se complètent, par exemple celui créé pour terminer les développements après une livraison anticipée. Dans le cas courant, le Sujet est un seul Work Item. Quand il en réunit plusieurs, leurs change sets forment une seule chaîne par source, et le diff net est celui du Sujet.
_Avoid_: Demande

**Source** (Source):
Un programme ou une copy COBOL touché par le Work Item.
_Avoid_: fichier, membre, objet, copybook

**Colonne B** (Column B):
La colonne 12 d'une ligne COBOL, où commencent les instructions. C'est le nom que lui donne RDz.
_Avoid_: zone B, Area B

**Paragraphe** (Paragraph):
Un paragraphe de la PROCEDURE DIVISION : son en-tête, un nom suivi d'un point écrit avant la colonne B, et toutes les lignes jusqu'à l'en-tête suivant (paragraphe, section ou division), y compris les commentaires placés juste au-dessus de cet en-tête. PROGRAM-ID, FILE-CONTROL et les autres paragraphes des deux premières divisions n'en sont pas.
_Avoid_: label, routine

**Outline** (Outline):
La liste, dans l'ordre du texte, des divisions, des sections et des paragraphes d'un côté du diff net : la base reconstituée ou l'Après. C'est le nom de la vue de RDz qui fait la même chose.
_Avoid_: plan, structure

### La chaîne de change sets

**Change set** (Change set):
Une modification d'une source par le Work Item, livrée sur le stream et connue par ses états complets Avant et Après. C'est ce que compte RTC quand il indique qu'une source est « in 3 disjoint change sets ». Des change sets connectés peuvent aussi être collés en une seule paire Avant / Après : le diff net est le même.
_Avoid_: livraison, patch

**Avant / Après** (Before / After):
Les états complets d'une source juste avant et juste après un change set, tels que les montre le comparateur RDz. L'Avant contient toujours le travail tiers déjà présent sur le stream, même quand il a fallu fusionner pour livrer le change set.

**Chaîne** (Chain):
La suite chronologique des change sets du Work Item sur une source.

**Écart tiers** (Third-party gap):
Les modifications apparues sur une source entre l'Après d'un change set et l'Avant du suivant, apportées par d'autres Work Items.
_Avoid_: livraison tierce, change set tiers, merge

**Change sets connectés** (Connected change sets):
Deux change sets successifs d'une chaîne séparés par un écart tiers vide. C'est le sens de « connected » dans les messages de RTC.
_Avoid_: livraisons connectées

### Le résultat

**Base reconstituée** (Reconstructed base):
L'Avant du dernier change set, privé de tout ce que les change sets précédents du Work Item y avaient apporté. N'a jamais existé sur le stream.

**Diff net** (Net diff):
La comparaison de la base reconstituée avec l'Après du dernier change set : le travail du Work Item comme s'il avait été livré en une seule fois, après acceptation de tout le travail tiers.
_Avoid_: diff consolidé, diff cumulé

**Différence** (Difference):
Un bloc du diff net : des lignes consécutives de la base reconstituée remplacées par des lignes consécutives de l'Après. C'est un ajout, une suppression ou une modification. Dans une modification, les lignes qui se correspondent d'un côté à l'autre forment des paires, mais la différence reste une seule unité de relecture.
_Avoid_: bloc, hunk, changement

**Chevauchement** (Overlap):
Un endroit où le Work Item et un écart tiers ont touché les mêmes lignes : un tiers modifie ou supprime une ligne apportée par le Work Item, ou le Work Item modifie ou supprime une ligne apportée par un tiers.
_Avoid_: conflit

**Écrasement probable** (Probable overwrite):
Un chevauchement où le Work Item remet une ligne tierce exactement dans l'état où elle était avant l'écart tiers. C'est la trace typique d'une fusion qui a écrasé le travail d'un autre Work Item.

**Réintroduction** (Reintroduction):
Un chevauchement où le Work Item rajoute une ligne que l'écart tiers précédent venait de supprimer au même endroit.

**Chevauchement ambigu** (Ambiguous overlap):
Un chevauchement qu'on ne peut pas attribuer avec certitude : la source contient des lignes identiques, comme `END-IF` ou `.`, et deux lectures des modifications sont aussi plausibles l'une que l'autre. Il est signalé comme tel, jamais tranché en silence.
