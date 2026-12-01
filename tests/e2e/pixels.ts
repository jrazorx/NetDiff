// Ce que le relecteur voit à l'écran : les couleurs des pixels d'une capture Playwright.
// Les cadres, les voiles et les traits sont dessinés par-dessus les cellules : seule la capture dit ce
// qui est réellement peint. Décodeur PNG minimal (8 bits, RVB ou RVBA, sans entrelacement), celui que
// produit Chromium, pour ne pas ajouter de dépendance.

import type { Page } from '@playwright/test';
import { inflateSync } from 'node:zlib';

export type Rgb = readonly [number, number, number];

/** `#16301f` → [22, 48, 31]. */
export function rgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

/** La couleur obtenue en peignant `color`, d'opacité `alpha`, par-dessus `under`. */
export function blend(under: Rgb, color: Rgb, alpha: number): Rgb {
  return [0, 1, 2].map((i) => Math.round(under[i]! + (color[i]! - under[i]!) * alpha)) as unknown as Rgb;
}

/** Vrai si les deux couleurs ne diffèrent pas de plus de `tolerance` sur chaque composante. */
export function near(a: Rgb, b: Rgb, tolerance = 2): boolean {
  return a.every((value, i) => Math.abs(value - b[i]!) <= tolerance);
}

/** Les pixels de la zone (x, y, largeur, hauteur) de la page, rangée par rangée. */
export async function pixels(page: Page, x: number, y: number, width = 1, height = 1): Promise<Rgb[][]> {
  const clip = { x: Math.floor(x), y: Math.floor(y), width, height };
  return decodePng(await page.screenshot({ clip, animations: 'disabled', caret: 'hide' }));
}

/** La couleur du pixel (x, y) de la page. */
export async function colorAt(page: Page, x: number, y: number): Promise<Rgb> {
  return (await pixels(page, x, y))[0]![0]!;
}

/** Les couleurs distinctes de la zone, en `#rrggbb`. */
export async function colorsIn(page: Page, x: number, y: number, width: number, height: number): Promise<Set<string>> {
  const rows = await pixels(page, x, y, width, height);
  return new Set(rows.flat().map(hex));
}

export function hex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

function decodePng(png: Buffer): Rgb[][] {
  let width = 0;
  let height = 0;
  let channels = 0;
  const data: Buffer[] = [];
  for (let offset = 8; offset < png.length; ) {
    const length = png.readUInt32BE(offset);
    const type = png.toString('latin1', offset + 4, offset + 8);
    const chunk = png.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = chunk.readUInt32BE(0);
      height = chunk.readUInt32BE(4);
      const [bitDepth, colorType, , , interlace] = chunk.subarray(8);
      channels = colorType === 6 ? 4 : colorType === 2 ? 3 : 0;
      if (bitDepth !== 8 || !channels || interlace !== 0) throw new Error('Format PNG non pris en charge.');
    }
    if (type === 'IDAT') data.push(chunk);
    offset += 12 + length;
  }

  const raw = inflateSync(Buffer.concat(data));
  const stride = width * channels;
  const rows: Rgb[][] = [];
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const filter = raw[start]!;
    const line = Uint8Array.from(raw.subarray(start + 1, start + 1 + stride));
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? line[i - channels]! : 0;
      const upLeft = i >= channels ? previous[i - channels]! : 0;
      line[i] = (line[i]! + predict(filter, left, previous[i]!, upLeft)) & 0xff;
    }
    rows.push(Array.from({ length: width }, (_, x) => [line[x * channels]!, line[x * channels + 1]!, line[x * channels + 2]!] as const));
    previous = line;
  }
  return rows;
}

/** Les filtres PNG (RFC 2083, § 6). */
function predict(filter: number, left: number, up: number, upLeft: number): number {
  switch (filter) {
    case 0:
      return 0;
    case 1:
      return left;
    case 2:
      return up;
    case 3:
      return (left + up) >> 1;
    case 4: {
      const p = left + up - upLeft;
      const [pa, pb, pc] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - upLeft)];
      return pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
    }
    default:
      throw new Error(`Filtre PNG inconnu : ${filter}`);
  }
}

/** `#4cc276` → `rgb(76, 194, 118)`, la forme des couleurs calculées par le navigateur. */
export function cssColor(hex: string): string {
  return `rgb(${rgb(hex).join(', ')})`;
}
