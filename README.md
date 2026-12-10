# NetDiff

Le diff net d'un Work Item RTC sur des sources COBOL, calculé dans le navigateur.

Quand les change sets d'un Work Item se sont intercalés avec ceux d'autres Work Items sur la même source, NetDiff reconstitue la base reconstituée et affiche le diff net : le travail du Work Item comme s'il avait été livré en une seule fois. Le vocabulaire est celui du [glossaire](GLOSSARY.md), les décisions sont dans [docs/adr](docs/adr).

**Adresse : <https://jrazorx.github.io/NetDiff/>**

Le code collé ne quitte pas le navigateur et n'y reste pas : la page est un fichier HTML unique, sans aucune requête réseau (une CSP stricte l'interdit) et sans aucun stockage ([ADR-0002](docs/adr/0002-confidentialite-aucun-flux-reseau-aucune-persistance.md)).

## Importer un dossier

Plutôt que de coller chaque état, le bouton « Importer un dossier… », sous la liste des sources, lit un dossier local. Le navigateur le lit sur le poste, sans rien envoyer : Chrome et Edge font confirmer un « téléversement » à la sélection du dossier, mais rien ne quitte la page. Le même dossier, glissé depuis l'Explorateur et déposé n'importe où sur la page, ou sur une zone de collage, donne le même import, sans cette question. Sur la version hors-ligne, un navigateur qui retire File System Access, comme Brave, ne lit pas un dossier déposé : NetDiff renvoie alors au bouton. Le format est celui de NetDiff ([ADR-0007](docs/adr/0007-import-d-un-dossier-de-sources-numerotees.md)) : un outil d'export, ou une personne à la main, peut le produire.

```
<dossier choisi ou déposé>
├── PGMTST1/
│   ├── 1-avant.cbl
│   ├── 2-apres.cbl
│   ├── 3-avant.cbl      (un écart tiers sépare le change set 1 du change set 2)
│   └── 4-apres.cbl
├── CPYTST1/
│   ├── 1-avant.cpy
│   └── 2-apres.cpy
├── CPYTST2/
│   └── 1-apres.cpy      (source créée : Avant 1 vide)
└── PGMTST2/
    └── 1-avant.cbl      (source supprimée : Après vide)
```

