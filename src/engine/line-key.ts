// La clé de comparaison d'une ligne COBOL en format fixe : ses colonnes 7 à 72, sans blancs de fin.
// Les colonnes 1-6 (zone de séquence) et 73-80 (zone d'identification) sont hors du format de
// référence d'IBM : elles ne doivent jamais créer de différence.

const FIRST_COLUMN = 7;
const LAST_COLUMN = 72;

/** Une paire de substitution UTF-16 : un caractère hors du plan de base, écrit sur deux unités. */
const SURROGATE = /[\uD800-\uDFFF]/;

/**
 * Les colonnes 7 à 72 de la ligne, comptées en caractères (une lettre accentuée occupe une colonne),
 * sans les espaces de fin. Une ligne vide, ou blanche dans ces colonnes, a pour clé la chaîne vide.
 */
export function lineKey(line: string): string {
  const columns = SURROGATE.test(line)
    ? Array.from(line).slice(FIRST_COLUMN - 1, LAST_COLUMN).join('')
    : line.slice(FIRST_COLUMN - 1, LAST_COLUMN);
  return trimTrailingSpaces(columns);
}

/** Seuls les espaces sont des blancs : une tabulation ou un espace insécable reste visible. */
function trimTrailingSpaces(text: string): string {
  let end = text.length;
  while (end > 0 && text.charCodeAt(end - 1) === 0x20) end--;
  return end === text.length ? text : text.slice(0, end);
}
