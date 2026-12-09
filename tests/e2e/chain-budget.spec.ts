// Budget du diff net dans le Worker de l'application construite (spec, story 110) : 10 change sets sur
// 50 000 lignes en moins de 2 s. La chaîne est fabriquée dans le Worker lui-même, puis confiée à son
// gestionnaire de messages, comme le ferait la page : la mesure comprend le calcul et l'envoi du résultat.
// Comme les autres mesures (@perf), elle tourne dans une passe à un seul worker Playwright.

import { expect, test } from './fixtures.ts';

test('10 change sets sur 50 000 lignes : le diff net se calcule en moins de 2 s dans le Worker', { tag: '@perf' }, async ({ app, page }) => {
  const created = page.waitForEvent('worker');
  await app.open();
  const worker = await created;

  const { ms, changeSets } = await worker.evaluate(() => {
    // COBOL synthétique (ADR-0002), tiré d'un générateur à graine (mulberry32).
    let seed = 42;
    const random = () => {
      seed = (seed + 0x6d2b79f5) >>> 0;
      let t = seed;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const names = ['WS-CLIENT', 'WS-COMPTE', 'WS-LIB', 'WS-CPT', 'WS-ERR', 'WS-TOTAL'];
    const name = () => names[Math.floor(random() * names.length)];
    const statement = () => {
      const r = random();
      if (r < 0.3) return `           MOVE SPACES TO ${name()}`;
      if (r < 0.5) return `           MOVE ZERO TO ${name()}`;
      if (r < 0.6) return '           PERFORM 9000-ERREUR';
      return `           ADD 1 TO ${name()}`;
    };
    let state = ['       PROCEDURE DIVISION.'];
    for (let n = 1; state.length < 50_000; n++) {
      state.push(`       P${String(n).padStart(5, '0')}-TRAITER.`);
      for (let k = Math.floor(random() * 5); k >= 0; k--) state.push(statement());
      state.push('           .', '      *');
    }
    // Chaque change set et chaque écart tiers : 200 lignes insérées, supprimées ou remplacées.
    const states = [state];
    for (let transition = 1; transition < 20; transition++) {
      const next = [...state];
      for (let edit = 0; edit < 200; edit++) {
        const at = 1 + Math.floor(random() * (next.length - 1));
        const r = random();
        if (r < 0.3) next.splice(at, 0, statement());
        else if (r < 0.6) next.splice(at, 1);
        else next[at] = statement();
      }
      states.push((state = next));
    }
    const text = (lines: string[]) => `${lines.join('\n')}\n`;
    const chain = { changeSets: [] as { before: string; after: string }[] };
    for (let k = 0; k < states.length; k += 2) chain.changeSets.push({ before: text(states[k]!), after: text(states[k + 1]!) });

    const onMessage = self.onmessage as (event: { data: unknown }) => void;
    // La demande telle que la page l'envoie : chaque texte de la chaîne, Avant 1, Après 1, Avant 2…, et son origine.
    const texts = chain.changeSets.flatMap(({ before, after }) => [before, after]);
    const origins = texts.map(() => 'pasted');
    const options = { ignoreWhitespace: false, ignoreCase: false };
    const start = performance.now();
    // Un identifiant qu'aucune demande de la page ne porte : la page ignore la réponse.
    onMessage({ data: { kind: 'net-diff', id: -1, states: texts, origins, options } });
    return { ms: performance.now() - start, changeSets: chain.changeSets.length };
  });

  console.log(`Budget du diff net dans le Worker (${test.info().project.name}) : ${Math.round(ms)} ms`);
  expect(changeSets).toBe(10);
  expect(ms).toBeLessThan(2_000);
});
