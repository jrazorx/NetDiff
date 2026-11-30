import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { distFile } from './built-file.ts';

describe('le fichier publié', () => {
  test('netdiff.html, le fichier à télécharger, est octet pour octet la page d’accueil index.html', () => {
    expect(distFile('netdiff.html').equals(distFile('index.html'))).toBe(true);
  });

  test('netdiff.html.sha256 donne son empreinte, au format de sha256sum, pour `sha256sum -c`', () => {
    const digest = createHash('sha256').update(distFile('netdiff.html')).digest('hex');

    expect(distFile('netdiff.html.sha256').toString('utf8')).toBe(`${digest}  netdiff.html\n`);
  });
});
