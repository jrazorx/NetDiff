// Le vocabulaire de l'interface, celui du glossaire. Tous les textes de l'application, affichés ou non
// (étapes, infobulles, noms accessibles), sont dans le fichier construit.

import { describe, expect, test } from 'vitest';
import { builtHtml } from './built-file.ts';

describe('le vocabulaire du glossaire', () => {
  test('l’interface dit « change set », jamais « livraison »', () => {
    expect(builtHtml()).toContain('Change set');
    expect(builtHtml()).not.toMatch(/livraison/i);
  });

  test('il n’y a pas de bouton « Avant = Après précédent » : NetDiff déduit seul les change sets connectés', () => {
    expect(builtHtml()).not.toMatch(/Avant\s*=\s*Après/i);
  });
});
