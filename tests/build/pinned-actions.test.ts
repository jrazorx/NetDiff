// Les workflows tels qu'ils sont livrés : chaque action est épinglée par l'identifiant complet de son
// commit, seule référence immuable, avec sa version en commentaire pour la relecture (spec, « Déploiement »).

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const WORKFLOWS = fileURLToPath(new URL('../../.github/workflows/', import.meta.url));

const PINNED = /^[\w.-]+\/[\w./-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/;

function actions(): string[] {
  return readdirSync(WORKFLOWS)
    .filter((name) => /\.ya?ml$/.test(name))
    .flatMap((name) => [...readFileSync(join(WORKFLOWS, name), 'utf8').matchAll(/^\s*(?:-\s+)?uses:\s*(.+?)\s*$/gm)])
    .map((match) => match[1]!);
}

test('chaque action des workflows est épinglée par l’identifiant de son commit, sa version en commentaire', () => {
  expect(actions().length).toBeGreaterThan(0);
  expect(actions().filter((action) => !PINNED.test(action))).toEqual([]);
});
