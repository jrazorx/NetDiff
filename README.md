# NetDiff

Le diff net d'un Work Item RTC sur des sources COBOL, calculé dans le navigateur.

Quand les change sets d'un Work Item se sont intercalés avec ceux d'autres Work Items sur la même source, NetDiff reconstitue la base reconstituée et affiche le diff net : le travail du Work Item comme s'il avait été livré en une seule fois. Le vocabulaire est celui du [glossaire](GLOSSARY.md), les décisions sont dans [docs/adr](docs/adr).

**Adresse : <https://jrazorx.github.io/NetDiff/>**

Le code collé ne quitte pas le navigateur et n'y reste pas : la page est un fichier HTML unique, sans aucune requête réseau (une CSP stricte l'interdit) et sans aucun stockage ([ADR-0002](docs/adr/0002-confidentialite-aucun-flux-reseau-aucune-persistance.md)).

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
npm test             # le moteur du diff net et son analyseur lexical COBOL
npm run build        # dist/ : index.html, netdiff.html, netdiff.html.sha256
npm run test:build   # le fichier construit (fichier unique, CSP, aucune API d'envoi) et les workflows
npm run test:e2e     # parcours Playwright dans Edge et Chrome
npm run test:oracle  # hors CI : le diff ligne à ligne comparé à git diff --histogram (git 2.54 ou ultérieur)
```

## Licence

[MIT](LICENSE)
