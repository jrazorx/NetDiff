// Les contrôles de saisie (spec, stories 36 à 42) : les erreurs de saisie probables d'une chaîne,
// signalées par des alertes qui ne bloquent jamais le calcul. Chaque alerte nomme les états de la chaîne
// qu'elle concerne : la page y pose un point orange dans la frise.

import { sideName, stateAt, type ChainStates } from './chain-states';
import type { ChainState, IdenticalChangeSetNote, InputAlert, TextLines } from './index';

/** La dernière colonne du format fixe que la comparaison lit : au-delà, la zone d'identification est ignorée. */
const LAST_COLUMN = 72;
/** La colonne de l'indicateur (la 7e), en indice à partir de 0. */
const INDICATOR = 6;
const ASTERISK = 0x2a;

/**
 * En deçà de cette ressemblance, un Avant ressemble trop peu à l'Après précédent. La ressemblance de deux
 * textes est la part de leurs lignes qui se correspondent dans leur diff : 2 × lignes communes / (lignes
 * de l'un + lignes de l'autre), le ratio de difflib (Python). 0,5 est le seuil du prototype de la
 * recherche et celui de git pour reconnaître un fichier renommé (50 % de similarité) ; à éprouver
 * pendant la recette.
 */
export const MIN_RESEMBLANCE = 0.5;

/**
 * « Beaucoup plus petits » : un échange (de l'Avant et de l'Après d'un change set, ou de deux change sets
 * consécutifs) est suggéré s'il divise par plus de 2 la taille des écarts tiers voisins (lignes ajoutées et
 * supprimées), comme dans le prototype de la recherche. Un tiers qui réécrit des lignes du Work Item ne la
 * divise au plus que par 2 ; une réécriture qui défait un écart tiers, ou que le tiers défait, la divise
 * davantage : le message le dit. À éprouver pendant la recette.
 */
export const SWAP_GAIN = 2;

/** Ce que les contrôles de saisie relèvent sur une chaîne : des alertes, et des notes qui n'en sont pas. */
export interface InputChecks {
  readonly alerts: InputAlert[];
  readonly notes: IdenticalChangeSetNote[];
}

export function inputChecks(states: ChainStates): InputChecks {
  const alerts: InputAlert[] = [];
  const notes: IdenticalChangeSetNote[] = [];
  let scan: TextScan | null = null;
  for (let index = 0; index < 2 * states.changeSets; index++) {
    const text = states.text(index);
    if (text === undefined) continue;
    // Un texte identique à l'état précédent n'est lu qu'une fois ; ses alertes valent pour les deux états.
    if (!states.sameAsPrevious(index) || !scan) scan = scanText(text);
    alerts.push(...textAlerts(stateAt(index), scan));
  }
  // Un texte vide à l'Avant 1 (une source créée) ou au dernier Après (une source supprimée) est un état
  // voulu : son change set n'est pas vide par erreur, ni à noter comme identique.
  const intended = (state: number) => (state === 0 || state === 2 * states.changeSets - 1) && states.text(state) === '';
  for (let changeSet = 1; changeSet <= states.changeSets; changeSet++) {
    const before = 2 * changeSet - 2;
    if (states.text(before) === undefined || states.text(before + 1) === undefined) continue;
    if (intended(before) || intended(before + 1) || !states.same(before, before + 1)) continue;
    // Importé, le même texte n'a pas été collé deux fois : le change set n'a rien changé au texte.
    if (states.nonePasted(before, before + 1)) notes.push(identicalChangeSet(changeSet));
    else alerts.push(emptyChangeSet(changeSet));
  }
  for (let changeSet = 2; changeSet <= states.changeSets; changeSet++) {
    const before = 2 * changeSet - 2;
    if (states.text(before - 1) === undefined || states.text(before) === undefined) continue;
    const similarity = resemblance(states, before - 1, before);
    if (similarity < MIN_RESEMBLANCE) alerts.push(lowResemblance(changeSet, similarity, states.nonePasted(before)));
  }
  alerts.push(...suggestedSwaps(states).map(swapAlert));
  return { alerts, notes };
}

/** Un échange qui rendrait les écarts tiers voisins beaucoup plus petits. */
interface Swap {
  /** Le change set dont l'Avant et l'Après sont à échanger, ou les deux change sets consécutifs à échanger. */
  readonly changeSets: readonly [number] | readonly [number, number];
  /** La taille des écarts tiers voisins, telle quelle et après l'échange. */
  readonly gapLines: number;
  readonly swappedGapLines: number;
}

