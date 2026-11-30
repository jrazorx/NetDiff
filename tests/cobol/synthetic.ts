// Sources COBOL synthétiques (ADR-0002), tirées d'un générateur pseudo-aléatoire à graine :
// la même graine redonne toujours la même source, pour des tests reproductibles.
// Le vocabulaire est pondéré vers le répétitif, comme le COBOL réel : `.`, `*`, `END-IF`,
// `MOVE SPACES TO …`, `PERFORM 9000-ERREUR`.

/** Un générateur pseudo-aléatoire déterministe (mulberry32), à valeurs dans [0, 1). */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Random = () => number;

const NAMES = ['WS-CLIENT', 'WS-COMPTE', 'WS-LIB', 'WS-CPT', 'WS-ERR', 'WS-TOTAL', 'WS-DATE', 'WS-MONTANT'];

function pick<T>(random: Random, items: readonly T[]): T {
  return items[Math.floor(random() * items.length)]!;
}

/** Une instruction, ou un bloc `IF … END-IF`. */
export function statement(random: Random): string[] {
  const r = random();
  if (r < 0.3) return [`           MOVE SPACES TO ${pick(random, NAMES)}`];
  if (r < 0.5) return [`           MOVE ZERO TO ${pick(random, NAMES)}`];
  if (r < 0.6) return ['           PERFORM 9000-ERREUR'];
  if (r < 0.7) return [`           ADD 1 TO ${pick(random, NAMES)}`];
  return [
    `           IF ${pick(random, NAMES)} = SPACES`,
    `              MOVE SPACES TO ${pick(random, NAMES)}`,
    '              PERFORM 9000-ERREUR',
    '           END-IF',
  ];
}

/** Un paragraphe au nom unique, terminé par un point et un commentaire vide. */
export function paragraph(random: Random, number: number): string[] {
  const lines = [`       P${String(number).padStart(5, '0')}-TRAITER.`];
  const count = 1 + Math.floor(random() * 5);
  for (let i = 0; i < count; i++) lines.push(...statement(random));
  lines.push('           .', '      *');
  return lines;
}

/** Un programme d'au moins `lineCount` lignes, fait de paragraphes. */
export function syntheticProgram(random: Random, lineCount: number): string[] {
  const lines = ['       PROCEDURE DIVISION.'];
  for (let number = 1; lines.length < lineCount; number++) lines.push(...paragraph(random, number));
  return lines;
}

/** Le programme après `count` éditions réalistes : insérer, supprimer ou remplacer des instructions, insérer un paragraphe. */
export function editProgram(random: Random, lines: readonly string[], count: number): string[] {
  const edited = [...lines];
  for (let i = 0; i < count; i++) {
    const at = 1 + Math.floor(random() * (edited.length - 1));
    const r = random();
    if (r < 0.3) edited.splice(at, 0, ...statement(random));
    else if (r < 0.55) edited.splice(at, 1 + Math.floor(random() * 3));
    else if (r < 0.9) edited.splice(at, 1, ...statement(random));
    else edited.splice(at, 0, ...paragraph(random, 90000 + i));
  }
  return edited;
}

/** `count` lignes tirées au hasard parmi `vocabulary`. */
export function drawLines(random: Random, vocabulary: readonly string[], count: number): string[] {
  return Array.from({ length: count }, () => pick(random, vocabulary));
}
