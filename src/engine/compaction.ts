// Compaction des différences : on fait glisser chaque groupe de lignes ajoutées ou supprimées
// (un *slider*) à la place où un relecteur l'attend, sans changer la taille du diff.
//
// Écrit d'après les descriptions publiées de la compaction de git (`xdl_change_compact`) :
// - le glissement et l'alignement sur l'autre côté, tels que les décrit le post-traitement
//   d'imara-diff (`postprocess.rs`, licence Apache-2.0, © Pascal Kuthe) ;
// - l'*indent heuristic* de Michael Haggerty (git 433860f, diff-slider-tools), avec les constantes
//   qu'il a réglées sur 6 668 sliders annotés à la main, reprises par imara-diff (`slider_heuristic.rs`) ;
// - le re-diff des groupes déplacés par le glissement, propre à histogram (git e417277, Yee Cheng Chin).
// Le code de git n'est pas recopié : une partie est sous LGPL.

import type { DiffSide } from './diff-side';

/** Un groupe de lignes changées consécutives d'un côté, [start, end). Il peut être vide. */
interface Group {
  start: number;
  end: number;
}

/** Re-diffe deux plages après glissement, en marquant les lignes changées de chaque côté. */
export type Rediff = (side: DiffSide, sideStart: number, sideEnd: number, other: DiffSide, otherStart: number, otherEnd: number) => void;

/**
 * Compacte les groupes de `side`, en s'appuyant sur les groupes de `other` qui leur correspondent.
 * À appeler pour chaque côté : la base d'abord, puis l'Après, comme le fait git.
 * Si `rediff` est fourni, un groupe que le glissement a déplacé ou fusionné est re-diffé contre son
 * vis-à-vis, pour ne pas laisser de lignes identiques marquées changées des deux côtés.
 */
export function compact(side: DiffSide, other: DiffSide, rediff?: Rediff): void {
  const g: Group = { start: 0, end: firstGroupEnd(side) };
  const go: Group = { start: 0, end: firstGroupEnd(other) };

  for (;;) {
    if (g.end > g.start) {
      const originalStart = g.start;
      const originalEnd = g.end;
      let earliestEnd: number;
      let endMatchingOther: number;
      let size: number;

      // Faire glisser le groupe tout en haut puis tout en bas, en fusionnant au passage les groupes
      // qu'il rencontre. Une fusion peut ouvrir de nouvelles positions : on recommence alors.
      do {
        size = g.end - g.start;
        endMatchingOther = -1;
        while (slideUp(side, g)) previousGroup(other, go);
        earliestEnd = g.end;
        if (go.end > go.start) endMatchingOther = g.end;
        while (slideDown(side, g)) {
          nextGroup(other, go);
          if (go.end > go.start) endMatchingOther = g.end;
        }
      } while (size !== g.end - g.start);

      if (g.end === earliestEnd) {
        // Le groupe ne peut pas glisser.
      } else if (endMatchingOther !== -1) {
        // Le groupe peut s'aligner sur un groupe de l'autre côté : on garde la position la plus basse
        // où c'est le cas, ce qui donne une modification plutôt qu'un ajout et une suppression séparés.
        while (go.end === go.start) {
          slideUp(side, g);
          previousGroup(other, go);
        }
      } else {
        const bestEnd = indentHeuristicEnd(side, g, earliestEnd);
        while (g.end > bestEnd) {
          slideUp(side, g);
          previousGroup(other, go);
        }
      }

      if (rediff && go.end > go.start && (g.start !== originalStart || g.end !== originalEnd)) {
        rediff(side, g.start, g.end, other, go.start, go.end);
      }
    }

    if (!nextGroup(side, g)) break;
    nextGroup(other, go);
  }
}

function firstGroupEnd(side: DiffSide): number {
  let end = 0;
  while (end < side.changed.length && side.changed[end]) end++;
  return end;
}

/** Passe au groupe suivant, au-delà de la ligne inchangée qui suit `g`. Faux en fin de texte. */
function nextGroup(side: DiffSide, g: Group): boolean {
  const changed = side.changed;
  if (g.end >= changed.length) return false;
  g.start = g.end + 1;
  g.end = g.start;
  while (g.end < changed.length && changed[g.end]) g.end++;
  return true;
}

/** Passe au groupe précédent, en deçà de la ligne inchangée qui précède `g`. Faux en début de texte. */
function previousGroup(side: DiffSide, g: Group): boolean {
  const changed = side.changed;
  if (g.start === 0) return false;
  g.end = g.start - 1;
  g.start = g.end;
  while (g.start > 0 && changed[g.start - 1]) g.start--;
  return true;
}

/** Remonte le groupe d'une ligne, si la ligne qui le précède égale sa dernière ligne. */
function slideUp(side: DiffSide, g: Group): boolean {
  const { ids, changed } = side;
  if (g.start === 0 || ids[g.start - 1] !== ids[g.end - 1]) return false;
  changed[--g.start] = 1;
  changed[--g.end] = 0;
  while (g.start > 0 && changed[g.start - 1]) g.start--;
  return true;
}