/** Deux états à comparer : un écart tiers, de l'Après d'un change set à l'Avant du suivant. */
type Gap = readonly [from: number, to: number];

/**
 * Les échanges que les écarts tiers suggèrent, sans conflit : quand deux échanges touchent un même change
 * set, seul celui qui réduit le plus les écarts est gardé.
 */
function suggestedSwaps(states: ChainStates): Swap[] {
  const candidates: Swap[] = [];
  const has = (state: number) => state >= 0 && states.text(state) !== undefined;
  for (let changeSet = 1; changeSet <= states.changeSets; changeSet++) {
    const before = 2 * changeSet - 2;
    const after = before + 1;
    if (!has(before) || !has(after)) continue;
    // Échanger l'Avant et l'Après : l'Après précédent mène à l'Après, l'Avant mène à l'Avant suivant.
    const current: Gap[] = [];
    const swapped: Gap[] = [];
    if (has(before - 1)) {
      current.push([before - 1, before]);
      swapped.push([before - 1, after]);
    }
    if (has(after + 1)) {
      current.push([after, after + 1]);
      swapped.push([before, after + 1]);
    }
    // Les noms de fichiers d'un change set importé disent lequel est l'Avant : il ne peut pas être inversé.
    const pair = states.nonePasted(before, after) ? null : evaluate(states, [changeSet], current, swapped);
    if (pair) candidates.push(pair);

    // Échanger ce change set et le suivant.
    const nextBefore = after + 1;
    if (!has(nextBefore) || !has(nextBefore + 1)) continue;
    const nextAfter = nextBefore + 1;
    const currentOrder: Gap[] = [[after, nextBefore]];
    const swappedOrder: Gap[] = [[nextAfter, before]];
    if (has(before - 1)) {
      currentOrder.push([before - 1, before]);
      swappedOrder.push([before - 1, nextBefore]);
    }
    if (has(nextAfter + 1)) {
      currentOrder.push([nextAfter, nextAfter + 1]);
      swappedOrder.push([after, nextAfter + 1]);
    }
    const order = evaluate(states, [changeSet, changeSet + 1], currentOrder, swappedOrder);
    if (order) candidates.push(order);
  }
  candidates.sort((a, b) => a.swappedGapLines / a.gapLines - b.swappedGapLines / b.gapLines || b.gapLines - a.gapLines);
  const kept: Swap[] = [];
  for (const candidate of candidates) {
    if (!kept.some((swap) => swap.changeSets.some((changeSet) => candidate.changeSets.includes(changeSet)))) kept.push(candidate);
  }
  return kept;
}

/**
 * L'échange, s'il divise par plus de `SWAP_GAIN` la taille des écarts tiers voisins. La borne inférieure
 * linéaire de chaque diff écarte presque tous les échanges sans calculer un seul diff ; les autres sont
 * vérifiés par les diffs exacts.
 */
function evaluate(states: ChainStates, changeSets: Swap['changeSets'], current: readonly Gap[], swapped: readonly Gap[]): Swap | null {
  if (current.length === 0) return null;
  let gapLines = 0;
  for (const [from, to] of current) gapLines += states.size(from, to);
  if (gapLines === 0) return null;
  const bounds = swapped.map(([from, to]) => ({ from, to, atLeast: states.sizeAtLeast(from, to) }));
  let swappedGapLines = bounds.reduce((total, { atLeast }) => total + atLeast, 0);
  if (SWAP_GAIN * swappedGapLines >= gapLines) return null;
  // Un texte sans rapport avec ses voisins (collé depuis une autre source) n'est pas un texte mal placé :
  // l'Avant et l'Après de chaque change set échangé doivent se ressembler.
  if (changeSets.some((changeSet) => resemblance(states, 2 * changeSet - 2, 2 * changeSet - 1) < MIN_RESEMBLANCE)) return null;
  // Sur des lignes très répétitives, la borne écarte moins : chaque borne est remplacée par la taille exacte,
  // la plus grande d'abord, jusqu'à pouvoir conclure.
  for (const { from, to, atLeast } of bounds.sort((a, b) => b.atLeast - a.atLeast)) {
    swappedGapLines += states.size(from, to) - atLeast;
    if (SWAP_GAIN * swappedGapLines >= gapLines) return null;
  }
  return { changeSets, gapLines, swappedGapLines };
}

