// Les alertes d'une chaîne importée d'un dossier (spec #34, stories 56 à 64 ; ADR-0007) : elles disent ce qui
// s'est réellement passé. Les noms de fichiers disent lequel est l'Avant, donc pas de « Avant et Après
// inversés ? » ; un Avant qui ressemble trop peu à l'Après précédent signale un change set qui manque peut-être ;
// un change set aux états identiques porte une note, pas une alerte ; et aucun texte ne parle de collage. Un état
// remplacé par un collage retrouve les alertes d'un texte collé. COBOL synthétique uniquement (ADR-0002).

import { INVERTED_PAIR, OUT_OF_ORDER, S1 as ADD_2 } from '../cobol/input-errors.ts';
import { PGM0_LINES as PGM0_TUPLE, text } from '../cobol/pgm0.ts';
import { expect, test, type NetDiffPage } from './fixtures.ts';

/** PGM0, dont on remplace des lignes. */
const PGM0_LINES: readonly string[] = PGM0_TUPLE;

const B = '           ';

/** Un programme fictif nommé `name` : ses lignes, précédées de son IDENTIFICATION DIVISION. */
function program(name: string, lines: readonly string[]): string {
  return text(['       IDENTIFICATION DIVISION.', `       PROGRAM-ID. ${name}.`, ...lines]);
}

/** Les états Avant 1, Après 1, Avant 2… d'une source, au format du dossier : `PGMTST1/1-avant.cbl`, `PGMTST1/2-apres.cbl`… */
function stateFiles(source: string, states: readonly string[]): Record<string, string> {
  return Object.fromEntries(states.map((state, index) => [`${source}/${index + 1}-${index % 2 === 0 ? 'avant' : 'apres'}.cbl`, state]));
}

/** Le même texte, au mot près, que celui d'un état collé : seul le geste diffère. */
const named = (states: readonly (readonly string[])[]) => states.map((lines) => program('PGMTST1', lines));

/** Aucun texte de la source affichée ne parle de collage : ni dans le panneau, ni au survol de sa ligne et de ses états. */
async function expectNoPastingWords(app: NetDiffPage, source: string): Promise<void> {
  await expect(app.input).not.toContainText(/coll(é|age)/i);
  await expect(app.sourceRow(source)).not.toHaveAttribute('title', /coll(é|age)/i);
  for (const state of await app.timeline.getByRole('button', { name: /^Change set/ }).all()) {
    await expect(state).not.toHaveAttribute('title', /coll(é|age)/i);
  }
}

test('« Avant et Après inversés ? » ne s’affiche pas pour une chaîne importée ; un état remplacé par un collage la fait revenir', async ({ app }) => {
  const inverted =
    'Change set 2 : Avant et Après inversés ? Les échanger ferait passer les écarts tiers voisins de 5 lignes à 1. ' +
    'Sinon, ce change set défait peut-être un écart tiers.';
  const states = named(INVERTED_PAIR);
  await app.open();

  await app.importFolder(stateFiles('PGMTST1', states));

  // Le calcul est fait (la ligne a son +x −y), sans alerte.
  await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName(/^PGMTST1, \+\d+ −\d+, \d+ chevauchements?$/);
  await expect(app.state(2, 'Avant')).toHaveAttribute('title', 'Change set 2 — Avant : 3-avant.cbl');
  await expect(app.state(2, 'Après')).toHaveAttribute('title', 'Change set 2 — Après : 4-apres.cbl');
  await expect(app.input.getByText('Aucune alerte sur la chaîne de cette source.')).toBeVisible();
  await expectNoPastingWords(app, 'PGMTST1');

  // Le relecteur colle le même Avant 2 à la place du fichier : il a pu le coller de travers, l'alerte revient.
  await app.replace(2, 'Avant', states[2]!);
  await expect(app.state(2, 'Avant')).toHaveAttribute('title', inverted);
  await expect(app.state(2, 'Après')).toHaveAttribute('title', inverted);
  await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName(/, 1 alerte$/);
});