- Chaque sous-dossier direct du dossier choisi ou déposé est une source, qui prend son nom, en majuscules. Le nom de ce dossier lui-même ne compte pas.
- Les états d'une source sont ses fichiers `<n>-avant.<ext>` et `<n>-apres.<ext>`, numérotés dans l'ordre de sa chaîne, de 1 à 999. Le numéro se lit comme un nombre (`10-avant` vient après `9-apres`, `007-avant` est l'état 7), l'extension et la casse sont libres. Un numéro hors de 1 à 999, une date par exemple, met le nom hors format.
- Un Avant suivi de l'Après du numéro suivant forme un change set. L'Avant d'un change set peut différer de l'Après du précédent : c'est l'écart tiers.
- Un Après seul, en tête de chaîne, est une source créée par le Work Item : son Avant 1 est vide. Un Avant seul, en fin de chaîne, est une source supprimée : son Après est vide, et le diff net montre toutes les lignes de la base reconstituée comme supprimées.
- Un trou dans la numérotation, au milieu de la chaîne ou avant le premier fichier (elle commence à 1), est un état manquant : il prend le côté qui suit celui de l'état précédent (un Après après un Avant, un Avant après un Après, un Avant pour le numéro 1), puis forme sa paire comme les autres. La source s'ouvre sur la note de chaîne incomplète, son diff net s'arrête au dernier change set complet, et l'état manquant se colle depuis la frise.
- Les fichiers se lisent en UTF-8 strict, un BOM en tête accepté. Un fichier qui n'est pas de l'UTF-8 valide n'est pas importé : son état reste à coller, comme un état manquant, et le résumé de l'import le nomme. Un fichier de 0 octet est un état vide, et des fins de ligne CRLF donnent le même diff net que LF.

L'import remplace toute la session : les sources se rangent par ordre alphabétique, sans tenir compte de la casse, la première s'affiche et toutes sont à l'étape « Diff net ». Chaque état affiche le nom de son fichier.

Si du texte est déjà collé, une confirmation précède la lecture du dossier. Une fois la session remplacée, un résumé, sous la liste des sources, donne le nombre de sources et de change sets importés, et nomme chaque état manquant par source et par numéro ; son « Annuler » rétablit la session d'avant l'import, tant qu'elle n'a pas été modifiée.

Un dossier un peu sale s'importe quand même : les fichiers hors format (autres noms, numéros hors de 1 à 999, fichiers dans des dossiers plus profonds ou à la racine du dossier choisi) sont ignorés, et le résumé en donne le nombre. Un sous-dossier sans état est écarté, comme le second, par ordre alphabétique, de deux sous-dossiers dont les noms ne diffèrent que par la casse ; le résumé les nomme. Un dossier qui ne donne aucune source, celui qui contient le dossier des sources par exemple, est refusé sans toucher à la session ni demander de confirmation, avec un message qui rappelle la disposition attendue.

NetDiff ne sait que ce que disent les noms de fichiers : une paire absente du dossier se lit comme un écart tiers, et son travail n'apparaît pas dans le diff net ; un Après que l'outil d'export n'a pas pu lire, en fin de chaîne, se lit comme une suppression de la source ; une suppression suivie d'une recréation se lit comme une seule paire. L'ADR-0007 décrit les limites du format.

## Version hors-ligne

Le lien « Version hors-ligne » de l'application télécharge `netdiff.html`, le fichier même que sert GitHub Pages, jamais une copie de la page affichée. Ouvert par un double-clic, il fonctionne à l'identique, réseau coupé.

Chaque version est aussi publiée en asset d'une [Release](https://github.com/jrazorx/NetDiff/releases), avec son empreinte.

## Vérifier le fichier téléchargé

Deux vérifications, complémentaires :

- **L'empreinte sha256** prouve que le fichier est intact, identique à celui publié. Elle est publiée au même endroit que le fichier : elle ne dit pas d'où il vient.
- **L'attestation de provenance** prouve que le fichier a été construit depuis ce dépôt public, par son workflow de CI, à partir d'un commit précis. Elle est signée par l'instance publique de [Sigstore](https://www.sigstore.dev/) et enregistrée par GitHub.

### Empreinte sha256

Récupérez `netdiff.html.sha256` à côté du fichier : <https://jrazorx.github.io/NetDiff/netdiff.html.sha256>, ou dans les assets de la Release. Placez-le dans le même dossier que `netdiff.html` (renommez le fichier s'il a été téléchargé sous un autre nom), puis, dans ce dossier :

Windows (PowerShell) :

```powershell
(Get-FileHash .\netdiff.html).Hash -eq (Get-Content .\netdiff.html.sha256).Split(' ')[0]
```

La commande affiche `True` si le fichier est intact, `False` sinon.

Linux : `sha256sum -c netdiff.html.sha256`, qui affiche `netdiff.html: OK`. macOS : `shasum -a 256 -c netdiff.html.sha256`.

### Attestation de provenance

Avec la [CLI GitHub](https://cli.github.com/) (`gh`), connectée à un compte GitHub :

```sh
gh attestation verify netdiff.html -R jrazorx/NetDiff
```

La commande affiche `✓ Verification succeeded!`, puis le dépôt, le workflow et la référence git (branche ou tag) qui ont construit le fichier. Elle échoue si le fichier a été modifié, ou s'il n'a pas été construit par ce dépôt.

Pour exiger en plus le workflow de CI et une version précise (ici `v1.0.0`) :

```sh
gh attestation verify netdiff.html -R jrazorx/NetDiff \
  --signer-workflow jrazorx/NetDiff/.github/workflows/ci.yml \
  --source-ref refs/tags/v1.0.0
```

Les attestations sont aussi consultables sans outil, sur <https://github.com/jrazorx/NetDiff/attestations>.

## Publication

La CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) vérifie les types et Svelte, lance les tests, construit le fichier et génère sa CSP, teste le fichier construit, puis le pilote dans Edge et Chrome. Elle publie ensuite ce même fichier, avec une attestation de provenance de `netdiff.html` :

- à chaque push sur `main`, sur GitHub Pages : la page d'accueil, `netdiff.html` et `netdiff.html.sha256`, octet pour octet identiques ;
- à chaque tag de version `v*`, dans une Release GitHub, avec `netdiff.html` et `netdiff.html.sha256` en assets.

À chaque exécution, pull request comprise, le fichier testé est aussi gardé 7 jours en artefact `netdiff`, sur la page de l'exécution dans l'onglet Actions. Il n'a pas d'attestation : il sert à une recette avant la fusion.

Publier une version :

```sh
git tag -a v1.0.0 -m "NetDiff 1.0.0"
git push origin v1.0.0
```

## Développement

Node.js 24 ou ultérieur.

```sh
npm ci
npm run dev          # serveur de développement
npm run check        # types et Svelte, bloquant sur les avertissements
npm test             # le moteur du diff net, son analyseur lexical COBOL et la lecture des noms d'un dossier importé
npm run build        # dist/ : index.html, netdiff.html, netdiff.html.sha256
npm run test:build   # le fichier construit (fichier unique, CSP, aucune API d'envoi) et les workflows
npm run test:e2e     # parcours Playwright dans Edge et Chrome
npm run test:oracle  # hors CI : le diff ligne à ligne comparé à git diff --histogram (git 2.54 ou ultérieur)
```

## Licence

[MIT](LICENSE)