function swapAlert({ changeSets, gapLines, swappedGapLines }: Swap): InputAlert {
  const reduction = `Les échanger ferait passer les écarts tiers voisins de ${count(gapLines, 'ligne')} à ${swappedGapLines}.`;
  const statesOf = (changeSet: number): ChainState[] => [
    { changeSet, side: 'before' },
    { changeSet, side: 'after' },
  ];
  if (changeSets.length === 1) {
    const [changeSet] = changeSets;
    return {
      kind: 'inverted-pair',
      changeSet,
      gapLines,
      swappedGapLines,
      states: statesOf(changeSet),
      message: `Change set ${changeSet} : Avant et Après inversés ? ${reduction} Sinon, ce change set défait peut-être un écart tiers.`,
    };
  }
  const [first, second] = changeSets;
  return {
    kind: 'change-sets-out-of-order',
    changeSets: [first, second],
    gapLines,
    swappedGapLines,
    states: [...statesOf(first), ...statesOf(second)],
    message: `Change sets ${first} et ${second} dans le désordre ? ${reduction}`,
  };
}

/** Ce que la lecture d'un texte collé y relève, ligne à ligne. */
interface TextScan {
  /**
   * Les commentaires dont le `*` est en colonne 1 et non en colonne 7, quand ils sont plus nombreux que les
   * commentaires en colonne 7 : une copie commencée en colonne 7, qui a perdu les colonnes 1 à 6.
   */
  readonly shiftedComments: Occurrences;
  /** Les lignes qui ont du texte au-delà de la colonne 72. */
  readonly beyondColumn72: Occurrences;
  /** Les lignes qui ont une tabulation, et celles qui ont un espace insécable (U+00A0). */
  readonly tabs: Occurrences;
  readonly nonBreakingSpaces: Occurrences;
}

type Occurrences = TextLines;

const NONE: Occurrences = { lines: 0, firstLine: 0 };

/** Des lignes relevées une à une. */
class Tally {
  lines = 0;
  firstLine = 0;

  add(line: number): void {
    if (this.lines++ === 0) this.firstLine = line;
  }

  get occurrences(): Occurrences {
    return this.lines === 0 ? NONE : { lines: this.lines, firstLine: this.firstLine };
  }
}

function scanText(text: string): TextScan {
  const beyond = new Tally();
  // Une source collée depuis RDz n'a ni tabulation ni espace insécable : on ne les cherche ligne à ligne
  // que si le texte en contient.
  const tabs = text.includes('\t') ? new Tally() : null;
  const nonBreakingSpaces = text.includes('\u00a0') ? new Tally() : null;
  const shiftedComments = new Tally();
  let comments = 0;
  let line = 0;
  for (let start = 0; start < text.length; ) {
    line++;
    const newline = text.indexOf('\n', start);
    const lineEnd = newline === -1 ? text.length : newline;
    const end = lineEnd > start && text.charCodeAt(lineEnd - 1) === 0x0d ? lineEnd - 1 : lineEnd;
    // Un `*` en colonne 7 fait un commentaire ; en colonne 1 seulement, celui d'une copie d\u00e9cal\u00e9e.
    if (end - start > INDICATOR && text.charCodeAt(start + INDICATOR) === ASTERISK) comments++;
    else if (end > start && text.charCodeAt(start) === ASTERISK) shiftedComments.add(line);
    if (end - start > LAST_COLUMN && hasTextBeyondLastColumn(text, start, end)) beyond.add(line);
    if (tabs && includesBetween(text, '\t', start, end)) tabs.add(line);
    if (nonBreakingSpaces && includesBetween(text, '\u00a0', start, end)) nonBreakingSpaces.add(line);
    start = lineEnd + 1;
  }
  return {
    // \u00ab surtout en colonne 1 \u00bb : plus de commentaires d\u00e9cal\u00e9s que de commentaires en colonne 7.
    shiftedComments: shiftedComments.lines > comments ? shiftedComments.occurrences : NONE,
    beyondColumn72: beyond.occurrences,
    tabs: tabs?.occurrences ?? NONE,
    nonBreakingSpaces: nonBreakingSpaces?.occurrences ?? NONE,
  };
}

function includesBetween(text: string, character: string, start: number, end: number): boolean {
  const at = text.indexOf(character, start);
  return at !== -1 && at < end;
}

/**
 * Vrai si la ligne `text[start, end)` a un caractère autre qu'un espace au-delà de la colonne 72, les
 * colonnes comptées en caractères (une lettre accentuée, ou un caractère écrit sur deux unités UTF-16,
 * occupe une colonne), comme la clé de comparaison.
 */