test.describe('un Avant qui ressemble trop peu à l’Après précédent, et un état qui porte un autre nom', () => {
  /** Un autre programme fictif, sans nom, qui ne partage avec PGM0 que PROCEDURE DIVISION, GOBACK et un point. */
  const OTHER = ['       PROCEDURE DIVISION.', '       0000-AUTRE.', '           CALL "SOUSPGM"', '           GOBACK', '           .'];

  test('importé : « un change set manque peut-être » ; collé à la place du fichier : le texte d’un texte collé', async ({ app }) => {
    const missing = "L'Avant 2 ressemble trop peu à l'Après 1 (20 % de lignes en commun) : un change set manque peut-être.";
    const unlike = "L'Avant 2 ressemble trop peu à l'Après 1 (20 % de lignes en commun) : collé dans la mauvaise source, ou un change set oublié ?";
    const states = [program('PGMTST1', PGM0_LINES), program('PGMTST1', ADD_2), text(OTHER), text(OTHER.with(3, `${B}STOP RUN`))];
    await app.open();

    await app.importFolder(stateFiles('PGMTST1', states));

    await expect(app.state(2, 'Avant')).toHaveAttribute('title', missing);
    await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName(/, 1 alerte$/);
    await expect(app.input.getByText(missing)).toBeVisible();
    await expectNoPastingWords(app, 'PGMTST1');

    await app.replace(2, 'Avant', states[2]!);
    await expect(app.state(2, 'Avant')).toHaveAttribute('title', unlike);
  });

  test('« Ce texte porte le nom X, pas Y » reste sur un état importé, sans parler de collage', async ({ app }) => {
    const misnamed = 'Ce texte porte le nom PGMAUTRE, pas PGMTST1 : est-il rangé dans le bon dossier ?';
    await app.open();

    await app.importFolder(
      stateFiles('PGMTST1', [program('PGMTST1', PGM0_LINES), program('PGMTST1', ADD_2), program('PGMAUTRE', OTHER), text(OTHER.with(3, `${B}STOP RUN`))]),
    );

    await expect(app.state(2, 'Avant')).toHaveAttribute('title', misnamed);
    // Seul l'avertissement de nom s'affiche, pas « ressemble trop peu ».
    await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName(/, 1 alerte$/);
    await expect(app.input.getByText(misnamed)).toBeVisible();
    await expectNoPastingWords(app, 'PGMTST1');
  });
});

test('un change set importé aux états identiques : gardé dans la chaîne, avec la note « Avant et Après identiques », sans point orange ; une source toute identique a +0 −0', async ({
  app,
}) => {
  const same = program('PGMTST1', PGM0_LINES);
  await app.open();

  await app.importFolder({
    ...stateFiles('PGMTST1', [same, same, same, same]),
    ...stateFiles('PGMTST2', [program('PGMTST2', PGM0_LINES), program('PGMTST2', ADD_2), program('PGMTST2', ADD_2), program('PGMTST2', ADD_2)]),
  });

  // Une source touchée sans changer de contenu : +0 −0, sans alerte.
  await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName('PGMTST1, +0 −0, 0 chevauchement');
  await expect(app.sourceRow('PGMTST1')).not.toContainText('!');
  await expect(app.timeline.getByText(/^Change set \d+$/)).toHaveText(['Change set 1', 'Change set 2']);
  // La note de chaque change set à l'étape « Diff net », avec les alertes, qui n'y sont pas.
  await expect(app.input.getByText('Aucune alerte sur la chaîne de cette source.')).toBeVisible();
  await expect(app.input.getByText(/Avant et Après identiques/)).toHaveText(['Change set 1 : Avant et Après identiques.', 'Change set 2 : Avant et Après identiques.']);
  for (const [n, side, file] of [
    [1, 'Avant', '1-avant.cbl'],
    [1, 'Après', '2-apres.cbl'],
    [2, 'Avant', '3-avant.cbl'],
    [2, 'Après', '4-apres.cbl'],
  ] as const) {
    await expect(app.state(n, side)).toHaveAttribute('title', `Change set ${n} — ${side} : ${file}`);
  }
  await expectNoPastingWords(app, 'PGMTST1');
  // L'étape d'un de ses états la montre aussi.
  await app.state(2, 'Après').click();
  await expect(app.input.getByText(/Avant et Après identiques/)).toHaveText('Change set 2 : Avant et Après identiques.');
  await expectNoPastingWords(app, 'PGMTST1');

  // Un seul change set identique : la note sur lui, et le diff net de l'autre.
  await app.sourceRow('PGMTST2').click();
  await expect(app.sourceRow('PGMTST2')).toHaveAccessibleName('PGMTST2, +1 −1, 0 chevauchement');
  await expect(app.input.getByText(/Avant et Après identiques/)).toHaveText('Change set 2 : Avant et Après identiques.');
  await expect(app.line('ADD 2 TO WS-CPT')).toBeVisible();
});

