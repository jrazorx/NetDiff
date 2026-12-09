// L'import d'un dossier de sources numérotées par le bouton « Importer un dossier… » (spec #34 ; ADR-0007) :
// chaque sous-dossier est une source, à son nom en majuscules, et chaque Avant suivi de l'Après du numéro
// suivant un change set de sa chaîne. Les dossiers sont écrits par le test dans un dossier temporaire, puis
// choisis dans le sélecteur de dossier ; la fixture `guard` vérifie qu'aucun fichier ne quitte la page.
// COBOL synthétique uniquement (ADR-0002) : programmes et copys fictifs.

import { PGM0_LINES, text } from '../cobol/pgm0.ts';
import { lowContrastTexts } from './contrast.ts';
import { expect, test } from './fixtures.ts';

const B = '           ';

/** Un programme fictif : PGM0, ou les lignes données, précédées de son IDENTIFICATION DIVISION. */
function program(name: string, lines: readonly string[] = PGM0_LINES): string {
  return text(['       IDENTIFICATION DIVISION.', `       PROGRAM-ID. ${name}.`, ...lines]);
}

/** PGM0 dont `ADD 1 TO WS-CPT` devient `ADD 2 TO WS-CPT`. */
const ADD_2 = PGM0_LINES.map((line) => line.replace('ADD 1 TO WS-CPT', 'ADD 2 TO WS-CPT'));

/** Une copy fictive, dont le nom détecté est CPYTST1, et la même avec une zone de plus. */
const COPY_LINES = ['      * COPY FICTIVE : ENREGISTREMENT CLIENT', '       01  CPYTST1-ENREG.', '           05  CPYTST1-CODE      PIC X(4).'];
const COPY = text(COPY_LINES);
const COPY_WITH_DATE = text([...COPY_LINES, '           05  CPYTST1-DATE      PIC X(8).']);

/**
 * Une chaîne de deux change sets séparés par un écart tiers, qui fait un chevauchement : le change set 1
 * ajoute `MOVE ZERO TO WS-TOTAL`, qu'un tiers réécrit en `INITIALIZE WS-TOTAL` ; le change set 2 change
 * `ADD 1` en `ADD 2`.
 */
const WITH_TOTAL = [...PGM0_LINES.slice(0, 10), `${B}MOVE ZERO TO WS-TOTAL`, ...PGM0_LINES.slice(10)];
const REWRITTEN = WITH_TOTAL.map((line) => line.replace('MOVE ZERO TO WS-TOTAL', 'INITIALIZE WS-TOTAL'));
const THIRD_PARTY_GAP_CHAIN = [
  { before: program('PGMTST1'), after: program('PGMTST1', WITH_TOTAL) },
  { before: program('PGMTST1', REWRITTEN), after: program('PGMTST1', REWRITTEN.map((line) => line.replace('ADD 1', 'ADD 2'))) },
] as const;

/** Les états de la chaîne d'une source, au format du dossier : `1-avant.cbl`, `2-apres.cbl`, `3-avant.cbl`… */
function stateFiles(source: string, chain: readonly { readonly before: string; readonly after: string }[]): Record<string, string> {
  return Object.fromEntries(
    chain.flatMap(({ before, after }, index) => [
      [`${source}/${2 * index + 1}-avant.cbl`, before],
      [`${source}/${2 * index + 2}-apres.cbl`, after],
    ]),
  );
}

test('le bouton « Importer un dossier… » est sous la liste, à côté de « + Source », et ouvre le sélecteur de dossier au clavier', async ({ app, page }) => {
  await app.open();
  const add = app.sources.getByRole('button', { name: 'Ajouter une source' });
  const [row, addBox, box] = await Promise.all([app.sourceRow('Nouvelle source'), add, app.importButton].map(async (element) => (await element.boundingBox())!));

  expect(box.y, 'sous la liste').toBeGreaterThanOrEqual(row!.y + row!.height);
  expect(box.x, 'à droite de « + Source »').toBeGreaterThan(addBox!.x + addBox!.width);
  expect(Math.abs(box.y + box.height / 2 - (addBox!.y + addBox!.height / 2)), 'sur la même rangée').toBeLessThanOrEqual(1);

  // Tab passe de « + Source » au bouton, et Entrée ouvre le sélecteur de dossier.
  await add.focus();
  await page.keyboard.press('Tab');
  await expect(app.importButton).toBeFocused();
  const chooser = page.waitForEvent('filechooser');
  await page.keyboard.press('Enter');
  await chooser;
});

