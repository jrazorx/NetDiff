// Les contrôles de saisie (spec, stories 36 à 44, 108) : des alertes jamais bloquantes, en point orange sur
// l'état concerné dans la frise, avec leur texte au survol et dans l'étape, et en point orange sur la
// ligne de la source dans la liste ; une correction en un clic quand c'est possible. COBOL synthétique
// uniquement (ADR-0002).

import { INVERTED_PAIR, OUT_OF_ORDER, S1 as ADD_2 } from '../cobol/input-errors.ts';
import { PGM0_LINES as PGM0_TUPLE, text } from '../cobol/pgm0.ts';
import { expect, test } from './fixtures.ts';

/** PGM0, dont on remplace des lignes. */
const PGM0_LINES: readonly string[] = PGM0_TUPLE;

/** L'espace insécable, U+00A0. */
const NBSP = '\u00a0';

/** Un programme fictif nommé `name` : ses lignes, précédées de son IDENTIFICATION DIVISION. */
function program(name: string, lines: readonly string[]): string {
  return text(['       IDENTIFICATION DIVISION.', `       PROGRAM-ID. ${name}.`, ...lines]);
}

/** La chaîne d'états Avant 1, Après 1, Avant 2… en change sets à coller, chaque texte nommé PGMTST1. */
function changeSets(states: readonly (readonly string[])[]): { before: string; after: string }[] {
  const pairs = [];
  for (let i = 0; i < states.length; i += 2) pairs.push({ before: program('PGMTST1', states[i]!), after: program('PGMTST1', states[i + 1]!) });
  return pairs;
}

test.describe('boutons de correction', () => {
  test('une paire inversée : un point orange sur ses deux états et sur la ligne de la source, et « Échanger Avant et Après » la corrige', async ({ app, page }) => {
    const alert =
      'Change set 2 : Avant et Après inversés ? Les échanger ferait passer les écarts tiers voisins de 5 lignes à 1. ' +
      'Sinon, ce change set défait peut-être un écart tiers.';
    await app.open();
    await app.pasteChain(changeSets(INVERTED_PAIR));

    // Le texte de l'alerte au survol de chaque état concerné, et seulement d'eux.
    await expect(app.state(2, 'Avant')).toHaveAttribute('title', alert);
    await expect(app.state(2, 'Après')).toHaveAttribute('title', alert);
    await expect(app.state(1, 'Après')).toHaveAttribute('title', 'Change set 1 — Après');
    await expect(app.state(3, 'Avant')).toHaveAttribute('title', 'Change set 3 — Avant');
    await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName(/, 1 alerte$/);
    await expect(app.sourceRow('PGMTST1')).toContainText('!');
    // Non bloquante : le diff net est calculé.
    await expect(app.difference(1)).toBeVisible();

    // Le texte en clair dans l'étape, avec le bouton qui corrige.
    await app.state(2, 'Après').click();
    await expect(page.getByText(alert)).toBeVisible();
    await page.getByRole('button', { name: 'Échanger Avant et Après' }).click();

    await expect(app.gap(1)).toHaveText('+1 / −0');
    await expect(app.gap(2)).toHaveText('connectés');
    await expect(app.state(2, 'Avant')).toHaveAttribute('title', 'Change set 2 — Avant');
    await expect(page.getByText(alert)).toHaveCount(0);
    await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName(/chevauchements?$/);
    await expect(page.getByRole('status').filter({ hasText: 'Change set 2 : Avant et Après échangés.' })).toBeVisible();

    // « Annuler » remet les textes où ils étaient, et l'alerte revient.
    await page.getByRole('button', { name: 'Annuler' }).click();
    await expect(app.state(2, 'Avant')).toHaveAttribute('title', alert);
    await expect(app.gap(1)).toHaveText('+2 / −1');
  });

  test('deux change sets dans le désordre : « Échanger les change sets 2 et 3 » les remet dans l’ordre', async ({ app, page }) => {
    const alert = 'Change sets 2 et 3 dans le désordre ? Les échanger ferait passer les écarts tiers voisins de 7 lignes à 1.';
    await app.open();
    await app.pasteChain(changeSets(OUT_OF_ORDER));

    for (const n of [2, 3]) {
      await expect(app.state(n, 'Avant')).toHaveAttribute('title', alert);
      await expect(app.state(n, 'Après')).toHaveAttribute('title', alert);
    }
    await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName(/, 1 alerte$/);

    await app.state(3, 'Avant').click();
    await expect(page.getByText(alert)).toBeVisible();
    await page.getByRole('button', { name: 'Échanger les change sets 2 et 3' }).click();

    await expect(app.gap(1)).toHaveText('+1 / −0');
    await expect(app.gap(2)).toHaveText('connectés');
    await expect(app.state(3, 'Avant')).toHaveAttribute('title', 'Change set 3 — Avant');
    await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName(/chevauchements?$/);
    await expect(page.getByRole('status').filter({ hasText: 'Change sets 2 et 3 échangés.' })).toBeVisible();
    await app.netDiffStep.click();
    await expect(app.difference(1)).toContainText('STOP RUN');
  });
});

