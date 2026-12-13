// L'accessibilité (spec, story 101) : dans les deux thèmes, un contraste AA pour tout texte coloré sur ses
// fonds, survol et sélection compris, et 3:1 pour les repères du ruban et de l'outline ; aucune information
// ne repose sur la seule couleur, hors les deux exceptions assumées de la spec (le type d'un repère dans le
// ruban, les mots surlignés).

import type { Locator, Page } from '@playwright/test';
import { INVERTED_PAIR } from '../cobol/input-errors.ts';
import { OVERLAP_CHAIN } from '../cobol/overlap-chain.ts';
import { PGM0, PGM0_LINES, text } from '../cobol/pgm0.ts';
import { contrastRatio, lowContrastTexts, paintedBackground, parseColor, shownColors, type Box, type ContrastFailure } from './contrast.ts';
import { clickWord } from './click-word.ts';
import { expect, OUTLINE_WIDTH, test, type NetDiffPage } from './fixtures.ts';
import { hex } from './pixels.ts';

/** Les lignes de données d'un exemplaire `t` : commentaire, niveaux, marqueur de copy, PIC, littéral, nombre. */
const dataLines = (t: string) => [
  `      * zone de travail ${t}`,
  `       01  :PFX:-zone-${t}.`,
  `           05  ws-lib-${t}     pic x(20) value 'libelle ${t}'.`,
  `           05  ws-nb-${t}      pic 9(3)  value 12.`,
];

/** Les mêmes, dont chaque ligne change un mot de chaque sorte : commentaire, niveau, marqueur, mot réservé, PIC, littéral, nombre. */
const changedDataLines = (t: string) => [
  `      * zone de calcul ${t}`,
  `       77  :QFX:-zone-${t}.`,
  `           07  ws-lib-${t}     picture x(30) value 'autre ${t}'.`,
  `           05  ws-nb-${t}      pic 9(3)  value 13.`,
];

/** Les lignes de traitement d'un exemplaire `t` : paragraphe, pseudo-texte, SQL et variable hôte, ligne D compilée, directive. */
const procedureLines = (t: string) => [
  `       1000-traiter-${t}.`,
  `           copy cpyerr replacing ==:PFX:== by ==ws-${t}==.`,
  `           exec sql select a into :ws-a-${t} from t end-exec`,
  `      D    display 'trace ${t}'.`,
  `           title 'liste ${t}'`,
];

/** Les mêmes, dont chaque ligne change un mot de chaque sorte, le D de débogage compris. */
const changedProcedureLines = (t: string) => [
  `       1000-calculer-${t}.`,
  `           copy cpyerr replacing ==:PFX:== by ==wz-${t}==.`,
  `           exec sql select a into :ws-b-${t} from t end-exec`,
  `      d    display 'trace ${t}'.`,
  `           TITLE 'liste ${t}'`,
];

/**
 * Le programme : chaque sorte de mot coloré figure sur une ligne inchangée (u), dans une suppression (d),
 * dans une modification dont chaque paire change un mot de chaque sorte (m), et dans un ajout (a). Les
 * séparateurs ws-sep-* tiennent les différences à part. `total` est une ligne posée en tête du traitement,
 * `trace` une ligne posée à sa fin.
 */
function palette({ changed, total, trace }: { changed: boolean; total?: string; trace?: string }): string[] {
  return [
    '       IDENTIFICATION DIVISION.',
    '       PROGRAM-ID. PGMPAL1.',
    '       ENVIRONMENT DIVISION.',
    '       CONFIGURATION SECTION.',
    '       SOURCE-COMPUTER. IBM-3090 WITH DEBUGGING MODE.',
    '       DATA DIVISION.',
    '       WORKING-STORAGE SECTION.',
    ...dataLines('u'),
    '       01  ws-sep-1      pic x.',
    ...(changed ? [] : dataLines('d')),
    '       01  ws-sep-2      pic x.',
    ...(changed ? changedDataLines('m') : dataLines('m')),
    '       01  ws-sep-3      pic x.',
    ...(changed ? dataLines('a') : []),
    '       01  ws-sep-4      pic x.',
    '       PROCEDURE DIVISION.',
    ...(total ? [`           ${total}`] : []),
    ...procedureLines('u'),
    '           move 1 to ws-sep-1',
    ...(changed ? [] : procedureLines('d')),
    '           move 2 to ws-sep-2',
    ...(changed ? changedProcedureLines('m') : procedureLines('m')),
    '           move 3 to ws-sep-3',
    ...(changed ? procedureLines('a') : []),
    '           move 4 to ws-sep-4',
    ...(trace ? [`           ${trace}`] : []),
    '           goback.',
  ];
}

