// La mesure d'un budget de temps : la plus rapide de quelques exécutions. Une seule mesure peut tomber
// sur un passage du ramasse-miettes, ou sur un moment où la CI fait tourner d'autres suites à côté.

/** Le plus d'exécutions mesurées pour un budget. */
const RUNS = 5;

/**
 * Le résultat et la durée, en millisecondes, de la plus rapide d'au plus 5 exécutions de `run`. On s'arrête
 * dès qu'une exécution tient sous `budget` : la plus rapide le tiendrait aussi.
 */
export function fastest<T>(run: () => T, budget: number): { result: T; ms: number } {
  let best: { result: T; ms: number } | null = null;
  for (let attempt = 0; attempt < RUNS && !(best && best.ms < budget); attempt++) {
    const start = performance.now();
    const result = run();
    const ms = performance.now() - start;
    if (!best || ms < best.ms) best = { result, ms };
  }
  return best!;
}
