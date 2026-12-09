// La lecture des noms d'un dossier importé (spec #34, « Un module de lecture des noms » ; ADR-0007) : la liste
// des chemins relatifs de ses fichiers, sans le nom du dossier lui-même, donne les sources et la chaîne de
// chacune. Aucun texte n'est lu : le test ne donne que des chemins. Noms de sources fictifs (ADR-0002).

import { fc, test as propertyTest } from '@fast-check/vitest';
import { describe, expect, test } from 'vitest';
import { planImport, type ImportPlan, type PlannedState } from '../../src/folder-import/import-plan.ts';

/** Un dossier de sources aux chaînes complètes : pour chaque source, son nom et ses fichiers, dans l'ordre de sa chaîne. */
const folderOfCompleteChains = fc
  .uniqueArray(
    fc.record({
      folder: fc.constantFrom('PGMTST1', 'PGMTST2', 'PGMTST10', 'CPYTST1', 'cpytst2', 'PgmTst3'),
      changeSets: fc.integer({ min: 1, max: 4 }),
      extension: fc.constantFrom('cbl', 'cpy', 'copy', 'CBL'),
      upper: fc.boolean(),
    }),
    { minLength: 1, maxLength: 5, selector: ({ folder }) => folder.toUpperCase() },
  )
  .map((sources) =>
    sources.map(({ folder, changeSets, extension, upper }) => {
      const side = (word: string) => (upper ? word.toUpperCase() : word);
      const files = Array.from({ length: changeSets }, (_, c) => [`${2 * c + 1}-${side('avant')}.${extension}`, `${2 * c + 2}-${side('apres')}.${extension}`]);
      return { folder, files: files.flat() };
    }),
  );

/** Un état du plan, en clair : le nom de son fichier, ou « vide ». */
function shown(state: PlannedState): string {
  return state.kind === 'empty' ? 'vide' : state.name;
}

/** Les sources du plan, chacune avec sa chaîne en clair : `{ PGMTST1: ['1-avant.cbl → 2-apres.cbl'] }`. */
function chains(plan: ImportPlan): Record<string, string[]> {
  return Object.fromEntries(
    plan.sources.map(({ name, changeSets }) => [name, changeSets.map(({ before, after }) => `${shown(before)} → ${shown(after)}`)]),
  );
}

describe('un Avant suivi de l’Après du numéro suivant forme un change set', () => {
  test('un sous-dossier est une source, et sa paire 1-avant, 2-apres son change set 1', () => {
    const plan = planImport(['PGMTST1/1-avant.cbl', 'PGMTST1/2-apres.cbl']);

    expect(chains(plan)).toEqual({ PGMTST1: ['1-avant.cbl → 2-apres.cbl'] });
  });

  test('deux change sets séparés par un écart tiers se suivent dans la chaîne', () => {
    const plan = planImport(['PGMTST1/1-avant.cbl', 'PGMTST1/2-apres.cbl', 'PGMTST1/3-avant.cbl', 'PGMTST1/4-apres.cbl']);

    expect(chains(plan)).toEqual({ PGMTST1: ['1-avant.cbl → 2-apres.cbl', '3-avant.cbl → 4-apres.cbl'] });
  });

  test('le numéro est lu comme un nombre : 10-apres vient après 9-avant, même énuméré dans l’ordre alphabétique', () => {
    // L'ordre alphabétique des noms, celui où un explorateur les énumère souvent.
    const names = ['1-avant', '10-apres', '11-avant', '12-apres', '2-apres', '3-avant', '4-apres', '5-avant', '6-apres', '7-avant', '8-apres', '9-avant'];

    const plan = planImport(names.map((name) => `PGMTST1/${name}.cbl`));

    expect(chains(plan).PGMTST1).toEqual([
      '1-avant.cbl → 2-apres.cbl',
      '3-avant.cbl → 4-apres.cbl',
      '5-avant.cbl → 6-apres.cbl',
      '7-avant.cbl → 8-apres.cbl',
      '9-avant.cbl → 10-apres.cbl',
      '11-avant.cbl → 12-apres.cbl',
    ]);
  });

  test('la casse et l’extension sont libres, et le nom du fichier est gardé tel quel', () => {
    const plan = planImport(['CPYTST1/1-AVANT.CPY', 'CPYTST1/2-Apres.copy', 'CPYTST1/3-avant.txt', 'CPYTST1/4-APRES.cbl']);

    expect(chains(plan)).toEqual({ CPYTST1: ['1-AVANT.CPY → 2-Apres.copy', '3-avant.txt → 4-APRES.cbl'] });
  });
});

