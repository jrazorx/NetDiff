# NetDiff

Outil de revue de code qui isole le travail net d'un Work Item RTC sur des sources COBOL, quand ses livraisons se sont intercalées avec celles d'autres Work Items sur le même stream.

## Language

### Ce qu'on relit

**Work Item** (Work Item, abrégé WI):
L'évolution RTC dont on relit le travail, identifiée par son numéro (ex. `T0007`). Le sujet du diff net est toujours le Work Item, jamais la personne qui livre.
_Avoid_: Personne A, évolution, développeur

**Source** (Source):
Un programme ou une copy COBOL touché par le Work Item.
_Avoid_: fichier, membre, objet, copybook

### La chaîne de livraisons

**Livraison** (Delivery):
Une modification d'une source livrée sur le stream par le Work Item, connue par ses états complets Avant et Après. Peut regrouper plusieurs change sets connectés.
_Avoid_: change set, patch

**Avant / Après** (Before / After):
Les états complets d'une source juste avant et juste après une livraison, tels que les montre le comparateur RDz. L'Avant contient toujours le travail tiers déjà présent sur le stream, même quand la livraison a demandé une fusion.

**Chaîne** (Chain):
La suite chronologique des livraisons du Work Item sur une source.

**Écart tiers** (Third-party gap):
Les modifications apparues sur une source entre l'Après d'une livraison et l'Avant de la suivante, apportées par d'autres Work Items.
_Avoid_: livraison tierce, merge

**Livraisons connectées** (Connected deliveries):
Deux livraisons successives d'une chaîne séparées par un écart tiers vide.

### Le résultat

**Base reconstituée** (Reconstructed base):
L'Avant de la dernière livraison, privé de tout ce que les livraisons précédentes du Work Item y avaient apporté. N'a jamais existé sur le stream.

**Diff net** (Net diff):
La différence entre la base reconstituée et l'Après de la dernière livraison : le travail du Work Item comme s'il avait été livré en une seule fois, après acceptation de tout le travail tiers.
_Avoid_: diff consolidé, diff cumulé

**Chevauchement** (Overlap):
Un endroit où le Work Item et un écart tiers ont touché les mêmes lignes : un tiers modifie ou supprime une ligne apportée par le Work Item, ou le Work Item modifie ou supprime une ligne apportée par un tiers.
_Avoid_: conflit
