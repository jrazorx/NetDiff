// Générateur de chaînes à modèle (recherche sur l'algorithme, §3.4) : il tient la liste des lignes
// identifiées, avec leur origine et ce qui les a supprimées, et en déduit les états collés. Il connaît
// ainsi la vérité que le moteur doit retrouver à partir des seuls textes.
//
// Chaque transition (change set du Work Item, puis écart tiers, puis change set…) est une liste
// d'opérations brutes, dont les cibles s'interprètent modulo le nombre de lignes : fast-check peut les
// réduire sans qu'aucune devienne inapplicable. La première ligne (`PROCEDURE DIVISION.`) n'est jamais
// touchée.
//
// La vérité suit les règles de la spec, sur les identités des lignes et non sur les textes :
// - une ligne nouvelle s'insère juste avant la ligne vivante suivante, à la fin de la transition, et
//   pour une modification avant la première ligne remplacée, comme dans linelog ;
// - une ligne tierce est écrite sur du code du Work Item si l'écart tiers qui l'ajoute supprime, entre
//   les deux mêmes lignes qui survivent, une ligne du Work Item ;
// - une ligne qu'un écart tiers supprime et dont il réinsère le texte garde son origine si ce texte
//   n'apparaît qu'une fois dans la source, avant comme après l'écart ;
// - la base reconstituée suit l'ADR-0003 et R10, les derniers change sets connectés comptant comme le dernier ;
// - une transition fait chevauchement là où, entre deux mêmes lignes qui survivent, elle supprime des
//   lignes de l'autre acteur (des lignes du Work Item pour un écart tiers, des lignes tierces pour un
//   change set), sauf les lignes du Work Item qu'un tiers déplace et qui gardent leur origine.
//
// COBOL synthétique uniquement (ADR-0002), pondéré vers le répétitif comme le COBOL réel.

import fc from 'fast-check';
import type { Chain, OverlapEventKind } from '../../src/engine/index.ts';

export interface RawOp {
  readonly kind: number;
  readonly target: number;
  readonly choice: number;
  readonly size: number;
}

export interface ChainScript {
  /** Les choix qui composent Avant 1, un paragraphe chacun. */
  readonly initial: readonly number[];
  /** Les opérations de chaque transition : change set 1, écart tiers 1, change set 2… (2n − 1 transitions). */
  readonly transitions: readonly (readonly RawOp[])[];
}

export interface ModelOptions {
  /** Toutes les lignes distinctes, dans toute la chaîne : l'attribution n'a alors aucune ambiguïté. */
  readonly distinct?: boolean;
  /** Le Work Item et les tiers peuvent toucher les lignes l'un de l'autre. Sinon, chacun ne touche que les siennes et celles d'Avant 1. */
  readonly overlaps?: boolean;
  /** Tous les écarts tiers vides : des change sets tous connectés. */
  readonly emptyGaps?: boolean;
  /**
   * Les tiers peuvent déplacer des blocs de lignes. Quel bloc a bougé est alors indécidable à partir des
   * textes : le diff peut voir bouger les lignes que le bloc a enjambées, ou ne voir aucun déplacement.
   * Les lignes mortes qui bordent le bloc restent à leur place, et les modifications de l'écart se
   * regroupent autrement : seules les origines des lignes vivantes restent sûres.
   */
  readonly moves?: boolean;
}

export interface ModelChain {
  /** Les états de la chaîne : Avant 1, Après 1, Avant 2… */
  readonly states: readonly (readonly string[])[];
  readonly chain: Chain;
  /** La base reconstituée vraie. */
  readonly base: readonly string[];
  /** Les lignes du Work Item encore vivantes dans l'Après n. */
  readonly workItemLines: readonly string[];
  /** Les lignes des écarts tiers encore vivantes dans l'Après n. */
  readonly thirdPartyLines: readonly string[];
  /** Les lignes de la base que le Work Item a supprimées : les `-` attendus. */
  readonly removedByWorkItem: readonly string[];
  /** Les modifications qui font chevauchement, dans l'ordre de la chaîne. */
  readonly overlaps: readonly TrueOverlap[];
}