describe('un état seul : une source créée ou supprimée par le Work Item', () => {
  test('un Après seul en tête de chaîne est une source créée : son Avant 1 est vide', () => {
    const plan = planImport(['CPYTST1/1-apres.cpy']);

    expect(chains(plan)).toEqual({ CPYTST1: ['vide → 1-apres.cpy'] });
  });

  test('un Avant seul en fin de chaîne est une source supprimée : son Après est vide', () => {
    const plan = planImport(['PGMTST2/1-avant.cbl']);

    expect(chains(plan)).toEqual({ PGMTST2: ['1-avant.cbl → vide'] });
  });

  test('une source supprimée après un écart tiers : son dernier Avant, seul, a un Après vide', () => {
    const plan = planImport(['PGMTST2/1-avant.cbl', 'PGMTST2/2-apres.cbl', 'PGMTST2/3-avant.cbl']);

    expect(chains(plan)).toEqual({ PGMTST2: ['1-avant.cbl → 2-apres.cbl', '3-avant.cbl → vide'] });
  });

  test('une source créée, puis modifiée après un écart tiers', () => {
    const plan = planImport(['CPYTST1/1-apres.cpy', 'CPYTST1/2-avant.cpy', 'CPYTST1/3-apres.cpy']);

    expect(chains(plan)).toEqual({ CPYTST1: ['vide → 1-apres.cpy', '2-avant.cpy → 3-apres.cpy'] });
  });

  test('limite (ADR-0007) : une suppression suivie d’une recréation se lit comme une seule paire', () => {
    // Le change set 2 supprime la source (3-avant.cbl, sans Après) et le change set 3 la recrée
    // (4-apres.cbl, sans Avant) : les noms ne le disent pas, et les deux états forment un seul change set.
    const plan = planImport(['PGMTST1/1-avant.cbl', 'PGMTST1/2-apres.cbl', 'PGMTST1/3-avant.cbl', 'PGMTST1/4-apres.cbl']);

    expect(chains(plan)).toEqual({ PGMTST1: ['1-avant.cbl → 2-apres.cbl', '3-avant.cbl → 4-apres.cbl'] });
  });
});

describe('chaque sous-dossier est une source', () => {
  test('les sources sont rangées par ordre alphabétique sans tenir compte de la casse, chacune au nom de son dossier en majuscules', () => {
    const plan = planImport([
      'pgmtst2/1-avant.cbl',
      'pgmtst2/2-apres.cbl',
      'PGMTST1/1-avant.cbl',
      'PGMTST1/2-apres.cbl',
      'CpyTst1/1-avant.cpy',
      'CpyTst1/2-apres.cpy',
      'Pgmtst10/1-avant.cbl',
      'Pgmtst10/2-apres.cbl',
    ]);

    expect(plan.sources.map(({ name }) => name)).toEqual(['CPYTST1', 'PGMTST1', 'PGMTST10', 'PGMTST2']);
    expect(plan.sources[0]!.changeSets[0]!.before).toMatchObject({ path: 'CpyTst1/1-avant.cpy' });
  });
});

describe('l’ordre dans lequel le navigateur énumère les fichiers ne change rien', () => {
  propertyTest.prop([folderOfCompleteChains.chain((folder) => fc.tuple(fc.constant(folder), fc.shuffledSubarray(paths(folder), { minLength: paths(folder).length })))])(
    'mélanger la liste des chemins ne change pas le plan, qui garde chaque fichier à sa place dans la chaîne',
    ([folder, shuffled]) => {
      const plan = planImport(shuffled);

      expect(plan).toEqual(planImport(paths(folder)));
      for (const { folder: name, files } of folder) {
        const pairs = files.flatMap((file, index) => (index % 2 === 0 ? [`${file} → ${files[index + 1]}`] : []));
        expect(chains(plan)[name.toUpperCase()]).toEqual(pairs);
      }
    },
  );
});

/** Les chemins relatifs des fichiers d'un dossier, source après source. */
function paths(folder: readonly { readonly folder: string; readonly files: readonly string[] }[]): string[] {
  return folder.flatMap(({ folder: name, files }) => files.map((file) => `${name}/${file}`));
}

describe('un dossier quelconque', () => {
  /** Un chemin de dossier un peu sale : états complets ou seuls, autres noms, fichiers à la racine, dossiers plus profonds. */
  const anyPath = fc
    .tuple(
      fc.array(fc.constantFrom('PGMTST1', 'pgmtst1', 'CPYTST1', 'DOC', 'sous'), { maxLength: 3 }),
      fc.oneof(
        fc.tuple(fc.integer({ min: 0, max: 12 }), fc.constantFrom('avant', 'apres', 'AVANT', 'Apres'), fc.constantFrom('cbl', 'cpy', 'txt')).map(([n, side, ext]) => `${n}-${side}.${ext}`),
        fc.constantFrom('lisez-moi.txt', 'avant.cbl', '1-avant', '1-milieu.cbl', '.cache'),
      ),
    )
    .map(([folders, file]) => [...folders, file].join('/'));

  propertyTest.prop([fc.array(anyPath, { maxLength: 30 })])('chaque source du plan a au moins un change set', (paths) => {
    for (const source of planImport(paths).sources) expect(source.changeSets.length, source.name).toBeGreaterThan(0);
  });

  /** Le chemin d'un état quelconque, dans l'un de deux sous-dossiers : paires, états seuls, numéros en double. */
  const anyState = fc
    .tuple(fc.constantFrom('PGMTST1', 'CPYTST1'), fc.integer({ min: 1, max: 5 }), fc.constantFrom('avant', 'apres', 'AVANT'), fc.constantFrom('cbl', 'txt'))
    .map(([folder, n, side, ext]) => `${folder}/${n}-${side}.${ext}`);

  propertyTest.prop([fc.array(anyState, { maxLength: 12 }).chain((paths) => fc.tuple(fc.constant(paths), fc.shuffledSubarray(paths, { minLength: paths.length })))])(
    'mélanger la liste des chemins ne change pas le plan, états seuls et numéros en double compris',
    ([paths, shuffled]) => {
      expect(planImport(shuffled)).toEqual(planImport(paths));
    },
  );
});
