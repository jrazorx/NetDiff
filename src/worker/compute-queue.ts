// La file des calculs des sources de la session. Le calcul de la source affichée part toujours tout de suite ;
// ceux des autres sources attendent qu'il soit fini, puis partent dans l'ordre où ils ont été demandés, jamais
// plus d'un certain nombre à la fois. Après un import de dix sources, la première a ainsi son diff net aussi
// vite que si elle était seule, et les autres se calculent pendant qu'on la lit, au lieu de dix Workers qui se
// disputent les cœurs du poste et retardent tous les diffs nets, celui qu'on attend compris.

/** Un calcul qui attend son tour dans la file, ou qui tourne. */
export interface Turn {
  /** Vrai si sa source est la source affichée : relu à chaque décision de la file. */
  readonly displayed: () => boolean;
  /** Son tour est venu : le calcul part. */
  readonly start: () => void;
}

export interface ComputeQueue {
  /** Un calcul attend son tour : `start` est appelé dès qu'il peut partir, peut-être tout de suite. */
  enqueue(turn: Turn): void;
  /** Un calcul est fini, ou abandonné avant son tour : il libère sa place. */
  finish(turn: Turn): void;
  /** La source affichée a changé : un calcul qui attendait passe peut-être devant. */
  reorder(): void;
}

/** La file, `limit` calculs à la fois au plus, sans compter celui de la source affichée, qui n'attend jamais. */
export function createComputeQueue(limit: number): ComputeQueue {
  const waiting: Turn[] = [];
  const running = new Set<Turn>();

  /**
   * Le prochain calcul à lancer : celui de la source affichée ; sinon, quand elle ne calcule pas, le plus ancien,
   * s'il reste une place.
   */
  const nextTurn = (): Turn | undefined =>
    waiting.find((turn) => turn.displayed()) ??
    ([...running].some((turn) => turn.displayed()) || running.size >= limit ? undefined : waiting[0]);

  const startNext = () => {
    for (let turn = nextTurn(); turn; turn = nextTurn()) {
      waiting.splice(waiting.indexOf(turn), 1);
      running.add(turn);
      turn.start();
    }
  };

  return {
    enqueue(turn) {
      waiting.push(turn);
      startNext();
    },
    finish(turn) {
      running.delete(turn);
      if (waiting.includes(turn)) waiting.splice(waiting.indexOf(turn), 1);
      startNext();
    },
    reorder: startNext,
  };
}
