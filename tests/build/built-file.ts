import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Le dossier du build. Les tests de ce dossier supposent un `npm run build` préalable. */
export const DIST = fileURLToPath(new URL('../../dist/', import.meta.url));

/** Les fichiers du build, triés : l'ordre de readdir dépend du système de fichiers. */
export function distFiles(): string[] {
  return readdirSync(DIST).sort();
}

export function builtHtml(): string {
  return readFileSync(join(DIST, 'index.html'), 'utf8');
}

/** Les octets d'un fichier du build, tels que GitHub Pages les servira. */
export function distFile(name: string): Buffer {
  return readFileSync(join(DIST, name));
}
