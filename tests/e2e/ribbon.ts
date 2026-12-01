// Le ruban de repères tel que le relecteur le voit, face au document affiché. Pour la navigation
// (navigation.spec.ts) et le repli du panneau (panel-fold.spec.ts), qui change la largeur du diff.

import type { Page } from '@playwright/test';

/**
 * Ce qui, dans le ruban, ne correspond pas au document affiché : le ruban doit longer la piste de
 * l'ascenseur, juste à sa droite (même haut, même hauteur que la zone visible), et chaque repère doit être
 * centré sur sa différence, à l'échelle de toute la hauteur du document, sans sortir du ruban. Vide si tout
 * concorde.
 */
export async function ribbonMismatches(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const ribbon = document.querySelector('nav[aria-label="Ruban de repères"]');
    const differences = [...document.querySelectorAll('[role=group][aria-label^="Différence "]')];
    // Tant que le Worker n'a pas répondu, une chaîne incomplète n'a pas encore de diff net.
    if (!ribbon || differences.length === 0) return ['pas encore de diff net'];
    const markers = [...ribbon.querySelectorAll('button[title^="Différence "]')];
    let scroller = differences[0]!.parentElement!;
    while (getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement!;
    const track = scroller.getBoundingClientRect();
    const box = ribbon.getBoundingClientRect();
    const mismatches: string[] = [];
    if (Math.abs(box.left - track.right) > 0.5) mismatches.push(`ruban : à ${box.left}, ascenseur jusqu'à ${track.right}`);
    if (Math.abs(box.top - track.top) > 0.5) mismatches.push(`ruban : haut ${box.top}, piste ${track.top}`);
    if (Math.abs(box.height - scroller.clientHeight) > 0.5) mismatches.push(`ruban : hauteur ${box.height}, piste ${scroller.clientHeight}`);
    if (markers.length !== differences.length) mismatches.push(`${markers.length} repères, ${differences.length} différences`);
    const scale = box.height / scroller.scrollHeight;
    differences.forEach((difference, i) => {
      const area = difference.getBoundingClientRect();
      const marker = markers[i]!.getBoundingClientRect();
      const center = (area.top - track.top + scroller.scrollTop + area.height / 2) * scale;
      const expected = Math.min(Math.max(center, marker.height / 2), box.height - marker.height / 2);
      const actual = marker.top - box.top + marker.height / 2;
      if (Math.abs(actual - expected) > 1) mismatches.push(`différence ${i + 1} : repère à ${actual}, attendu à ${expected}`);
    });
    return mismatches;
  });
}
