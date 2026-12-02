// COBOL synthétique uniquement (ADR-0002) : le cas pb1 de la spec v1.1 (stories 1 à 6). Dans un
// `IF WS-INIT = 1`, le Work Item ajoute un bloc `IF … END-IF` sous un autre qui finit par les mêmes
// lignes (`PERFORM ERR-Prc`, `END-IF`) : l'ajout peut glisser de deux lignes vers le haut. Plus haut dans
// la source, des lignes de même texte sont indentées autrement que celles des deux blocs.

/** Une instruction en colonne `column`. */
export function at(column: number, statement: string): string {
  return `${' '.repeat(column - 1)}${statement}`;
}

/** Plus haut dans la source, une ligne `PERFORM ERR-Prc` et un `END-IF` en Colonne B, moins indentés que ceux des blocs. */
export const LESS_INDENTED = [at(12, "IF WS-FIN = 'O'"), at(15, 'MOVE 1 TO WS-RC'), at(12, 'END-IF'), at(12, 'PERFORM ERR-Prc')];

/** Plus haut dans la source, le premier `END-IF`, plus indenté que tous les autres. */
export const MORE_INDENTED_FIRST = [
  at(12, "IF WS-FIN = 'O'"),
  at(15, 'EVALUATE WS-CODE'),
  at(18, "WHEN 'A'"),
  at(21, 'IF WS-X = 1'),
  at(24, 'IF WS-Y = 1'),
  at(27, 'MOVE 1 TO WS-Z'),
  at(24, 'END-IF'),
  at(21, 'END-IF'),
  at(15, 'END-EVALUATE'),
  at(12, 'END-IF'),
];

/** Un bloc d'erreur imbriqué dans `IF WS-INIT = 1`, qui finit par les deux lignes `ending`. */
function errorBlock(condition: string, code: string, ending: readonly string[]): string[] {
  return [at(15, `IF ${condition}`), at(18, `MOVE '${code}' TO WS-ERR`), at(18, ending[0]!), at(15, ending[1]!)];
}

export interface Pb1Pair {
  readonly before: readonly string[];
  readonly after: readonly string[];
  /** Les lignes de l'Après que le Work Item a ajoutées, du séparateur au second END-IF, insérées en `start` dans la base. */
  readonly added: { readonly start: number; readonly end: number };
}

/**
 * La base, avec `upper` dans 0000-PRINCIPAL et un bloc d'erreur dans 1000-INIT, et l'Après qui ajoute sous
 * ce bloc `separator` puis un second bloc, qui finit par `ending`.
 */
export function pb1Pair(upper: readonly string[], separator: readonly string[], ending: readonly string[] = ['PERFORM ERR-Prc', 'END-IF']): Pb1Pair {
  const principal = ['       PROCEDURE DIVISION.', '       0000-PRINCIPAL.', at(12, 'PERFORM 1000-INIT'), ...upper, at(12, 'GOBACK'), at(12, '.'), '      *'];
  const init = [...principal, '       1000-INIT.', at(12, 'IF WS-INIT = 1'), ...errorBlock('WS-CODE = SPACES', 'E001', ['PERFORM ERR-Prc', 'END-IF'])];
  const tail = [at(12, 'END-IF'), at(12, '.'), '      *', '       ERR-Prc.', at(12, 'DISPLAY WS-ERR'), at(12, '.')];
  const added = [...separator, ...errorBlock('WS-DATE = SPACES', 'E002', ending)];
  return {
    before: [...init, ...tail],
    after: [...init, ...added, ...tail],
    added: { start: init.length, end: init.length + added.length },
  };
}
