// Génère la CSP du fichier construit, à partir des empreintes sha256 de son script et de sa feuille
// de styles inlinés, et l'insère en balise <meta> juste après <meta charset>, avant tout script et
// tout style (ADR-0002). Lancé après `vite build` : node scripts/inject-csp.ts dist/index.html

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

export function injectCsp(html: string): string {
  const scripts = bodies(html, 'script');
  const styles = bodies(html, 'style');
  if (scripts.length !== 1 || styles.length !== 1) {
    throw new Error(`Attendu 1 script et 1 style inline, trouvé ${scripts.length} script(s) et ${styles.length} style(s).`);
  }
  const charset = /<meta charset="utf-8"\s*\/?>/i.exec(html);
  if (!charset) throw new Error('Balise meta charset introuvable : la CSP doit la suivre immédiatement.');

  const policy = [
    "default-src 'none'",
    `script-src ${sha256(scripts[0])}`,
    `style-src ${sha256(styles[0])}`,
    'worker-src blob:',
    "connect-src 'none'",
    'img-src data:',
    "base-uri 'none'",
    "form-action 'none'",
    "require-trusted-types-for 'script'",
    'trusted-types svelte-trusted-html default',
  ].join('; ');
  const end = charset.index + charset[0].length;
  return `${html.slice(0, end)}<meta http-equiv="Content-Security-Policy" content="${policy}">${html.slice(end)}`;
}

/** Le contenu exact de chaque balise `tag`, celui que le navigateur hache. */
function bodies(html: string, tag: string): string[] {
  return [...html.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'gi'))].map((match) => match[1]);
}

function sha256(content: string): string {
  return `'sha256-${createHash('sha256').update(content, 'utf8').digest('base64')}'`;
}

if (import.meta.main) {
  const file = process.argv[2] ?? 'dist/index.html';
  writeFileSync(file, injectCsp(readFileSync(file, 'utf8')));
}
