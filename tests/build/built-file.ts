import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Le dossier du build. Les tests de ce dossier supposent un `npm run build` préalable. */
export const DIST = fileURLToPath(new URL('../../dist/', import.meta.url));

export function distFiles(): string[] {
  return readdirSync(DIST);
}

export function builtHtml(): string {
  return readFileSync(join(DIST, 'index.html'), 'utf8');
}
