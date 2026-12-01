# Confidentialité vérifiable : aucun flux réseau, aucune persistance

Le code collé dans NetDiff est confidentiel : il ne doit ni quitter le navigateur, ni y rester. Cela donne quatre règles :

- L'application est un fichier HTML unique qui embarque tout : pas de CDN, pas de police externe, pas de mesure d'audience.
- Une CSP déclarée dans une balise `<meta>` interdit au navigateur toute connexion sortante.
- Rien n'est conservé, ni dans `localStorage` ni dans IndexedDB. Fermer l'onglet efface tout, et une alerte prévient avant. Seule mémoire permise : deux réglages d'affichage, qui ne disent rien du code, s'écrivent dans le fragment de l'adresse de la page, les guides d'indentation et le thème (`#guides=12,3&theme=clair`). Le relecteur les retrouve en mettant cette adresse en favori. Le code collé n'y va jamais.
- Ce même fichier fonctionne hors-ligne, ouvert depuis `file://`, si github.io est inaccessible ou si l'on préfère un usage local. Un lien « Version hors-ligne » de l'application le télécharge. Chaque version est aussi publiée en Release GitHub avec une attestation de provenance, qui prouve que le fichier a bien été construit depuis le dépôt.

Le dépôt est public, donc il ne contient aucun code réel : les tests utilisent du COBOL synthétique.

## Consequences

Ces absences sont délibérées. Il ne faut pas ajouter de sauvegarde automatique, de dépendance chargée depuis un CDN ni de télémétrie « pour améliorer l'outil ». Si une sauvegarde devient nécessaire, elle passera par un export et un import explicites dans un fichier local.

Un réglage d'affichage ne passe pas non plus par `localStorage`, même s'il ne contient rien de confidentiel. La règle « rien n'est conservé dans le navigateur » reste ainsi vérifiable d'un coup d'œil, et le test des API interdites la contrôle sans exception.

La page n'émet jamais de requête d'elle-même. Seule exception : un clic explicite sur le lien « Version hors-ligne », qui télécharge le fichier de l'application elle-même, sans rien y joindre. Ce lien pointe vers le fichier publié, jamais vers une copie de la page affichée, qui pourrait contenir du code collé.