function hasTextBeyondLastColumn(text: string, start: number, end: number): boolean {
  let column = 0;
  for (let i = start; i < end; i++) {
    const c = text.charCodeAt(i);
    // La seconde unité d'une paire de substitution est dans la colonne de la première.
    if (c >= 0xdc00 && c <= 0xdfff) continue;
    if (++column > LAST_COLUMN && c !== 0x20) return true;
  }
  return false;
}

function textAlerts(state: ChainState, scan: TextScan): InputAlert[] {
  const alerts: InputAlert[] = [];
  const comments = scan.shiftedComments;
  if (comments.lines > 0) {
    alerts.push({
      kind: 'shifted-copy',
      state,
      comments,
      states: [state],
      message:
        `${stateName(state)} : copie décalée ? ${count(comments.lines, 'commentaire a son', 'commentaires ont leur')} * ` +
        `en colonne 1 au lieu de 7 (${where(comments.lines, comments.firstLine)}) : les colonnes comparées seraient fausses.`,
    });
  }
  const { lines, firstLine } = scan.beyondColumn72;
  if (lines > 0) {
    alerts.push({
      kind: 'beyond-column-72',
      state,
      lines,
      firstLine,
      states: [state],
      message:
        `${stateName(state)} : ${count(lines, 'ligne a', 'lignes ont')} du texte au-delà de la colonne 72, ` +
        `ignoré par la comparaison (${where(lines, firstLine)}).`,
    });
  }
  const { tabs, nonBreakingSpaces } = scan;
  if (tabs.lines > 0 || nonBreakingSpaces.lines > 0) {
    const found = [
      tabs.lines > 0 && characters(tabs, 'une tabulation', 'des tabulations'),
      nonBreakingSpaces.lines > 0 && characters(nonBreakingSpaces, 'un espace insécable', 'des espaces insécables'),
    ].filter(Boolean);
    alerts.push({
      kind: 'unexpected-characters',
      state,
      tabs,
      nonBreakingSpaces,
      states: [state],
      message:
        `${stateName(state)} : ${found.join(' et ')} : la copie n'est pas celle attendue, ` +
        'et ces caractères comptent comme des différences.',
    });
  }
  return alerts;
}

/** « une tabulation (ligne 10) », « des tabulations sur 15 lignes (ligne 3, …) ». */
function characters({ lines, firstLine }: Occurrences, one: string, many: string): string {
  return lines === 1 ? `${one} (ligne ${firstLine})` : `${many} sur ${lines} lignes (${where(lines, firstLine)})`;
}

/** La ressemblance de deux états : la part de leurs lignes qui se correspondent dans leur diff. Deux textes vides se ressemblent. */
function resemblance(states: ChainStates, a: number, b: number): number {
  const lines = states.length(a) + states.length(b);
  return lines === 0 ? 1 : (lines - states.size(a, b)) / lines;
}

/**
 * Un Avant collé a pu l'être dans la mauvaise source ; un Avant importé est à sa place d'après les noms du
 * dossier : entre lui et l'Après précédent, un change set manque peut-être.
 */
function lowResemblance(changeSet: number, resemblance: number, imported: boolean): InputAlert {
  return {
    kind: 'low-resemblance',
    changeSet,
    resemblance,
    states: [{ changeSet, side: 'before' }],
    message:
      `L'Avant ${changeSet} ressemble trop peu à l'Après ${changeSet - 1} (${Math.round(100 * resemblance)} % de lignes en commun) : ` +
      (imported ? 'un change set manque peut-être.' : 'collé dans la mauvaise source, ou un change set oublié ?'),
  };
}

function emptyChangeSet(changeSet: number): InputAlert {
  return {
    kind: 'empty-change-set',
    changeSet,
    states: [
      { changeSet, side: 'before' },
      { changeSet, side: 'after' },
    ],
    message: `Change set ${changeSet} vide : son Avant et son Après sont identiques. Le même texte a-t-il été collé deux fois ?`,
  };
}

function identicalChangeSet(changeSet: number): IdenticalChangeSetNote {
  return {
    kind: 'identical-change-set',
    changeSet,
    states: [
      { changeSet, side: 'before' },
      { changeSet, side: 'after' },
    ],
    message: `Change set ${changeSet} : Avant et Après identiques.`,
  };
}

/** « Avant 2 », « Après 1 ». */
function stateName({ changeSet, side }: ChainState): string {
  return `${sideName(side)} ${changeSet}`;
}

/** « ligne 4 », ou « ligne 4, … » quand d'autres lignes suivent. */
function where(lines: number, firstLine: number): string {
  return `ligne ${firstLine}${lines > 1 ? ', …' : ''}`;
}

function count(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n > 1 ? many : one}`;
}