/** Une modification qui fait chevauchement, telle que le moteur la décrit (`OverlapEvent`), sans sa nature. */
export interface TrueOverlap {
  readonly kind: OverlapEventKind;
  /** Le change set du Work Item ; pour un écart tiers, le change set qui le précède. */
  readonly changeSet: number;
  /** Les lignes de l'autre acteur que la modification supprime. */
  readonly lines: readonly string[];
  /** Les lignes qu'elle écrit à leur place. */
  readonly replacement: readonly string[];
}

const rawOp: fc.Arbitrary<RawOp> = fc.record({ kind: fc.nat(99), target: fc.nat(), choice: fc.nat(), size: fc.nat(3) });

/** Un script de chaîne de 1 à `maxChangeSets` change sets, d'au plus `maxOps` opérations par transition. */
export function chainScript(maxChangeSets = 5, maxOps = 4): fc.Arbitrary<ChainScript> {
  return fc.record({
    initial: fc.array(fc.nat(), { minLength: 1, maxLength: 6 }),
    transitions: fc
      .integer({ min: 1, max: maxChangeSets })
      .chain((n) => fc.array(fc.array(rawOp, { maxLength: maxOps }), { minLength: 2 * n - 1, maxLength: 2 * n - 1 })),
  });
}

/**
 * Une chaîne d'au moins deux change sets dont l'écart tiers k est vide (`position` choisit k), et la même
 * chaîne où les change sets connectés k et k + 1 sont collés en une seule paire, Avant k et Après k + 1.
 */
export function mergedConnected(script: ChainScript, position: number, options: ModelOptions = {}): { model: ModelChain; merged: Chain } {
  // L'écart tiers k est la transition 2k, d'indice 2k - 1.
  const k = 1 + (position % ((script.transitions.length - 1) / 2));
  const model = runModel({ ...script, transitions: script.transitions.with(2 * k - 1, []) }, options);
  const { changeSets } = model.chain;
  return { model, merged: { changeSets: changeSets.toSpliced(k - 1, 2, { before: changeSets[k - 1]!.before, after: changeSets[k]!.after }) } };
}

export function runModel(script: ChainScript, options: ModelOptions = {}): ModelChain {
  const model = new Model(options);
  model.start(script.initial);
  script.transitions.forEach((ops, index) => model.transition(index + 1, options.emptyGaps && index % 2 === 1 ? [] : ops));
  return model.result();
}

/** Vrai pour une transition du Work Item (un change set). */
const isWorkItem = (transition: number) => transition % 2 === 1;

interface Line {
  readonly text: string;
  origin: number;
  killer: number;
  overWorkItem: boolean;
}

const NAMES = ['WS-CLIENT', 'WS-COMPTE', 'WS-LIB', 'WS-CPT', 'WS-ERR', 'WS-TOTAL', 'WS-DATE', 'WS-MONTANT'];
const VERBS = ['TRAITER', 'CONTROLER', 'LIRE', 'ECRIRE', 'CALCULER'];
const OBJECTS = ['CLIENT', 'COMPTE', 'FICHIER', 'TOTAL', 'DATE'];
const B = '           ';
const NESTED = '              ';

const nameOf = (choice: number) => NAMES[choice % NAMES.length]!;

/** Une instruction, tirée d'un vocabulaire répétitif, en zone B ou imbriquée dans un IF. */
function statement(choice: number, indent = B): string {
  const name = nameOf(choice >> 3);
  switch (choice % 8) {
    case 0:
    case 1:
      return `${indent}MOVE SPACES TO ${name}`;
    case 2:
      return `${indent}MOVE ZERO TO ${name}`;
    case 3:
      return `${indent}PERFORM 9000-ERREUR`;
    case 4:
      return `${indent}ADD 1 TO ${name}`;
    case 5:
      return `${indent}MOVE ${name} TO ${nameOf(choice >> 6)}`;
    case 6:
      return `${indent}DISPLAY ${name}`;
    default:
      return `${indent}INITIALIZE ${name}`;
  }
}

