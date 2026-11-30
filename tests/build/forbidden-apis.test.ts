import { expect, test } from 'vitest';
import { findForbiddenApis } from '../../scripts/forbidden-apis.ts';
import { builtHtml } from './built-file.ts';

test('le fichier construit, Worker compris, ne contient aucune API d’envoi, de navigation ou de stockage', () => {
  expect(findForbiddenApis(builtHtml())).toEqual([]);
});
