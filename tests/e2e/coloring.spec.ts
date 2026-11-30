// La coloration COBOL du diff net (spec, « Affichage COBOL ») : mots réservés, niveaux, PIC, noms de
// paragraphes, littéraux, commentaires, pseudo-texte et marqueurs :XXXXXX: ont chacun leur couleur ; les
// lignes D sont colorées comme du code ou comme des commentaires selon leur côté ; le contraste reste AA.
// COBOL synthétique uniquement (ADR-0002) : minuscules, lignes D, marqueurs :XXXXXX:.

import type { Locator } from '@playwright/test';
import { text } from '../cobol/pgm0.ts';
import { expect, test, type NetDiffPage } from './fixtures.ts';

/** Une ligne dont le texte remplit les colonnes 8 à 72. */
const toColumn72 = (code: string) => `       ${code}`.padEnd(72);

const PROGRAM = [
  '      * programme fictif pgmcol1',
  '       IDENTIFICATION DIVISION.',
  '       PROGRAM-ID. PGMCOL1.',
  '       DATA DIVISION.',
  '       WORKING-STORAGE SECTION.',
  '       01  :PFX:-zone.',
  "           05  ws-lib          pic x(20)  value 'libelle'.",
  '           05  ws-montant      pic s9(7)v99 comp-3.',
  '       PROCEDURE DIVISION.',
  '       1000-traiter.',
  '           copy cpyerr replacing ==:PFX:== by ==ws==.',
  toColumn72("    move 'debut d''un littéral continué"),
  "      -    'fin' to ws-lib",
  '           move ws-montant to ws-lib',
  "           display '<b>gras</b>'",
  '           goback.',
];

/** Le programme, dont le change set modifie le GOBACK final. */
const CHANGED = [...PROGRAM.slice(0, -1), '           stop run.'];

/**
 * Colle le programme et son change set, et attend le diff final : le premier collage affiche déjà un diff
 * (l'Après vide), que le second remplace.
 */
async function showChangeSet(app: NetDiffPage, expanded = true): Promise<void> {
  await app.open();
  await app.pasteChangeSet(text(PROGRAM), text(CHANGED));
  await expect(app.line('stop run.')).toBeVisible();
  if (expanded) await app.expandAll.click();
}

interface Style {
  readonly color: string;
  readonly fontStyle: string;
}

/** La couleur et le style du texte `token`, dans la ligne affichée `line`. */
async function styleOf(line: Locator, token: string): Promise<Style> {
  return line.evaluate((cell, token) => {
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.includes(token)) continue;
      const style = getComputedStyle(node.parentElement!);
      return { color: style.color, fontStyle: style.fontStyle };
    }
    throw new Error(`Texte introuvable : ${token}`);
  }, token);
}