/** Une instruction, ou un bloc `IF … END-IF` qui signale une erreur. */
function block(choice: number): string[] {
  if (choice % 3 !== 0) return [statement(choice >> 2)];
  const name = nameOf(choice >> 2);
  return [`${B}IF ${name} = SPACES`, statement(choice >> 5, NESTED), `${NESTED}PERFORM 9000-ERREUR`, `${B}END-IF`];
}

/** Un paragraphe au nom unique `nnnn-VERBE-OBJET`, précédé d'un commentaire vide et terminé par un point. */
function paragraph(choice: number, number: number): string[] {
  const name = `${1000 + number}-${VERBS[choice % VERBS.length]}-${OBJECTS[(choice >> 3) % OBJECTS.length]}`;
  const blocks = Array.from({ length: 1 + ((choice >> 6) % 4) }, (_, k) => block(choice >> (9 + 2 * k)));
  return ['      *', `       ${name}.`, ...blocks.flat(), `${B}.`];
}

class Model {
  readonly #options: ModelOptions;
  readonly #lines: Line[] = [];
  /** Les lignes de la chaîne, mortes comprises, dans l'ordre du weave. */
  #order: number[] = [];
  /** Les lignes de l'état courant. */
  #alive: number[] = [];
  readonly #states: string[][] = [];
  readonly #overlaps: TrueOverlap[] = [];
  #unique = 0;
  #paragraphs = 0;

  constructor(options: ModelOptions) {
    this.#options = options;
  }