/**
 * La chaîne : le change set 1 ajoute `move zero to ws-total` et `display 'controle'` ; l'écart tiers
 * réécrit la première (chevauchement en contexte) et supprime la seconde (bandeau) ; le change set 2 fait
 * les suppressions, modifications et ajouts du programme.
 */
const PALETTE_CHAIN = [
  {
    before: text(palette({ changed: false })),
    after: text(palette({ changed: false, total: 'move zero to ws-total', trace: "display 'controle'" })),
  },
  {
    before: text(palette({ changed: false, total: 'initialize ws-total' })),
    after: text(palette({ changed: true, total: 'initialize ws-total' })),
  },
] as const;

/** Les échecs, en une ligne chacun : ce qui manque se lit dans le message du test. */
const listed = (where: string, failures: readonly ContrastFailure[]) =>
  failures.map(({ text, color, background, ratio }) => `${where} : « ${text} » ${color} sur ${background} → ${ratio}:1`);

/**
 * PGM0 dont le change set supprime `MOVE SPACES TO WS-LIB` (ligne 9), remplace `MOVE 'E001'` (ligne 15)
 * par `MOVE 'E010'` et ajoute `DISPLAY WS-RC` après `DISPLAY WS-ERR` (ligne 22).
 */
const THREE_KINDS = text([
  ...PGM0_LINES.slice(0, 8),
  ...PGM0_LINES.slice(9, 14),
  "              MOVE 'E010' TO WS-ERR",
  ...PGM0_LINES.slice(15, 22),
  '           DISPLAY WS-RC',
  ...PGM0_LINES.slice(22),
]);

/**
 * Le signe que le CSS affiche avant le texte d'un élément (::before) : '' s'il n'y en a pas. Le contenu
 * peut porter un texte de remplacement (`"✓" / ""`) : seul compte ce qui est affiché.
 */
function sign(element: Locator): Promise<string> {
  return element.evaluate((element) => {
    const shown = /^"(?:[^"\\]|\\.)*"/.exec(getComputedStyle(element, '::before').content);
    return shown ? (JSON.parse(shown[0]) as string) : '';
  });
}

/** Les signes que le CSS affiche dans un élément, avant le texte de ses descendants (::before), dans l'ordre. */
function signsIn(element: Locator): Promise<string[]> {
  return element.evaluate((element) =>
    [...element.querySelectorAll('*')].flatMap((child) => {
      const shown = /^"(?:[^"\\]|\\.)*"/.exec(getComputedStyle(child, '::before').content);
      return shown ? [JSON.parse(shown[0]) as string] : [];
    }),
  );
}

/** Le signe de la cellule de code de la base, sur la rangée d'une ligne de l'Après : celle d'une ligne de remplissage. */
async function signFacing(app: NetDiffPage, after: Locator, base: Locator): Promise<string> {
  const [row, column] = [(await after.boundingBox())!, (await base.boundingBox())!];
  return app.page.evaluate(
    ([x, y]) => {
      const shown = /^"(?:[^"\\]|\\.)*"/.exec(getComputedStyle(document.elementFromPoint(x, y)!, '::before').content);
      return shown ? (JSON.parse(shown[0]) as string) : '';
    },
    [column.x + 4, row.y + row.height / 2] as const,
  );
}

/** Un programme fictif : PGM0 précédé de son IDENTIFICATION DIVISION, nommé `name`. */
const namedProgram = (name: string) => text(['       IDENTIFICATION DIVISION.', `       PROGRAM-ID. ${name}.`, ...PGM0_LINES]);

/** L1 : une chaîne de trois change sets dont l'Avant et l'Après du deuxième sont collés à l'envers (une alerte). */
const INVERTED_PAIR_CHAIN = [0, 2, 4].map((i) => ({ before: text(INVERTED_PAIR[i]!), after: text(INVERTED_PAIR[i + 1]!) }));

