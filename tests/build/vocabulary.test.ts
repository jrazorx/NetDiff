// Le vocabulaire de l'interface, celui du glossaire. Tous les textes de l'application, affichés ou non
// (étapes, infobulles, noms accessibles), sont dans le fichier construit.

import { describe, expect, test } from 'vitest';
import { builtHtml } from './built-file.ts';

describe('le vocabulaire du glossaire', () => {
  test('l’interface dit « change set », jamais « livraison »', () => {
    expect(builtHtml()).toContain('Change set');
    expect(builtHtml()).not.toMatch(/livraison/i);
  });

  test('l’interface dit « Outline », le nom de la vue de RDz, jamais « plan » ni « structure »', () => {
    expect(builtHtml()).toContain('Outline');
    // Sensibles à la casse : l'analyseur lexical connaît les mots EXEC `PLAN` et `OUTLINE`, et le CSS sa propriété `outline`.
    expect(builtHtml()).not.toMatch(/\b[Pp]lans?\b/);
    expect(builtHtml()).not.toMatch(/\b[Ss]tructures?\b/);
  });

  test('il n’y a pas de bouton « Avant = Après précédent » : NetDiff déduit seul les change sets connectés', () => {
    expect(builtHtml()).not.toMatch(/Avant\s*=\s*Après/i);
  });
});