test.describe('une alerte par contrôle, sur l’état du texte en cause', () => {
  const B = '           ';
  const cases = [
    {
      what: 'tabulation et espace insécable',
      before: program('PGMTST1', PGM0_LINES),
      after: program('PGMTST1', PGM0_LINES.with(9, `${B}MOVE ZERO\tTO WS-CPT`).with(21, `${B}DISPLAY${NBSP}WS-ERR`)),
      states: [[1, 'Après']],
      alert:
        "Après 1 : une tabulation (ligne 12) et un espace insécable (ligne 24) : la copie n'est pas celle attendue, " +
        'et ces caractères comptent comme des différences.',
    },
    {
      what: 'texte au-delà de la colonne 72',
      before: program('PGMTST1', PGM0_LINES.with(3, `${PGM0_LINES[3]!.padEnd(72)}T0007`)),
      after: program('PGMTST1', ADD_2),
      states: [[1, 'Avant']],
      alert: 'Avant 1 : 1 ligne a du texte au-delà de la colonne 72, ignoré par la comparaison (ligne 6).',
    },
    {
      what: 'copie décalée',
      before: program('PGMTST1', PGM0_LINES),
      after: text(['       IDENTIFICATION DIVISION.', '       PROGRAM-ID. PGMTST1.', ...ADD_2].map((line) => line.slice(6))),
      states: [[1, 'Après']],
      alert: 'Après 1 : copie décalée ? 3 commentaires ont leur * en colonne 1 au lieu de 7 (ligne 9, …) : les colonnes comparées seraient fausses.',
    },
    {
      what: 'change set vide',
      before: program('PGMTST1', PGM0_LINES),
      after: program('PGMTST1', PGM0_LINES),
      states: [
        [1, 'Avant'],
        [1, 'Après'],
      ],
      alert: 'Change set 1 vide : son Avant et son Après sont identiques. Le même texte a-t-il été collé deux fois ?',
    },
  ] as const;

  for (const { what, before, after, states, alert } of cases) {
    test(what, async ({ app, page }) => {
      await app.open();
      await app.pasteChangeSet(before, after);

      for (const [n, side] of states) await expect(app.state(n, side)).toHaveAttribute('title', alert);
      await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName(/, 1 alerte$/);
      // Toutes les alertes de la source, à l'étape « Diff net », dans le panneau.
      await expect(app.input.getByText(alert)).toBeVisible();
      const [n, side] = states[0];
      await app.state(n, side).click();
      await expect(page.getByText(alert)).toBeVisible();
    });
  }
});

test.describe('un Avant qui ressemble trop peu à l’Après précédent', () => {
  /** Un autre programme fictif, sans nom, qui ne partage avec PGM0 que PROCEDURE DIVISION, GOBACK et un point. */
  const OTHER = ['       PROCEDURE DIVISION.', '       0000-AUTRE.', '           CALL "SOUSPGM"', '           GOBACK', '           .'];

  test('une alerte sur l’Avant, sauf si son nom diffère déjà : seul l’avertissement de nom s’affiche alors', async ({ app }) => {
    const unlike = "L'Avant 2 ressemble trop peu à l'Après 1 (20 % de lignes en commun) : collé dans la mauvaise source, ou un change set oublié ?";
    const misnamed = 'Ce texte porte le nom PGMAUTRE, pas PGMTST1 : est-il collé dans la bonne source ?';
    await app.open();
    await app.pasteChain([
      { before: program('PGMTST1', PGM0_LINES), after: program('PGMTST1', ADD_2) },
      { before: text(OTHER), after: text(OTHER.with(3, '           STOP RUN')) },
    ]);

    await expect(app.state(2, 'Avant')).toHaveAttribute('title', unlike);
    await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName(/, 1 alerte$/);

    await app.replace(2, 'Avant', program('PGMAUTRE', OTHER));
    await expect(app.state(2, 'Avant')).toHaveAttribute('title', misnamed);
    await expect(app.sourceRow('PGMTST1')).toHaveAccessibleName(/, 1 alerte$/);
  });
});

test('au-delà de 100 Mo collés dans la session, une alerte non bloquante sur le texte qui les dépasse', async ({ app, page }) => {
  // Deux sources de 60 Mo chacune : 1 935 483 lignes de 31 caractères, fin de ligne comprise, après PROCEDURE DIVISION.
  test.slow();
  const alert = 'Volume total collé au-delà de 100 Mo (120 Mo avec ce texte) : le calcul peut ralentir.';
  await app.open();
  await app.pasteRepeated(app.zone, '       PROCEDURE DIVISION.', '           MOVE ZERO TO WS-CPT', 1_935_483);
  await app.sourceName.fill('PGMVOL1');
  await expect(app.state(1, 'Avant')).toHaveAttribute('title', 'Change set 1 — Avant');

  await app.addSource();
  await app.pasteRepeated(app.zone, '       PROCEDURE DIVISION.', '           MOVE ZERO TO WS-CPT', 1_935_483);
  await app.sourceName.fill('PGMVOL2');

  await expect(app.state(1, 'Avant')).toHaveAttribute('title', alert);
  await app.state(1, 'Avant').click();
  await expect(page.getByText(alert)).toBeVisible();
  await expect(app.sourceRow('PGMVOL2')).toHaveAccessibleName(/, 1 alerte$/);
  await expect(app.sourceRow('PGMVOL1')).not.toHaveAccessibleName(/alerte/);
  // Non bloquante : l'assistant demande l'Après 1.
  await page.getByRole('button', { name: 'Suivant →' }).click();
  await expect(app.zone).toHaveAccessibleName('Change set 1 — Après');
});