/** Une copy fictive, dont le programme appelant fournit le premier caractère du nom : ?BCDEFG. */
const TAGGED_COPY = text(['       01  :BCDEFG:-ENREG.', '           05  :BCDEFG:-CODE PIC X(4).']);

/**
 * Trois sources : la première, sans nom, avec des chevauchements ; la deuxième, une copy au nom à
 * compléter, dont l'Après porte un autre nom (une alerte) ; la troisième, nouvelle, affichée.
 */
async function threeSources(app: NetDiffPage): Promise<void> {
  await app.pasteChain(OVERLAP_CHAIN);
  await app.addSource();
  await app.pasteChangeSet(TAGGED_COPY, namedProgram('PGMAUTRE'));
  await app.addSource();
}

test.describe('sans dépendre des couleurs', () => {
  test('une alerte sur une source se voit sans la couleur : sa ligne porte un « ! », et la source affichée un trait à gauche', async ({ app }) => {
    await app.open();
    await threeSources(app);

    await expect(app.sourceRow('?BCDEFG')).toHaveAccessibleName(/, 1 alerte$/);
    await expect(app.sourceRow('?BCDEFG')).toContainText('!');
    await expect(app.sourceRow('Source sans nom')).not.toContainText('!');
    // La source affichée : un trait à gauche de sa ligne, pas seulement une autre couleur.
    const mark = (name: string) => app.sourceRow(name).evaluate((button) => getComputedStyle(button).boxShadow);
    expect(await mark('Nouvelle source')).not.toBe('none');
    expect(await mark('?BCDEFG')).toBe('none');
  });

  test('une alerte de saisie se voit sans la couleur : le point de son état porte un « ! », comme son texte dans l’étape et à l’étape « Diff net »', async ({ app, page }) => {
    await app.open();
    await app.pasteChain(INVERTED_PAIR_CHAIN);

    expect(await signsIn(app.state(2, 'Avant'))).toEqual(['!']);
    expect(await signsIn(app.state(2, 'Après'))).toEqual(['!']);
    expect(await signsIn(app.state(1, 'Avant'))).toEqual(['✓']);
    // Le texte de l'alerte suit sa marque « ! », à l'étape « Diff net » comme dans celle de son texte.
    const alert = (root: Locator | Page) => root.getByRole('paragraph').filter({ hasText: 'Change set 2 : Avant et Après inversés ?' });
    await expect(alert(app.input)).toHaveText(/^\s*! Change set 2/);
    await app.state(2, 'Avant').click();
    await expect(alert(page)).toHaveText(/^\s*! Change set 2/);
  });

  test('chaque ligne d’une différence porte son signe dans la marge : − côté base, + côté Après, dans les deux vues', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, THREE_KINDS);

    for (const view of [app.sideBySide, app.unified]) {
      await view.click();
      expect(await sign(app.line('MOVE SPACES TO WS-LIB'))).toBe('−');
      expect(await sign(app.line("MOVE 'E001' TO WS-ERR"))).toBe('−');
      expect(await sign(app.line("MOVE 'E010' TO WS-ERR"))).toBe('+');
      expect(await sign(app.line('DISPLAY WS-RC'))).toBe('+');
      for (const line of await app.line('ADD 1 TO WS-CPT').all()) expect(await sign(line)).toBe('');
    }

    // Côte à côte, la ligne de remplissage en face d'une ligne ajoutée n'a pas de signe.
    await app.sideBySide.click();
    expect(await signFacing(app, app.line('DISPLAY WS-RC'), app.line('DISPLAY WS-ERR').first())).toBe('');
  });

  test('une ligne du Work Item supprimée par un tiers est barrée, avec le signe ×', async ({ app }) => {
    await app.open();
    await app.pasteChain(OVERLAP_CHAIN);

    await app.diff.getByRole('button', { name: /^Chevauchement 4 \/ 4 — [^·:]+ : / }).click();

    const struck = app.line("DISPLAY 'TRACE'");
    expect(await sign(struck)).toBe('×');
    expect(await struck.evaluate((element) => getComputedStyle(element).textDecorationLine)).toBe('line-through');
  });

  test('un chevauchement porte la lettre de sa nature, le côté vide d’une différence un cadre en pointillé, et chaque repère dit son type dans son infobulle', async ({
    app,
  }) => {
    await app.open();
    await app.pasteChain(OVERLAP_CHAIN);

    const markers = app.diff.getByRole('img', { name: /^Chevauchement \d+ \/ 4 — / });
    await expect(markers).toHaveCount(3);
    for (const marker of await markers.all()) {
      expect(['É', 'R', '?', '!']).toContain(await sign(marker));
      await expect(marker).toHaveAttribute('title', /\S/);
    }
    // La première différence ajoute une ligne : sa base est vide.
    await expect(app.difference(1)).toHaveAccessibleName(/^Différence 1 \/ 3 — ajout/);
    expect((await app.frames(app.difference(1))).base.style).toBe('dashed');
    const titles = await app.ribbon.getByRole('button').evaluateAll((buttons) => buttons.map((button) => button.getAttribute('title')));
    expect(titles).toHaveLength(7);
    for (const title of titles) {
      expect(title).toMatch(/^(Différence \d+ \/ 3 — (ajout|suppression|modification)|Chevauchement \d+ \/ 4 — (écrasement probable|réintroduction|chevauchement ambigu|autre chevauchement)) · /);
    }
  });

  test('un toggle enfoncé se voit sans la couleur : sa case est cochée', async ({ app }) => {
    await app.open();
    await app.pasteChangeSet(PGM0, THREE_KINDS);

    for (const [toggle, name] of [
      [app.expandAll, 'Tout déplier'],
      [app.ignoreWhitespace, 'Ignorer les espaces'],
      [app.ignoreCase, 'Ignorer la casse'],
    ] as const) {
      expect(await sign(toggle)).toBe('');
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-pressed', 'true');
      expect(await sign(toggle)).toBe('✓');
      // La coche ne s'ajoute pas au nom du bouton : aria-pressed dit déjà qu'il est enfoncé.
      await expect(toggle).toHaveAccessibleName(name);
    }
  });
});