test.describe('coloration COBOL', () => {
  test('chaque catégorie a sa couleur : mots réservés, niveaux, PIC, paragraphes, littéraux, commentaires, pseudo-texte, marqueurs', async ({
    app,
  }) => {
    await showChangeSet(app);

    const plain = await styleOf(app.line('move ws-montant to ws-lib').first(), 'ws-montant');
    const styles = {
      keyword: await styleOf(app.line('move ws-montant to ws-lib').first(), 'move'),
      level: await styleOf(app.line('01 :PFX:-zone.').first(), '01'),
      copyTag: await styleOf(app.line('01 :PFX:-zone.').first(), ':PFX:'),
      picture: await styleOf(app.line("05 ws-lib pic x(20) value 'libelle'.").first(), 'x(20)'),
      string: await styleOf(app.line("05 ws-lib pic x(20) value 'libelle'.").first(), "'libelle'"),
      paragraph: await styleOf(app.line('1000-traiter.').first(), '1000-traiter'),
      comment: await styleOf(app.line('* programme fictif pgmcol1').first(), 'programme'),
      pseudoText: await styleOf(app.line('copy cpyerr replacing ==:PFX:== by ==ws==.').first(), '=='),
    };

    // Les commentaires du thème sombre sont en #a9b5c7 (spec, palette du prototype d'affichage), en italique.
    expect(styles.comment).toEqual({ color: 'rgb(169, 181, 199)', fontStyle: 'italic' });
    // Les noms de données gardent la couleur du code ; chaque catégorie s'en distingue.
    expect(plain.color).toBe('rgb(221, 225, 232)');
    for (const [category, style] of Object.entries(styles)) {
      expect(style.color, category).not.toBe(plain.color);
    }
    expect(new Set(Object.values(styles).map((style) => style.color)).size).toBeGreaterThanOrEqual(7);
  });

  test('un littéral continué ne colore pas la suite de la source comme une chaîne', async ({ app }) => {
    await showChangeSet(app);

    const move = await styleOf(app.line('move ws-montant to ws-lib').first(), 'move');
    const continued = await styleOf(app.line("- 'fin' to ws-lib").first(), "'fin'");
    const string = await styleOf(app.line("05 ws-lib pic x(20) value 'libelle'.").first(), "'libelle'");
    expect(continued.color).toBe(string.color);
    expect(move.color).not.toBe(string.color);
    expect(await styleOf(app.line("- 'fin' to ws-lib").first(), 'to')).toEqual(move);
  });

  test('le diff d’un écart tiers ouvert est coloré comme le diff net', async ({ app, page }) => {
    await app.open();
    // Un tiers ajoute un DISPLAY entre l'Après 1 et l'Avant 2.
    const thirdParty = [...CHANGED.slice(0, -1), "           display 'tiers'", CHANGED.at(-1)!];
    await app.pasteChain([
      { before: text(PROGRAM), after: text(CHANGED) },
      { before: text(thirdParty), after: text(thirdParty) },
    ]);
    await app.gap(1).getByRole('button').click();
    const dialog = page.getByRole('dialog', { name: 'Écart tiers entre les change sets 1 et 2' });
    await expect(dialog.getByRole('group', { name: /^Différence 1 \// })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await app.expandAll.click();
    const inNetDiff = {
      keyword: await styleOf(app.line('move ws-montant to ws-lib').first(), 'move'),
      string: await styleOf(app.line("display 'tiers'").first(), "'tiers'"),
      comment: await styleOf(app.line('* programme fictif pgmcol1').first(), 'programme'),
    };

    await app.gap(1).getByRole('button').click();
    const added = dialog.getByRole('group', { name: /^Différence 1 \// });
    await expect(added).toBeVisible();
    await dialog.getByRole('button', { name: /cliquer pour déplier$/ }).first().click();

    expect(await styleOf(added, 'display')).toEqual(inNetDiff.keyword);
    expect(await styleOf(added, "'tiers'")).toEqual(inNetDiff.string);
    expect(await styleOf(dialog.getByText('* programme fictif pgmcol1', { exact: true }).first(), 'programme')).toEqual(inNetDiff.comment);
  });

  test('le code collé reste du texte : une balise dans un littéral s’affiche telle quelle', async ({ app }) => {
    await showChangeSet(app);

    await expect(app.line("display '<b>gras</b>'")).toHaveCount(2);
    await expect(app.diff.locator('b')).toHaveCount(0);
  });

  test('les lignes D : comme des commentaires sans WITH DEBUGGING MODE, comme du code avec, chaque côté jugé sur son propre texte', async ({
    app,
  }) => {
    const program = (sourceComputer: string) =>
      text([
        '       IDENTIFICATION DIVISION.',
        '       PROGRAM-ID. PGMDBG3.',
        '       ENVIRONMENT DIVISION.',
        '       CONFIGURATION SECTION.',
        sourceComputer,
        '       PROCEDURE DIVISION.',
        "      D    display 'trace'.",
        '           goback.',
      ]);
    // Le change set active le mode débogage : la base n'a pas la clause, l'Après l'a.
    await app.open();
    await app.pasteChangeSet(program('       SOURCE-COMPUTER. IBM-3090.'), program('       SOURCE-COMPUTER. IBM-3090 WITH DEBUGGING MODE.'));
    await expect(app.line('SOURCE-COMPUTER. IBM-3090 WITH DEBUGGING MODE.')).toBeVisible();

    const debugLine = app.line("D display 'trace'.");
    await expect(debugLine).toHaveCount(2);
    const base = await styleOf(debugLine.first(), 'display');
    const after = await styleOf(debugLine.last(), 'display');
    const keyword = await styleOf(app.line('goback.').last(), 'goback');
    expect(base).toEqual({ color: 'rgb(169, 181, 199)', fontStyle: 'italic' });
    expect(after).toEqual(keyword);
  });

  test('ni la zone de séquence ni la zone d’identification ne s’affichent, même sur une ligne blanche ou de commentaire', async ({ app }) => {
    const numbered = (line: string, n: number) => `${String(n).padStart(6, '0')}${line.slice(6).padEnd(66)}IDENT${n}`;
    const lines = ['       PROCEDURE DIVISION.', '', '      * commentaire', '           goback.'];
    await app.open();
    await app.pasteChangeSet(text(lines.map(numbered)), text([...lines.slice(0, -1), '           stop run.'].map(numbered)));
    await expect(app.line('stop run.')).toBeVisible();

    await expect(app.line('* commentaire')).toHaveCount(2);
    await expect(app.diff.getByText(/IDENT|00000/)).toHaveCount(0);
  });

  test('la vue unifiée colore le code de la même façon, chaque ligne d’après son côté', async ({ app }) => {
    await showChangeSet(app, false);
    const sideBySide = {
      keyword: await styleOf(app.line('move ws-montant to ws-lib').first(), 'move'),
      removed: await styleOf(app.line('goback.'), 'goback'),
      added: await styleOf(app.line('stop run.'), 'stop'),
    };

    await app.unified.click();

    await expect(app.line('move ws-montant to ws-lib')).toHaveCount(1);
    expect(await styleOf(app.line('move ws-montant to ws-lib'), 'move')).toEqual(sideBySide.keyword);
    expect(await styleOf(app.line('goback.'), 'goback')).toEqual(sideBySide.removed);
    expect(await styleOf(app.line('stop run.'), 'stop')).toEqual(sideBySide.added);
  });

  test('contraste AA : chaque couleur du code atteint 4,5:1 sur le panneau et sur les fonds des différences, survolés et sélectionnés', async ({
    app,
    page,
  }) => {
    await showChangeSet(app);

    const samples: [Locator, string][] = [
      [app.line('move ws-montant to ws-lib').first(), 'move'],
      [app.line('move ws-montant to ws-lib').first(), 'ws-montant'],
      [app.line('01 :PFX:-zone.').first(), '01'],
      [app.line('01 :PFX:-zone.').first(), ':PFX:'],
      [app.line("05 ws-lib pic x(20) value 'libelle'.").first(), 'x(20)'],
      [app.line("05 ws-lib pic x(20) value 'libelle'.").first(), "'libelle'"],
      [app.line('1000-traiter.').first(), '1000-traiter'],
      [app.line('* programme fictif pgmcol1').first(), 'programme'],
      [app.line('copy cpyerr replacing ==:PFX:== by ==ws==.').first(), '=='],
    ];
    const colors = await Promise.all(samples.map(async ([line, token]) => (await styleOf(line, token)).color));
    const backgrounds = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      return ['--panel', '--addition-bg', '--deletion-bg', '--modification-bg'].map((name) => root.getPropertyValue(name).trim());
    });

    for (const color of colors) {
      for (const background of backgrounds) {
        // Le pire cas : survol de la ligne (5 %), de la différence (3 %) et sélection (4,5 %) empilés, en blanc.
        const washed = blendWhite(parseColor(background), 1 - 0.95 * 0.97 * 0.955);
        expect(contrast(parseColor(color), washed), `${color} sur ${background}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

test.describe('coloration des blocs EXEC SQL et EXEC CICS', () => {
  const program = [
    '       IDENTIFICATION DIVISION.',
    '       PROGRAM-ID. PGMEXEC.',
    '       DATA DIVISION.',
    '       WORKING-STORAGE SECTION.',
    '       01  :PFX:-ZONE  PIC X.',
    '           EXEC SQL INCLUDE SQLCA END-EXEC.',
    '       PROCEDURE DIVISION.',
    '           EXEC SQL',
    "               -- l'adresse du client",
    '               SELECT ADRESSE INTO :WS-ADR:WS-ADR-IND',
    '               FROM TCLIENT WHERE ID = :PFX:-ID',
    '           END-EXEC',
    "           EXEC CICS SEND MAP('MAP1') MAPSET('SET1') ERASE",
    '           END-EXEC',
    '           goback.',
  ];

  test.beforeEach(async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(text(program), text([...program.slice(0, -1), '           stop run.']));
    await expect(app.line('stop run.')).toBeVisible();
    await app.expandAll.click();
  });

  test('mots SQL et CICS comme les mots réservés, arguments et littéraux comme dans le COBOL, commentaires -- comme les commentaires', async ({ app }) => {
    // Un mot réservé d'une ligne inchangée : ceux de la ligne modifiée sont des mots changés, surlignés.
    const keyword = await styleOf(app.line('PROCEDURE DIVISION.').first(), 'PROCEDURE');
    const string = await styleOf(app.line("EXEC CICS SEND MAP('MAP1') MAPSET('SET1') ERASE").first(), "'MAP1'");
    const select = app.line('SELECT ADRESSE INTO :WS-ADR:WS-ADR-IND').first();
    const send = app.line("EXEC CICS SEND MAP('MAP1') MAPSET('SET1') ERASE").first();

    expect(await styleOf(select, 'SELECT')).toEqual(keyword);
    expect(await styleOf(app.line('EXEC SQL INCLUDE SQLCA END-EXEC.').first(), 'SQLCA')).toEqual(keyword);
    expect(await styleOf(send, 'MAPSET')).toEqual(keyword);
    expect(await styleOf(send, 'ERASE')).toEqual(keyword);
    expect(string.color).not.toBe(keyword.color);
    expect(await styleOf(app.line("-- l'adresse du client").first(), 'adresse')).toEqual({ color: 'rgb(169, 181, 199)', fontStyle: 'italic' });
  });

  test('une variable hôte a sa couleur, distincte des noms, des mots réservés et des marqueurs :XXXXXX: de copy, et atteint 4,5:1', async ({ app, page }) => {
    const select = app.line('SELECT ADRESSE INTO :WS-ADR:WS-ADR-IND').first();
    const hostVariable = await styleOf(select, ':WS-ADR');
    const others = {
      name: await styleOf(select, 'ADRESSE'),
      keyword: await styleOf(select, 'INTO'),
      copyTag: await styleOf(app.line('01 :PFX:-ZONE PIC X.').first(), ':PFX:'),
      copyTagInSql: await styleOf(app.line('FROM TCLIENT WHERE ID = :PFX:-ID').first(), ':PFX:'),
    };

    expect(await styleOf(select, ':WS-ADR-IND')).toEqual(hostVariable);
    expect(others.copyTagInSql).toEqual(others.copyTag);
    for (const [category, style] of Object.entries(others)) expect(style.color, category).not.toBe(hostVariable.color);

    const backgrounds = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      return ['--panel', '--addition-bg', '--deletion-bg', '--modification-bg'].map((name) => root.getPropertyValue(name).trim());
    });
    for (const background of backgrounds) {
      const washed = blendWhite(parseColor(background), 1 - 0.95 * 0.97 * 0.955);
      expect(contrast(parseColor(hostVariable.color), washed), background).toBeGreaterThanOrEqual(4.5);
    }
  });
});

type Channels = [number, number, number];

function parseColor(color: string): Channels {
  if (color.startsWith('#')) {
    const value = Number.parseInt(color.slice(1), 16);
    return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
  }
  const [r, g, b] = color.match(/\d+/g)!.map(Number);
  return [r!, g!, b!];
}

function blendWhite(color: Channels, alpha: number): Channels {
  return color.map((channel) => channel + (255 - channel) * alpha) as Channels;
}

/** Le rapport de contraste WCAG 2 entre deux couleurs. */
function contrast(a: Channels, b: Channels): number {
  const luminance = (color: Channels) => {
    const [r, g, b] = color.map((channel) => {
      const c = channel / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}