test.describe('les alertes de contenu restent sur un état importé, avec leur texte', () => {
  const cases = [
    {
      what: 'tabulation et espace insécable',
      before: program('PGMTST1', PGM0_LINES),
      after: program('PGMTST1', PGM0_LINES.with(9, `${B}MOVE ZERO\tTO WS-CPT`).with(21, `${B}DISPLAY\u00a0WS-ERR`)),
      state: [1, 'Après'],
      alert:
        "Après 1 : une tabulation (ligne 12) et un espace insécable (ligne 24) : la copie n'est pas celle attendue, " +
        'et ces caractères comptent comme des différences.',
    },
    {
      what: 'texte au-delà de la colonne 72',
      before: program('PGMTST1', PGM0_LINES.with(3, `${PGM0_LINES[3]!.padEnd(72)}T0007`)),
      after: program('PGMTST1', ADD_2),
      state: [1, 'Avant'],
      alert: 'Avant 1 : 1 ligne a du texte au-delà de la colonne 72, ignoré par la comparaison (ligne 6).',
    },
    {
      what: 'copie décalée',
      before: program('PGMTST1', PGM0_LINES),
      after: text(['       IDENTIFICATION DIVISION.', '       PROGRAM-ID. PGMTST1.', ...ADD_2].map((line) => line.slice(6))),
      state: [1, 'Après'],
      alert: 'Après 1 : copie décalée ? 3 commentaires ont leur * en colonne 1 au lieu de 7 (ligne 9, …) : les colonnes comparées seraient fausses.',
    },
  ] as const;

  for (const { what, before, after, state, alert } of cases) {
    test(what, async ({ app }) => {
      await app.open();

      await app.importFolder(stateFiles('PGMTST1', [before, after]));

      const [n, side] = state;
      await expect(app.state(n, side)).toHaveAttribute('title', alert);
      await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName(/, 1 alerte$/);
      await expect(app.input.getByText(alert)).toBeVisible();
      await expectNoPastingWords(app, 'PGMTST1');
    });
  }
});

test('deux change sets importés dans le désordre : l’alerte reste, et « Échanger les change sets 2 et 3 » les remet dans l’ordre', async ({ app, page }) => {
  const alert = 'Change sets 2 et 3 dans le désordre ? Les échanger ferait passer les écarts tiers voisins de 7 lignes à 1.';
  await app.open();

  await app.importFolder(stateFiles('PGMTST1', named(OUT_OF_ORDER)));

  for (const n of [2, 3]) {
    await expect(app.state(n, 'Avant')).toHaveAttribute('title', alert);
    await expect(app.state(n, 'Après')).toHaveAttribute('title', alert);
  }
  await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName(/, 1 alerte$/);
  await expectNoPastingWords(app, 'PGMTST1');

  await page.getByRole('button', { name: 'Échanger les change sets 2 et 3' }).click();
  await expect(app.gap(1)).toHaveText('+1 / −0');
  await expect(app.gap(2)).toHaveText('connectés');
  await expect(app.state(3, 'Avant')).toHaveAttribute('title', 'Change set 3 — Avant : 3-avant.cbl');
  await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName(/chevauchements?$/);
});

test('l’aide dit ce que deviennent les alertes d’une chaîne importée', async ({ app, page }) => {
  await app.open();

  await page.getByRole('banner').getByRole('button', { name: 'Aide' }).click();

  const help = page.getByRole('dialog', { name: 'Aide' });
  await expect(help).toContainText('Sur une chaîne importée, les noms disent lequel est l\'Avant : « Avant et Après inversés ? » ne s\'affiche pas');
  await expect(help).toContainText("un Avant qui ressemble trop peu à l'Après précédent signale qu'un change set manque peut-être");
  await expect(help).toContainText(
    'Un change set dont l\'Avant et l\'Après sont identiques reste dans la chaîne, avec la note « Avant et Après identiques », sans point orange',
  );
  await expect(help).toContainText('une source dont tous les change sets sont ainsi s\'affiche avec +0 −0');
  await expect(help).toContainText('Un état remplacé par un collage retrouve les alertes d\'un texte collé');
});
