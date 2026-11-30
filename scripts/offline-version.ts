// Publie le fichier construit sous le nom stable que télécharge le lien « Version hors-ligne » :
// netdiff.html, copie octet pour octet de la page d'accueil, et son empreinte netdiff.html.sha256,
// au format de sha256sum pour que `sha256sum -c netdiff.html.sha256` la vérifie (ADR-0002).
// Lancé après l'injection de la CSP : node scripts/offline-version.ts dist

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const NAME = 'netdiff.html';

const dist = process.argv[2] ?? 'dist';
const file = readFileSync(join(dist, 'index.html'));
writeFileSync(join(dist, NAME), file);
writeFileSync(join(dist, `${NAME}.sha256`), `${createHash('sha256').update(file).digest('hex')}  ${NAME}\n`);
