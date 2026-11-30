// Un côté du diff ligne à ligne, en tableaux typés : une source de 50 000 lignes y tient en
// quelques centaines de Kio, quel que soit le nombre de change sets.

import { lineKey } from './line-key';

export interface DiffSide {
  /** L'identifiant de la clé de chaque ligne : deux lignes ont le même identifiant si leurs clés sont égales. */
  readonly ids: Int32Array;
  /** L'indentation de la clé de chaque ligne (une tabulation va au multiple de 8 suivant), -1 si elle est blanche. */
  readonly indents: Int16Array;
  /** 1 pour une ligne supprimée (côté base) ou ajoutée (côté Après), 0 pour une ligne inchangée. */
  readonly changed: Uint8Array;
}

/** Au-delà, l'indentation ne départage plus rien. */
const MAX_INDENT = 200;

/** Prépare les deux côtés d'un diff : les clés égales reçoivent le même identifiant, de 0 à `idCount - 1`. */
export function prepareSides(
  baseLines: readonly string[],
  afterLines: readonly string[],
): { base: DiffSide; after: DiffSide; idCount: number } {
  const ids = new Map<string, number>();
  const prepare = (lines: readonly string[]): DiffSide => {
    const side: DiffSide = {
      ids: new Int32Array(lines.length),
      indents: new Int16Array(lines.length),
      changed: new Uint8Array(lines.length),
    };
    lines.forEach((line, index) => {
      const key = lineKey(line);
      let id = ids.get(key);
      if (id === undefined) {
        id = ids.size;
        ids.set(key, id);
      }
      side.ids[index] = id;
      side.indents[index] = indentOf(key);
    });
    return side;
  };
  const base = prepare(baseLines);
  const after = prepare(afterLines);
  return { base, after, idCount: ids.size };
}

function indentOf(key: string): number {
  let indent = 0;
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i);
    if (c === 0x20) indent += 1;
    else if (c === 0x09) indent += 8 - (indent % 8);
    else if (c !== 0x0b && c !== 0x0c && c !== 0x0d) return indent;
    if (indent >= MAX_INDENT) return MAX_INDENT;
  }
  return -1;
}
