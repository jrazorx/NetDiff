# Application web statique alimentée par copier-coller

NetDiff est une page web statique, hébergée sur GitHub Pages, dans laquelle le relecteur colle les états Avant / Après copiés depuis le comparateur RDz. Le navigateur est le seul outil que toute l'équipe peut utiliser sans rien installer, et copier-coller depuis RDz est un geste que le relecteur fait déjà. Depuis l'ADR-0007, une session peut aussi être remplie par l'import d'un dossier de sources préparé hors de NetDiff : NetDiff ne lit toujours pas RTC lui-même.

## Considered Options

- **Script git ou Python** (les deux sont disponibles sur le poste) : écarté. Il faudrait enregistrer 2n fichiers, puis lire le résultat dans un terminal ou dans un HTML généré. Un `git revert` des change sets intermédiaires part en conflit dès qu'un écart tiers touche des lignes du Work Item. Et les collègues n'ont pas forcément ces outils.
- **Plugin RDz qui lit les change sets directement dans RTC** : écarté. Il supprimerait le copier-coller, mais l'API cliente RTC, le développement Eclipse en Java et le déploiement sur des postes RDz gérés de façon centralisée sont disproportionnés pour le besoin.
