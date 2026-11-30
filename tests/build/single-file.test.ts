import { describe, expect, test } from 'vitest';
import { builtHtml, distFiles } from './built-file.ts';

describe('le build produit un fichier HTML unique', () => {
  test('le dossier du build ne contient que ce fichier, servi sous deux noms, et son empreinte', () => {
    expect(distFiles()).toEqual(['index.html', 'netdiff.html', 'netdiff.html.sha256']);
  });

  test('le fichier ne référence aucune ressource externe : scripts, styles et icône sont embarqués', () => {
    const markup = builtHtml().replace(/<(script|style)\b([^>]*)>[\s\S]*?<\/\1>/gi, '<$1$2></$1>');
    const references = [...markup.matchAll(/\b(?:src|href)\s*=\s*["']?([^"'\s>]+)/gi)].map((match) => match[1]);

    expect(references.filter((url) => !url!.startsWith('data:'))).toEqual([]);
  });

  test('l’icône d’onglet est une URL data:, pour que le navigateur ne demande pas favicon.ico', () => {
    expect(builtHtml()).toMatch(/<link rel="icon"[^>]* href="data:image\/svg\+xml,/);
  });
});