  start(initial: readonly number[]): void {
    const texts = ['       PROCEDURE DIVISION.', ...initial.flatMap((choice) => paragraph(choice, ++this.#paragraphs))];
    this.#alive = texts.map((text) => this.#newLine(text, 0));
    this.#order = [...this.#alive];
    this.#snapshot();
  }

  transition(transition: number, ops: readonly RawOp[]): void {
    const current = this.#alive;
    const working = [...current];
    const bornNow = new Set<number>();
    const born = (text: string) => {
      const id = this.#newLine(text, transition);
      bornNow.add(id);
      return id;
    };
    // Une ligne née et supprimée dans la même transition n'a jamais existé dans un état.
    const remove = (at: number, count: number) => working.splice(at, count);

    for (const op of ops) {
      const allowed = (id: number) => this.#options.overlaps || !this.#belongsToOther(id, transition);
      const kind = op.kind % (this.#options.moves && !isWorkItem(transition) ? 5 : 4);
      if (kind === 0 || kind === 1) {
        const at = 1 + (op.target % working.length);
        const texts =
          kind === 0 ? [statement(op.choice)] : op.size === 0 ? paragraph(op.choice, ++this.#paragraphs) : block(op.choice);
        working.splice(at, 0, ...texts.map((text) => born(text)));
        continue;
      }
      if (working.length <= 1) continue;
      const at = 1 + (op.target % (working.length - 1));
      if (!allowed(working[at]!)) continue;
      if (kind === 2) {
        let count = 1;
        while (count < 1 + op.size && at + count < working.length && allowed(working[at + count]!)) count++;
        remove(at, count);
      } else if (kind === 3) {
        const text = this.#observableText(working, at, op.choice);
        remove(at, 1);
        working.splice(at, 0, born(text));
      } else {
        // Un tiers déplace un bloc de lignes : il les supprime et en réinsère les textes ailleurs.
        let count = 1;
        while (count < 1 + op.size && at + count < working.length && allowed(working[at + count]!)) count++;
        const moved = remove(at, count).map((id) => this.#lines[id]!.text);
        const to = 1 + ((op.target >> 3) % working.length);
        working.splice(to, 0, ...moved.map((text) => born(text)));
      }
    }

    this.#settle(transition, current, working, bornNow);
    this.#alive = working;
    this.#snapshot();
  }

  /** Vrai si la ligne appartient à l'autre acteur que celui de la transition (Avant 1 n'appartient à personne). */
  #belongsToOther(id: number, transition: number): boolean {
    const origin = this.#lines[id]!.origin;
    return origin !== 0 && isWorkItem(origin) !== isWorkItem(transition);
  }

  /** Un texte qui remplace la ligne `at` de façon visible : différent d'elle et de ses voisines. */
  #observableText(working: readonly number[], at: number, choice: number): string {
    const avoid = new Set([at - 1, at, at + 1].filter((k) => k >= 0 && k < working.length).map((k) => this.#lines[working[k]!]!.text));
    for (let k = 0; ; k++) {
      const text = this.#distinct(statement(choice + k));
      if (!avoid.has(text)) return text;
    }
  }

  #newLine(text: string, origin: number): number {
    this.#lines.push({ text: this.#distinct(text), origin, killer: 0, overWorkItem: false });
    return this.#lines.length - 1;
  }

  /** En mode « lignes distinctes », chaque texte nouveau reçoit une marque unique. */
  #distinct(text: string): string {
    if (!this.#options.distinct || / L\d+$/.test(text)) return text;
    return `${text} L${++this.#unique}`;
  }

  /** La fin d'une transition : tueurs, place des lignes nouvelles dans le weave, déplacements, R10. */
  #settle(transition: number, current: readonly number[], next: number[], bornNow: Set<number>): void {
    const lines = this.#lines;
    const survives = new Set(next);
    const killed = current.filter((id) => !survives.has(id));
    for (const id of killed) lines[id]!.killer = transition;

    // Code déplacé par un tiers : la ligne réinsérée garde l'origine de la ligne supprimée si leur
    // texte n'apparaît qu'une fois dans la source, avant comme après l'écart.
    const movedAway = new Set<number>();
    if (!isWorkItem(transition)) {
      const count = (ids: readonly number[]) => {
        const counts = new Map<string, number>();
        for (const id of ids) counts.set(lines[id]!.text, (counts.get(lines[id]!.text) ?? 0) + 1);
        return counts;
      };
      const before = count(current);
      const after = count(next);
      for (const id of killed) {
        const text = lines[id]!.text;
        if (before.get(text) !== 1 || after.get(text) !== 1) continue;
        const copy = next.find((other) => lines[other]!.text === text)!;
        if (!bornNow.has(copy)) continue;
        lines[copy]!.origin = lines[id]!.origin;
        lines[copy]!.overWorkItem = lines[id]!.overWorkItem;
        bornNow.delete(copy);
        movedAway.add(id);
      }
    }

    // Entre deux lignes qui survivent, les lignes supprimées de l'état courant et les lignes ajoutées
    // dans l'état suivant forment une modification. Une ligne tierce y est écrite sur du code du
    // Work Item si la modification supprime une ligne du Work Item.
    const survivors = current.filter((id) => survives.has(id));
    const segmentOf = (ids: readonly number[]) => {
      const segments = new Map<number, number>();
      let segment = 0;
      for (const id of ids) {
        if (survives.has(id) && current.includes(id)) segment = survivors.indexOf(id) + 1;
        else segments.set(id, segment);
      }
      return segments;
    };
    this.#recordOverlaps(transition, segmentOf(current), segmentOf(next), movedAway, bornNow);
    if (!isWorkItem(transition)) {
      const overWorkItem = new Set<number>();
      for (const [id, segment] of segmentOf(current)) {
        if (isWorkItem(lines[id]!.origin) && !movedAway.has(id)) overWorkItem.add(segment);
      }
      for (const [id, segment] of segmentOf(next)) {
        if (bornNow.has(id) && overWorkItem.has(segment)) lines[id]!.overWorkItem = true;
      }
    }

    // Chaque suite de lignes nouvelles s'insère juste avant la ligne vivante suivante.
    // Pour une modification, c'est la première ligne remplacée, encore vivante au moment de l'insertion.
    const firstKilledAfter = new Map<number, number>();
    let firstKilled = -1;
    for (let k = current.length - 1; k >= 0; k--) {
      const id = current[k]!;
      if (survives.has(id)) {
        if (firstKilled !== -1) firstKilledAfter.set(id, firstKilled);
        firstKilled = -1;
      } else {
        firstKilled = id;
      }
    }
    const before = new Map<number, number[]>();
    const atEnd: number[] = [];
    let run: number[] = [];
    let previousSurvivor = -1;
    const flush = (nextSurvivor: number) => {
      if (run.length === 0) return;
      const replaced = previousSurvivor === -1 ? firstKilled : (firstKilledAfter.get(previousSurvivor) ?? -1);
      const anchor = replaced !== -1 ? replaced : nextSurvivor;
      if (anchor === -1) atEnd.push(...run);
      else before.set(anchor, run);
      run = [];
    };
    for (const id of next) {
      if (current.includes(id)) {
        flush(id);
        previousSurvivor = id;
      } else {
        run.push(id);
      }
    }
    flush(-1);
    this.#order = [...this.#order.flatMap((id) => [...(before.get(id) ?? []), id]), ...atEnd];
  }

  /** Les segments où la transition supprime des lignes de l'autre acteur, avec les lignes qu'elle y écrit. */
  #recordOverlaps(
    transition: number,
    killedIn: ReadonlyMap<number, number>,
    bornIn: ReadonlyMap<number, number>,
    movedAway: ReadonlySet<number>,
    bornNow: ReadonlySet<number>,
  ): void {
    const lines = this.#lines;
    const gap = !isWorkItem(transition);
    const touched = new Map<number, string[]>();
    for (const [id, segment] of killedIn) {
      const origin = lines[id]!.origin;
      const others = gap ? isWorkItem(origin) && !movedAway.has(id) : origin !== 0 && !isWorkItem(origin);
      if (others) touched.set(segment, [...(touched.get(segment) ?? []), lines[id]!.text]);
    }
    for (const [segment, texts] of [...touched].sort(([a], [b]) => a - b)) {
      const replacement = [...bornIn].filter(([id, s]) => s === segment && bornNow.has(id)).map(([id]) => lines[id]!.text);
      const modification = replacement.length > 0;
      const kind: OverlapEventKind = gap
        ? modification
          ? 'third-party-modification'
          : 'third-party-deletion'
        : modification
          ? 'work-item-modification'
          : 'work-item-deletion';
      this.#overlaps.push({ kind, changeSet: gap ? transition / 2 : (transition + 1) / 2, lines: texts, replacement });
    }
  }

  #snapshot(): void {
    this.#states.push(this.#alive.map((id) => this.#lines[id]!.text));
  }

  result(): ModelChain {
    const states = this.#states;
    const lines = this.#lines;
    const changeSets = [];
    for (let i = 0; i < states.length; i += 2) {
      changeSets.push({ before: text(states[i]!), after: text(states[i + 1]!) });
    }
    // Les derniers change sets connectés comptent ensemble comme le dernier.
    let lastRunStart = changeSets.length;
    while (lastRunStart > 1 && sameKeys(states[2 * lastRunStart - 3]!, states[2 * lastRunStart - 2]!)) lastRunStart--;

    const inBase = (line: Line) =>
      !isWorkItem(line.origin) &&
      (line.killer === 0 || isWorkItem(line.killer)) &&
      !(line.killer !== 0 && line.origin !== 0 && line.overWorkItem && (line.killer + 1) / 2 < lastRunStart);
    const baseLines = this.#order.map((id) => lines[id]!).filter(inBase);
    return {
      states,
      chain: { changeSets },
      base: baseLines.map((line) => line.text),
      workItemLines: this.#alive.map((id) => lines[id]!).filter((line) => isWorkItem(line.origin)).map((line) => line.text),
      thirdPartyLines: this.#alive
        .map((id) => lines[id]!)
        .filter((line) => line.origin !== 0 && !isWorkItem(line.origin))
        .map((line) => line.text),
      removedByWorkItem: baseLines.filter((line) => line.killer !== 0).map((line) => line.text),
      overlaps: this.#overlaps,
    };
  }
}

function sameKeys(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((line, i) => line === b[i]);
}

function text(lines: readonly string[]): string {
  return lines.map((line) => `${line}\n`).join('');
}