for (const theme of ['dark', 'light'] as const) {
  test(`le bouton « Importer un dossier… » se lit en thème ${theme === 'dark' ? 'sombre' : 'clair'}, au repos et survolé`, async ({ app, page }) => {
    await app.open();
    await app.useTheme(theme);
    const sources = 'nav[aria-label="Sources"]';

    expect(await lowContrastTexts(page, { root: sources })).toEqual([]);
    await app.importButton.hover();
    expect(await lowContrastTexts(page, { root: sources })).toEqual([]);
  });
}

test('un dossier de plusieurs sources : chacune au nom de son dossier en majuscules, dans l’ordre alphabétique sans tenir compte de la casse ; la première affichée, toutes à l’étape « Diff net »', async ({
  app,
}) => {
  await app.open();

  await app.importFolder({
    'pgmtst2/1-avant.cbl': program('PGMTST2'),
    'pgmtst2/2-apres.cbl': program('PGMTST2', ADD_2),
    'PGMTST1/1-avant.cbl': program('PGMTST1'),
    'PGMTST1/2-apres.cbl': program('PGMTST1', ADD_2),
    'CpyTst1/1-avant.cpy': COPY,
    'CpyTst1/2-apres.cpy': COPY_WITH_DATE,
  });

  const rows = app.sources.getByRole('listitem');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText('CPYTST1');
  await expect(rows.nth(1)).toContainText('PGMTST1');
  await expect(rows.nth(2)).toContainText('PGMTST2');
  // La liste montre le +x −y et les chevauchements de chacune, dès l'import.
  await expect(app.sourceRow('CPYTST1')).toHaveAccessibleName('CPYTST1, +1 −0, 0 chevauchement');
  await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName('PGMTST1, +1 −1, 0 chevauchement');
  await expect(app.sourceRow('PGMTST2')).toHaveAccessibleName('PGMTST2, +1 −1, 0 chevauchement');

  // La première source est affichée, à l'étape « Diff net », avec son diff net.
  await expect(app.sourceRow('CPYTST1')).toHaveAttribute('aria-current', 'true');
  await expect(app.sourceName).toHaveValue('CPYTST1');
  await expect(app.netDiffStep).toHaveAttribute('aria-current', 'step');
  await expect(app.line('05 CPYTST1-DATE PIC X(8).')).toBeVisible();
  // Les autres aussi sont à l'étape « Diff net ».
  for (const name of ['PGMTST1', 'PGMTST2']) {
    await app.sourceRow(name).click();
    await expect(app.sourceName).toHaveValue(name);
    await expect(app.netDiffStep).toHaveAttribute('aria-current', 'step');
    await expect(app.line('ADD 2 TO WS-CPT')).toBeVisible();
  }
});