/** Descend le groupe d'une ligne, si la ligne qui le suit égale sa première ligne. */
function slideDown(side: DiffSide, g: Group): boolean {
  const { ids, changed } = side;
  if (g.end >= ids.length || ids[g.start] !== ids[g.end]) return false;
  changed[g.start++] = 0;
  changed[g.end++] = 1;
  while (g.end < changed.length && changed[g.end]) g.end++;
  return true;
}

// --- Indent heuristic -------------------------------------------------------------------------
// Pour chaque position possible du groupe, on note les deux coupures qu'elle crée (au-dessus de sa
// première ligne et au-dessous de sa dernière) d'après l'indentation des lignes voisines et les
// lignes blanches autour. Le groupe va à la position de meilleure note ; à égalité, la plus basse.
// L'indentation est celle de la clé de ligne, donc mesurée depuis la colonne 7.

const MAX_SLIDING = 100;
const MAX_BLANKS = 20;
const START_OF_FILE_PENALTY = 1;
const END_OF_FILE_PENALTY = 21;
const TOTAL_BLANK_WEIGHT = -30;
const POST_BLANK_WEIGHT = 6;
const RELATIVE_INDENT_PENALTY = -4;
const RELATIVE_INDENT_WITH_BLANK_PENALTY = 10;
const RELATIVE_OUTDENT_PENALTY = 24;
const RELATIVE_OUTDENT_WITH_BLANK_PENALTY = 17;
const RELATIVE_DEDENT_PENALTY = 23;
const RELATIVE_DEDENT_WITH_BLANK_PENALTY = 17;
const INDENT_WEIGHT = 60;

/** Une note de position : la somme des indentations effectives de ses coupures, et leurs pénalités. */
interface Score {
  effectiveIndent: number;
  penalty: number;
}

/** La fin de groupe retenue par l'indent heuristic, parmi les positions entre `earliestEnd` et `g.end`. */
function indentHeuristicEnd(side: DiffSide, g: Group, earliestEnd: number): number {
  const size = g.end - g.start;
  const highestEnd = Math.max(earliestEnd, g.end - size - 1, g.end - MAX_SLIDING);
  let best: Score | null = null;
  let bestEnd = g.end;
  for (let end = g.end; end >= highestEnd; end--) {
    const score: Score = { effectiveIndent: 0, penalty: 0 };
    addSplit(side, end, score);
    addSplit(side, end - size, score);
    if (best === null || compareScores(score, best) < 0) {
      best = score;
      bestEnd = end;
    }
  }
  return bestEnd;
}

/** Négatif si `a` est une meilleure position que `b`. */
function compareScores(a: Score, b: Score): number {
  return INDENT_WEIGHT * Math.sign(a.effectiveIndent - b.effectiveIndent) + (a.penalty - b.penalty);
}

/** Ajoute à `score` la note de la coupure placée juste avant la ligne `split`. */
function addSplit(side: DiffSide, split: number, score: Score): void {
  const { indents } = side;
  const count = indents.length;
  const endOfFile = split >= count;
  const indent = endOfFile ? -1 : indents[split];

  // Les lignes blanches au-dessus de la coupure, et l'indentation de la première ligne non blanche.
  let preBlank = 0;
  let preIndent = -1;
  for (let i = split - 1; i >= 0; i--) {
    if (indents[i] !== -1) {
      preIndent = indents[i];
      break;
    }
    if (++preBlank === MAX_BLANKS) {
      preIndent = 0;
      break;
    }
  }

  // Les lignes blanches qui suivent la ligne `split`, et l'indentation de la ligne non blanche d'après.
  let postBlank = 0;
  let postIndent = -1;
  for (let i = split + 1; i < count; i++) {
    if (indents[i] !== -1) {
      postIndent = indents[i];
      break;
    }
    if (++postBlank === MAX_BLANKS) {
      postIndent = 0;
      break;
    }
  }

  if (preIndent === -1 && preBlank === 0) score.penalty += START_OF_FILE_PENALTY;
  if (endOfFile) score.penalty += END_OF_FILE_PENALTY;

  const blankAfter = indent === -1 ? 1 + postBlank : 0;
  const totalBlank = preBlank + blankAfter;
  score.penalty += TOTAL_BLANK_WEIGHT * totalBlank + POST_BLANK_WEIGHT * blankAfter;

  const effective = indent !== -1 ? indent : postIndent;
  const anyBlank = totalBlank !== 0;
  score.effectiveIndent += effective;

  if (effective === -1 || preIndent === -1 || effective === preIndent) return;
  if (effective > preIndent) {
    score.penalty += anyBlank ? RELATIVE_INDENT_WITH_BLANK_PENALTY : RELATIVE_INDENT_PENALTY;
  } else if (postIndent !== -1 && postIndent > effective) {
    score.penalty += anyBlank ? RELATIVE_OUTDENT_WITH_BLANK_PENALTY : RELATIVE_OUTDENT_PENALTY;
  } else {
    score.penalty += anyBlank ? RELATIVE_DEDENT_WITH_BLANK_PENALTY : RELATIVE_DEDENT_PENALTY;
  }
}