const THEMES = [
  { theme: 'dark', name: 'thème sombre' },
  { theme: 'light', name: 'thème clair' },
] as const;

/** La région du diff net : la vue, sa barre d'outils et sa ligne d'état. */
const DIFF = 'section[aria-label="Diff net"]';

/**
 * Un mot de chaque sorte que colore l'analyseur lexical, sur une ligne inchangée de la palette : mot réservé,
 * littéral, nombre, niveau, nom de paragraphe, commentaire, marqueur de copy, pseudo-texte, directive, variable hôte.
 */
const SYNTAX_SAMPLES = [
  ["05 ws-lib-u pic x(20) value 'libelle u'.", 'pic'],
  ["05 ws-lib-u pic x(20) value 'libelle u'.", "'libelle u'"],
  ['05 ws-nb-u pic 9(3) value 12.', '12'],
  ['01 :PFX:-zone-u.', '01'],
  ['1000-traiter-u.', '1000-traiter-u'],
  ['* zone de travail u', 'travail'],
  ['01 :PFX:-zone-u.', ':PFX:'],
  ['copy cpyerr replacing ==:PFX:== by ==ws-u==.', '==ws-u=='],
  ["title 'liste u'", 'title'],
  ['exec sql select a into :ws-a-u from t end-exec', ':ws-a-u'],
] as const;

/** La couleur affichée du mot `word` de la ligne `line` du diff, en `#rrggbb`. */
function colorOf(app: NetDiffPage, line: string, word: string): Promise<string> {
  return app
    .line(line)
    .first()
    .evaluate((cell, word) => {
      const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.textContent?.includes(word)) return getComputedStyle(node.parentElement!).color;
      }
      throw new Error(`Texte introuvable : ${word}`);
    }, word)
    .then((color) => hex(parseColor(color).rgb));
}