test('deux change sets séparés par un écart tiers : la chaîne attendue, chaque état au nom de son fichier, et le même diff net que les quatre textes collés', async ({
  app,
  page,
}) => {
  await app.open();

  await app.importFolder(stateFiles('PGMTST1', THIRD_PARTY_GAP_CHAIN));

  // La chaîne : deux change sets, l'écart tiers entre eux, chaque état au nom de son fichier.
  await expect(app.timeline.getByText(/^Change set \d+$/)).toHaveText(['Change set 1', 'Change set 2']);
  await expect(app.gap(1)).toHaveText('+1 / −1');
  for (const [n, side, file] of [
    [1, 'Avant', '1-avant.cbl'],
    [1, 'Après', '2-apres.cbl'],
    [2, 'Avant', '3-avant.cbl'],
    [2, 'Après', '4-apres.cbl'],
  ] as const) {
    await expect(app.state(n, side)).toHaveAccessibleName(`Change set ${n} — ${side}, ${file}`);
    await expect(app.state(n, side)).toContainText(file);
  }
  // L'étape d'un état le dit aussi, dans son étiquette.
  await app.state(2, 'Avant').click();
  await expect(app.input.getByText(/^PGMTST1 — 26 lignes — importé de 3-avant\.cbl ✓$/)).toBeVisible();
  await app.netDiffStep.click();
  await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName('PGMTST1, +1 −1, 1 chevauchement');
  await expect(app.line('ADD 2 TO WS-CPT')).toBeVisible();
  const imported = await app.diff.getByRole('group', { name: /^Différence \d+ \// }).allTextContents();

  // Les quatre mêmes textes, collés dans une nouvelle source, donnent le même diff net.
  await app.addSource();
  await app.pasteChain(THIRD_PARTY_GAP_CHAIN);
  const pasted = app.sources.getByRole('listitem').nth(1).getByRole('button', { name: /^PGMTST1,/ });
  await expect(pasted).toHaveAttribute('aria-current', 'true');
  await expect(pasted).toHaveAccessibleName('PGMTST1, +1 −1, 1 chevauchement');
  await page.mouse.move(0, 0);
  await expect(app.diff.getByRole('group', { name: /^Différence \d+ \// })).toHaveText(imported);
});

test('un Après seul en tête de chaîne est une source créée : son Avant 1 est vide, « Vide — source créée par le Work Item », et son diff net est un ajout complet', async ({
  app,
}) => {
  await app.open();

  await app.importFolder({ 'CPYTST1/1-apres.cpy': COPY });

  await expect(app.sourceRow('CPYTST1')).toHaveAccessibleName('CPYTST1, +3 −0, 0 chevauchement');
  await expect(app.diff.getByRole('group', { name: /^Différence / })).toHaveAccessibleName(/^Différence 1 \/ 1 — ajout/);
  await expect(app.state(1, 'Avant')).toHaveAccessibleName('Change set 1 — Avant, vide');
  await expect(app.state(1, 'Après')).toHaveAccessibleName('Change set 1 — Après, 1-apres.cpy');
  // L'étiquette de l'état vide, sans « voir » : il n'y a rien à voir.
  await app.state(1, 'Avant').click();
  await expect(app.input.getByText(/^Vide — source créée par le Work Item ✓$/)).toBeVisible();
  await expect(app.input.getByRole('button', { name: 'voir', exact: true })).toHaveCount(0);
  await app.state(1, 'Après').click();
  await expect(app.input.getByRole('button', { name: 'voir', exact: true })).toBeVisible();
});

test('un Avant seul en fin de chaîne est une source supprimée : son Après est vide, « Vide — source supprimée par le Work Item », et son diff net supprime toute la base reconstituée', async ({
  app,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await app.open();
  // PGMTST2 : le change set 1 change `ADD 1` en `ADD 2`, un tiers ajoute ensuite une ligne, puis le change
  // set 2 supprime la source.
  const thirdParty = [...ADD_2, `${B}DISPLAY WS-TIERS`];

  await app.importFolder({
    'PGMTST1/1-avant.cbl': program('PGMTST1'),
    'PGMTST2/1-avant.cbl': program('PGMTST2'),
    'PGMTST2/2-apres.cbl': program('PGMTST2', ADD_2),
    'PGMTST2/3-avant.cbl': program('PGMTST2', thirdParty),
  });

  // Une suppression seule : toute la source est supprimée, et la liste dit +0 −y.
  await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName('PGMTST1, +0 −25, 0 chevauchement');
  await expect(app.diff.getByRole('group', { name: /^Différence / })).toHaveAccessibleName(/^Différence 1 \/ 1 — suppression/);
  await expect(app.state(1, 'Avant')).toHaveAccessibleName('Change set 1 — Avant, 1-avant.cbl');
  await expect(app.state(1, 'Après')).toHaveAccessibleName('Change set 1 — Après, vide');
  await app.state(1, 'Après').click();
  await expect(app.input.getByText(/^Vide — source supprimée par le Work Item ✓$/)).toBeVisible();
  await expect(app.input.getByRole('button', { name: 'voir', exact: true })).toHaveCount(0);

  // Une suppression après un écart tiers : la base reconstituée, sans le travail du change set 1 et avec la
  // ligne du tiers, que le Work Item supprime aussi (un chevauchement), est supprimée tout entière.
  await expect(app.sourceRow('PGMTST2')).toHaveAccessibleName('PGMTST2, +0 −26, 1 chevauchement');
  await app.sourceRow('PGMTST2').click();
  await expect(app.state(2, 'Après')).toHaveAccessibleName('Change set 2 — Après, vide');
  await app.copyUnified.click();
  await expect(app.status).toHaveText('Diff net copié en diff unifié (texte brut).');
  const base = program('PGMTST2', [...PGM0_LINES, `${B}DISPLAY WS-TIERS`]).trimEnd().split('\n');
  expect(await app.clipboard()).toBe(text(['--- base reconstituée', '+++ Après', '@@ -1,26 +0,0 @@', ...base.map((line) => `-${line}`)]));
});

test('un fichier de 0 octet est un état vide ; un fichier en CRLF donne le même diff net que le même texte en LF', async ({ app }) => {
  await app.open();
  const crlf = (lf: string) => lf.replaceAll('\n', '\r\n');

  await app.importFolder({
    'PGMTST1/1-avant.cbl': '',
    'PGMTST1/2-apres.cbl': program('PGMTST1'),
    'PGMTST2/1-avant.cbl': program('PGMTST2'),
    'PGMTST2/2-apres.cbl': program('PGMTST2', ADD_2),
    'PGMTST3/1-avant.cbl': crlf(program('PGMTST3')),
    'PGMTST3/2-apres.cbl': crlf(program('PGMTST3', ADD_2)),
  });

  // L'Avant vide : un état rempli, de 0 ligne, et un diff net tout en ajouts.
  await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName('PGMTST1, +25 −0, 0 chevauchement');
  await expect(app.state(1, 'Avant')).toHaveAccessibleName('Change set 1 — Avant, 1-avant.cbl');
  await app.state(1, 'Avant').click();
  await expect(app.input.getByText(/^PGMTST1 — 0 ligne — importé de 1-avant\.cbl ✓$/)).toBeVisible();

  // Le même texte en CRLF et en LF : le même diff net.
  await expect(app.sourceRow('PGMTST2')).toHaveAccessibleName('PGMTST2, +1 −1, 0 chevauchement');
  await expect(app.sourceRow('PGMTST3')).toHaveAccessibleName('PGMTST3, +1 −1, 0 chevauchement');
  await app.sourceRow('PGMTST2').click();
  await expect(app.line('ADD 2 TO WS-CPT')).toBeVisible();
  const lf = await app.diff.getByRole('group', { name: /^Différence \d+ \// }).allTextContents();
  expect(lf.length).toBeGreaterThan(0);
  await app.sourceRow('PGMTST3').click();
  await expect(app.sourceName).toHaveValue('PGMTST3');
  await expect(app.diff.getByRole('group', { name: /^Différence \d+ \// })).toHaveText(lf);
});

test('la session n’est remplacée qu’une fois tous les fichiers lus, et un calcul parti de l’ancienne session ne touche pas la nouvelle', async ({
  app,
  page,
}) => {
  await app.open();
  // L'ancienne session : une source de 30 000 lignes, dont le calcul part au collage de son Après, qui ne
  // change que sa première ligne.
  await app.pasteRepeated(app.zone, '      * PGMVIEUX VERSION 1', `${B}ADD 1 TO WS-VIEUX`, 30_000);
  await app.pasteRepeated(app.zone, '      * PGMVIEUX VERSION 2', `${B}ADD 1 TO WS-VIEUX`, 30_000);
  // Chaque état de la liste des sources, à chacune de ses modifications : le nom de chaque ligne.
  await page.evaluate(() => {
    const list = document.querySelector('nav[aria-label="Sources"] ul')!;
    const seen: string[][] = [];
    Object.assign(window, { listedSources: seen });
    new MutationObserver(() => seen.push([...list.querySelectorAll('li')].map((row) => row.querySelector('button')!.getAttribute('aria-label')!.split(',')[0]!))).observe(
      list,
      { childList: true, subtree: true, attributes: true },
    );
  });

  // Du texte est collé : l'import passe par la confirmation.
  await app.importFolder(
    {
      'PGMTST2/1-avant.cbl': program('PGMTST2'),
      'PGMTST2/2-apres.cbl': program('PGMTST2', ADD_2),
      'PGMTST1/1-avant.cbl': program('PGMTST1'),
      'PGMTST1/2-apres.cbl': program('PGMTST1', ADD_2),
      'CPYTST1/1-avant.cpy': COPY,
      'CPYTST1/2-apres.cpy': COPY_WITH_DATE,
    },
    { confirm: true },
  );

  await expect(app.sourceRow('CPYTST1')).toHaveAccessibleName('CPYTST1, +1 −0, 0 chevauchement');
  await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName('PGMTST1, +1 −1, 0 chevauchement');
  await expect(app.sourceRow('PGMTST2')).toHaveAccessibleName('PGMTST2, +1 −1, 0 chevauchement');
  // Jamais une session à moitié importée : la liste passe d'un coup de l'ancienne source aux trois importées.
  const seen = await page.evaluate(() => (window as unknown as { listedSources: string[][] }).listedSources);
  const imported = seen.filter((names) => names.some((name) => /^(CPYTST1|PGMTST1|PGMTST2)$/.test(name)));
  expect(imported.length).toBeGreaterThan(0);
  for (const names of imported) expect(names).toEqual(['CPYTST1', 'PGMTST1', 'PGMTST2']);
  // Le calcul de l'ancienne source n'a rien laissé : ni sa ligne, ni son diff net, ni « Calcul en cours… ».
  await expect(app.sources.getByRole('listitem')).toHaveCount(3);
  await expect(app.line('05 CPYTST1-DATE PIC X(8).')).toBeVisible();
  await expect(app.diff.getByText('PGMVIEUX VERSION 2')).toHaveCount(0);
  await expect(app.status).toHaveText('');
});