for (const { theme, name } of THEMES) {
  test.describe(`contraste AA, ${name}`, () => {
    // Assez haute pour montrer tout le diff net sans le faire défiler, et assez large pour ses deux colonnes
    // entre le panneau ouvert et l'outline (ADR-0006, ADR-0008).
    test.use({ viewport: { width: 1600 + OUTLINE_WIDTH, height: 1700 } });

    test('l’assistant de saisie et l’aide : étapes, frise, étiquette compacte, diff d’un écart tiers', async ({ app, page }) => {
      const failures: string[] = [];
      const audit = async (where: string, root?: string) => failures.push(...listed(where, await lowContrastTexts(page, { root })));
      await app.open();
      await app.useTheme(theme);
      const [first, second] = PALETTE_CHAIN;

      await audit('Avant 1 à coller');
      await page.getByRole('button', { name: 'Aide' }).click();
      await audit('aide', 'dialog[open]');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
      await app.paste(app.zone, first.before);
      await audit('Après 1 à coller');
      await app.paste(app.zone, first.after);
      await audit('change set 1 complet');
      await app.nextChangeSet();
      await app.paste(app.zone, second.before);
      await app.paste(app.zone, second.after);
      await app.state(1, 'Avant').click();
      await audit('étiquette compacte');
      await page.getByRole('button', { name: 'remplacer' }).hover();
      await audit('bouton survolé');
      const badge = app.gap(1).getByRole('button');
      await badge.click();
      // Le diff de l'écart, une fois ses lignes colorées par le moteur.
      await expect(page.getByRole('dialog').getByRole('group', { name: /^Différence 1 \// })).toBeVisible();
      await audit('diff d’un écart tiers', 'dialog[open]');

      expect(failures).toEqual([]);
    });

    test('les alertes de saisie : points orange de la frise, texte et bouton de correction dans l’étape, liste du diff net', async ({ app, page }) => {
      const failures: string[] = [];
      const audit = async (where: string, root?: string) => failures.push(...listed(where, await lowContrastTexts(page, { root })));
      await app.open();
      await app.useTheme(theme);
      await app.pasteChain(INVERTED_PAIR_CHAIN);

      await audit('alerte au diff net, points orange de la frise');
      await app.state(2, 'Avant').hover();
      await audit('point orange survolé', 'ol[aria-label="Chaîne"]');
      await app.state(2, 'Avant').click();
      await audit('alerte et bouton de correction dans l’étape');
      await page.getByRole('button', { name: 'Échanger Avant et Après' }).hover();
      await audit('bouton de correction survolé');
      await page.getByRole('button', { name: 'Échanger Avant et Après' }).click();
      await audit('correction faite, « Annuler »');

      expect(failures).toEqual([]);
    });

    test('la liste des sources et le nom de la source : +x −y, chevauchements, alerte, source affichée et survolée, ✕', async ({ app, page }) => {
      const failures: string[] = [];
      const audit = async (where: string, root?: string) => failures.push(...listed(where, await lowContrastTexts(page, { root })));
      await app.open();
      await app.useTheme(theme);
      await audit('nom attendu du premier collage');
      await threeSources(app);

      await audit('trois sources, la nouvelle affichée');
      await app.sourceRow('?BCDEFG').click();
      await audit('nom à compléter, avertissement de nom');
      await app.sourceRow('Source sans nom').hover();
      await audit('ligne survolée et sa ✕', 'nav[aria-label="Sources"]');
      await app.sourceRow('?BCDEFG').hover();
      await audit('source affichée survolée et sa ✕', 'nav[aria-label="Sources"]');
      await app.sources.getByRole('button', { name: 'Supprimer la source ?BCDEFG' }).hover();
      await audit('✕ survolée', 'nav[aria-label="Sources"]');
      await app.removeSource('Nouvelle source');
      await audit('source retirée, « Annuler »', 'nav[aria-label="Sources"]');

      expect(failures).toEqual([]);
    });

    test('l’outline : nœuds et triangles, nœud réduit, survolé, mis en évidence, au focus ; la bascule enfoncée et survolée', async ({
      app,
      page,
    }) => {
      const failures: string[] = [];
      const audit = async (where: string) => failures.push(...listed(where, await lowContrastTexts(page, { root: 'aside[aria-label="Outline"]' })));
      const highlighted = app.outlineTree.locator('[aria-current="true"]');
      await app.open();
      await app.useTheme(theme);

      await audit('outline en attente');
      await app.pasteChain(PALETTE_CHAIN);
      await expect(app.outlineNode('1000-traiter-u')).toBeVisible();
      await audit('au repos, tout développé');
      await app.outlineTwisty('DATA DIVISION').click();
      await page.mouse.move(0, 0);
      await audit('une division réduite');
      await app.outlineNode('1000-traiter-u').hover();
      await audit('nœud survolé');
      await app.line('move 2 to ws-sep-2').last().click();
      await expect(highlighted).toHaveCount(1);
      await page.mouse.move(0, 0);
      await audit('nœud mis en évidence');
      await highlighted.hover();
      await audit('nœud mis en évidence survolé');
      await page.mouse.move(0, 0);
      await app.outlineSide('Après').focus();
      await page.keyboard.press('Tab');
      await expect(highlighted).toBeFocused();
      await audit('nœud mis en évidence, au focus');
      await page.keyboard.press('ArrowUp');
      await audit('nœud au focus');
      await app.outlineSide('Base').hover();
      await audit('bascule survolée');
      await app.outlineSide('Base').click();
      await page.mouse.move(0, 0);
      await audit('outline de la base');

      expect(failures).toEqual([]);
    });

    for (const view of ['côte à côte', 'unifiée'] as const) {
      test(`le diff net en vue ${view} : au repos, survolé, sélectionné ; les repères du ruban à 3:1`, async ({ app, page }) => {
        // Une capture par rangée survolée et par mot survolé : plus long qu'un test ordinaire.
        test.slow();
        const failures: string[] = [];
        const width = page.viewportSize()!.width;
        const audit = async (where: string, clip?: Box) => failures.push(...listed(where, await lowContrastTexts(page, { root: clip ? DIFF : 'body', clip })));
        await app.open();
        await app.useTheme(theme);
        await app.pasteChain(PALETTE_CHAIN);
        // Le calcul du Worker reposé et son diff net affiché : l'audit « au repos » porte sur lui.
        await expect(app.netDiffStep).not.toHaveAttribute('aria-busy', 'true');
        await expect(app.difference(1)).toBeVisible();
        if (view === 'unifiée') await app.unified.click();

        await audit('au repos, zones repliées');
        for (const fold of await app.folds.all()) {
          await fold.hover();
          await audit('zone repliée survolée', (await fold.boundingBox())!);
        }
        const banner = app.diff.getByRole('button', { name: /^Chevauchement \d+ \/ \d+ — [^·:]+ : / });
        await banner.hover();
        await audit('bandeau survolé', (await banner.boundingBox())!);
        await banner.click();
        await page.keyboard.press('Escape');
        await app.expandAll.click();
        await page.mouse.move(0, 0);
        await audit('au repos, tout déplié, bandeau ouvert');
        const seen = await shownColors(page, DIFF);

        // Chaque rangée survolée : la ligne et sa correspondante s'éclaircissent, la différence reçoit un voile.
        const top = (await app.line('IDENTIFICATION DIVISION.').first().boundingBox())!;
        const bottom = (await app.line('goback.').first().boundingBox())!;
        const band = (y: number): Box => ({ x: 0, y, width, height: 20 });
        for (let y = top.y; y < bottom.y + bottom.height; y += 20) {
          await page.mouse.move(top.x + 4, y + 10);
          await audit('rangée survolée', band(y));
        }

        // Chaque différence sélectionnée, ses rangées survolées, puis chacun de ses mots changés.
        const count = await app.diff.getByRole('group', { name: /^Différence / }).count();
        expect(count).toBe(6);
        for (let n = 1; n <= count; n++) {
          const difference = app.difference(n);
          const box = (await difference.boundingBox())!;
          await page.mouse.click(top.x + 4, box.y + 10);
          await expect(difference).toHaveAttribute('aria-current', 'true');
          for (let y = box.y; y < box.y + box.height; y += 20) {
            await page.mouse.move(top.x + 4, y + 10);
            await audit(`différence ${n} sélectionnée, rangée survolée`, band(y));
          }
          for (const word of await difference.getByRole('deletion').or(difference.getByRole('insertion')).all()) {
            await word.hover();
            await audit(`différence ${n} sélectionnée, mot survolé`, { x: 0, y: box.y, width, height: box.height });
          }
        }

        await app.diff.getByRole('img', { name: /^Chevauchement / }).first().click();
        await page.mouse.move(0, 0);
        await audit('chevauchement sélectionné');

        // Les occurrences d'un mot cliqué, sur leur fond gris : chaque couleur qu'un clic allume (mot réservé,
        // SQL, nom, paragraphe, nom à marqueur, variable hôte), sur une ligne inchangée, une suppression, une
        // modification et un ajout. Un clic dans une différence la sélectionne : son voile est compté.
        for (const [line, word] of [
          ["05  ws-lib-m     pic x(20) value 'libelle m'.", 'pic'],
          ['01  :PFX:-zone-a.', ':PFX:'],
          ['copy cpyerr replacing ==:PFX:== by ==ws-d==.', 'cpyerr'],
          ['exec sql select a into :ws-a-u from t end-exec', 'select'],
          ['exec sql select a into :ws-a-u from t end-exec', 'ws-a-u'],
          ['1000-traiter-u.', '1000-traiter-u'],
          ['1000-traiter-d.', '1000-traiter-d'],
        ] as const) {
          await clickWord(app, line, word);
          await page.mouse.move(0, 0);
          await expect(app.diff.locator('mark').first()).toBeVisible();
          await audit(`occurrences de « ${word} »`);
        }
        await page.keyboard.press('Escape');

        // La couleur de chaque sorte de mot colorée figure bien dans ce qui a été vérifié.
        await page.mouse.move(0, 0);
        const syntax = await Promise.all(SYNTAX_SAMPLES.map(([line, word]) => colorOf(app, line, word)));
        expect(new Set(syntax).size).toBe(SYNTAX_SAMPLES.length);
        expect(syntax.filter((color) => !seen.has(color))).toEqual([]);

        // Les repères du ruban, sur le fond du ruban : 3:1 (WCAG 1.4.11, éléments graphiques).
        const ribbon = await paintedBackground(page, (await app.ribbon.boundingBox())!);
        const markers = await app.ribbon.getByRole('button').all();
        expect(markers.length).toBe(count + 2);
        for (const marker of markers) {
          const color = parseColor(await marker.evaluate((element) => getComputedStyle(element).backgroundColor)).rgb;
          const ratio = contrastRatio(color, ribbon);
          if (ratio < 3) failures.push(`repère « ${await marker.getAttribute('title')} » ${hex(color)} sur ${hex(ribbon)} → ${ratio.toFixed(2)}:1`);
        }

        expect(failures).toEqual([]);
      });
    }

    test('l’outline de chaque côté : ses noms au repos, survolé et mis en évidence ; ses repères à 3:1', async ({ app, page }) => {
      const failures: string[] = [];
      const audit = async (where: string) => failures.push(...listed(where, await lowContrastTexts(page, { root: 'aside[aria-label="Outline"]' })));
      const seen = new Set<string>();
      await app.open();
      await app.useTheme(theme);
      // Un paragraphe renommé, un supprimé, un ajouté, des modifiés, et deux chevauchements.
      await app.pasteChain(PALETTE_CHAIN);
      await expect(app.netDiffStep).not.toHaveAttribute('aria-busy', 'true');

      for (const side of ['Après', 'Base'] as const) {
        await app.outlineSide(side).click();
        await page.mouse.move(0, 0);
        await audit(`outline ${side}, au repos`);
        await app.outlineNode('1000-traiter-u').hover();
        await audit(`outline ${side}, nom survolé`);
        await app.outlineNode('1000-traiter-u').click();
        await expect(app.outlineNode('1000-traiter-u')).toHaveAttribute('aria-current', 'true');
        await page.mouse.move(0, 0);
        await audit(`outline ${side}, nœud mis en évidence`);

        // Les repères, sur le fond de la colonne : 3:1 (WCAG 1.4.11, éléments graphiques).
        const column = await paintedBackground(page, (await app.outline.boundingBox())!);
        for (const mark of await app.outlineTree.getByRole('img').all()) {
          const title = (await mark.getAttribute('title'))!;
          seen.add(title);
          const color = parseColor(await mark.evaluate((element) => getComputedStyle(element).backgroundColor)).rgb;
          const ratio = contrastRatio(color, column);
          if (ratio < 3) failures.push(`outline ${side}, repère « ${title} » ${hex(color)} sur ${hex(column)} → ${ratio.toFixed(2)}:1`);
        }
      }

      expect([...seen].sort()).toEqual(['ajouté', 'chevauchement', 'modifié', 'supprimé']);
      expect(failures).toEqual([]);
    });
  });
}
