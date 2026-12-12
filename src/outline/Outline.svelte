<!--
  L'outline d'un côté du diff net (glossaire, Outline ; ADR-0008) : ses divisions, ses sections et ses
  paragraphes, dans l'ordre du texte, en arbre dont les divisions et les sections se réduisent, tout développé à
  chaque nouvelle outline, chaque nœud avec ses repères du diff net. Une bascule Base / Après, dans son en-tête, demande l'autre côté ; un clic sur un nom
  demande le saut vers son en-tête ; le nœud courant, celui où l'on est, est marqué, et ses parents réduits se
  développent. Au clavier, l'arbre suit le motif des ARIA Authoring Practices. Le composant ne fait que signaler
  la bascule et le saut : la page change de côté, et amène le diff sur la ligne. Tant qu'il n'y a pas de diff net,
  ou quand le côté n'a aucun nœud, il le dit.
-->
<script lang="ts">
  import { tick, untrack } from 'svelte';
  import type { Outline, SideKind } from '../engine';
  import { TreeItems, type TreeShape } from './tree-items';

  interface Props {
    /** L'outline du côté affiché, null tant qu'il n'y a pas de diff net. */
    outline: Outline | null;
    /** Le côté affiché. */
    side: SideKind;
    /** Le nœud courant, mis en évidence, par son rang dans l'outline, ou null. */
    current: number | null;
    /**
     * Le compte des lignes désignées dans le diff : à chacune, le nœud courant développe ses parents réduits et défile
     * en vue, même s'il était déjà le nœud courant.
     */
    designationCount: number;
    /** Un clic sur un nom : le saut vers l'en-tête du nœud de ce rang. */
    onJump: (node: number) => void;
    /** La bascule Base / Après : le côté demandé. */
    onSide: (side: SideKind) => void;
  }

  let { outline, side, current, designationCount, onJump, onSide }: Props = $props();

  /** Chaque côté dans les textes, avec son article. */
  const SIDE_TEXTS: Readonly<Record<SideKind, string>> = { base: 'la base reconstituée', after: "l'Après" };
  const sideText = $derived(SIDE_TEXTS[side]);

  /** La zone où l'arbre défile, et l'arbre : un élément par nœud, dans l'ordre de l'outline. */
  let scroll = $state<HTMLElement>();
  let tree = $state<HTMLElement>();

  /** Fait défiler la colonne au plus près pour montrer la ligne de ce nœud ; si elle est visible, rien ne bouge. */
  function reveal(node: number) {
    const item = tree?.children[node];
    if (!scroll || !item) return;
    const box = item.getBoundingClientRect();
    const view = scroll.getBoundingClientRect();
    if (box.top < view.top) scroll.scrollTop -= view.top - box.top;
    else if (box.bottom > view.bottom) scroll.scrollTop += box.bottom - view.bottom;
  }

  // Le nœud courant défile dans la colonne pour rester visible, à chaque ligne désignée, une fois le document à
  // jour : ses parents réduits développés, et aria-current posé sur lui.
  $effect(() => {
    void designationCount;
    if (current === null || !outline) return;
    const node = current;
    void tick().then(() => reveal(node));
  });

  /**
   * Ce que le lecteur d'écran dit de chaque nœud : son niveau dans l'arbre, son rang parmi ceux de son parent et
   * leur nombre, et s'il a des enfants. L'arbre est rendu à plat, un nœud par ligne : ces propriétés portent
   * l'imbrication. Un parent précède ses enfants dans l'outline.
   */
  const shape = $derived.by((): TreeShape => {
    const nodes = outline ?? [];
    const level: number[] = [];
    const position: number[] = [];
    const count = new Map<number | null, number>();
    nodes.forEach(({ parent }, index) => {
      level[index] = parent === null ? 1 : level[parent]! + 1;
      position[index] = (count.get(parent) ?? 0) + 1;
      count.set(parent, position[index]!);
    });
    return {
      level,
      position,
      siblings: nodes.map(({ parent }) => count.get(parent)!),
      /** Le nœud a des enfants : il se réduit et se développe. */
      expandable: nodes.map((_, index) => count.has(index)),
    };
  });

  /**
   * Les nœuds réduits, par leur rang, et l'outline à laquelle ils appartiennent : une nouvelle outline (un autre
   * diff net, l'autre côté) est toute développée. Rien n'en est retenu ailleurs (ADR-0002).
   */
  let folding = $state.raw<{ outline: Outline | null; collapsed: ReadonlySet<number> }>({ outline: null, collapsed: new Set() });
  const collapsed = $derived(folding.outline === outline ? folding.collapsed : new Set<number>());

  /** Réduit ou développe le nœud de ce rang. */
  function setCollapsed(node: number, value: boolean) {
    const next = new Set(collapsed);
    if (value) next.add(node);
    else next.delete(node);
    folding = { outline, collapsed: next };
  }

  // Le nœud mis en évidence développe ses parents réduits, comme avec « Lier à l'éditeur » dans RDz, et ils le
  // restent ensuite : à chaque ligne désignée, même dans ce nœud. Avant le rendu : l'effet qui le fait défiler en
  // vue le trouve à sa place.
  $effect.pre(() => {
    void designationCount;
    if (current === null || !outline) return;
    const node = current;
    untrack(() => {
      const next = new Set(collapsed);
      for (let parent = outline[node]?.parent ?? null; parent !== null; parent = outline[parent]!.parent) next.delete(parent);
      if (next.size < collapsed.size) folding = { outline, collapsed: next };
    });
  });

  /** Les nœuds cachés : ceux dont un ancêtre est réduit. */
  const hidden = $derived.by(() => {
    const hidden: boolean[] = [];
    outline?.forEach(({ parent }, index) => (hidden[index] = parent !== null && (hidden[parent]! || collapsed.has(parent))));
    return hidden;
  });

  /** Un clic sur un nœud : sur son triangle, il se réduit ou se développe ; ailleurs, le saut vers son en-tête. */
  function onClick(event: MouseEvent, node: number) {
    if (event.target instanceof Element && event.target.closest('.twisty')) setCollapsed(node, !collapsed.has(node));
    else onJump(node);
  }

  /** Le nœud qui a le focus, tant qu'il est dans l'arbre. */
  let focused = $state<number | null>(null);

  /**
   * Le seul nœud où mène Tab : celui qui a le focus ; sinon le nœud mis en évidence (ou son parent visible, s'il a
   * été réduit depuis) ; sinon le premier. Nœud par nœud, comme le nœud courant, qu'il suit.
   */
  const tabStop = $derived.by(() => {
    if (focused !== null && focused < hidden.length) return focused;
    let node = current;
    while (node !== null && hidden[node]) node = outline![node]!.parent;
    return node ?? 0;
  });

  /** Les éléments de l'arbre, un par nœud (tree-items.ts) : pour chaque arbre qui apparaît, après une outline vide. */
  const items = $derived(tree ? new TreeItems(tree) : undefined);

  // Une nouvelle outline, un autre diff net ou l'autre côté : ses nœuds, dans les éléments repris en place.
  $effect(() => {
    if (outline) items?.render(outline, shape);
  });

  // Les nœuds cachés sous un parent réduit, et le triangle de chaque parent.
  $effect(() => {
    if (outline) items?.fold(hidden, collapsed);
  });

  /**
   * Un attribut que porte un seul nœud à la fois, celui que donne `of`, posé par `set` : quand il passe d'un nœud à
   * l'autre (à chaque pression de N, de C ou de F7 pour le nœud courant), seuls ces deux éléments changent. Après
   * les nœuds de chaque nouvelle outline.
   */
  function flag(of: () => number | null, set: (item: HTMLElement, on: boolean) => void) {
    let flagged: HTMLElement | undefined;
    $effect(() => {
      if (!outline || !items) return;
      const node = of();
      if (flagged) set(flagged, false);
      flagged = node === null ? undefined : items.item(node);
      if (flagged) set(flagged, true);
    });
  }

  // Le nœud courant, qui est aussi la sélection de l'arbre, et le seul nœud où mène Tab.
  flag(
    () => current,
    (item, on) => {
      for (const name of ['aria-current', 'aria-selected']) {
        if (on) item.setAttribute(name, 'true');
        else item.removeAttribute(name);
      }
    },
  );
  flag(
    () => tabStop,
    (item, on) => (item.tabIndex = on ? 0 : -1),
  );

  /** Le nœud d'un élément de l'arbre, s'il en est un. */
  function nodeOf(target: EventTarget | null): number | null {
    const node = tree ? Array.prototype.indexOf.call(tree.children, target) : -1;
    return node < 0 ? null : node;
  }

  /** Le focus sur le nœud de ce rang, sa ligne visible dans la colonne. */
  function focusNode(node: number) {
    const item = tree?.children[node];
    if (!(item instanceof HTMLElement)) return;
    item.focus({ preventScroll: true });
    reveal(node);
  }

  /** Le nœud visible qui suit (1) ou précède (-1) le rang `from`, exclu ; null s'il n'y en a pas. */
  function visibleFrom(from: number, direction: 1 | -1): number | null {
    for (let node = from + direction; node >= 0 && node < hidden.length; node += direction) if (!hidden[node]) return node;
    return null;
  }

  /**
   * Le clavier dans l'arbre, selon le motif d'arbre des ARIA Authoring Practices : ↑/↓ d'un nœud visible à
   * l'autre ; → développe un nœud réduit, ou va au premier enfant ; ← réduit un nœud développé, ou va au parent ;
   * Début/Fin au premier et au dernier nœud visibles ; Entrée saute à l'en-tête, le focus restant dans l'arbre.
   * Aucune autre touche n'est retenue : pas de recherche à la frappe, Espace fait défiler la colonne comme ailleurs
   * dans la page, et les raccourcis du diff (N, P, C, F7, Échap), écoutés sur le document, y gardent leur effet.
   */
  function onKey(event: KeyboardEvent, node: number) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const parent = outline![node]!.parent;
    const expandable = shape.expandable[node]!;
    let next: number | null = null;
    switch (event.key) {
      case 'ArrowDown':
        next = visibleFrom(node, 1);
        break;
      case 'ArrowUp':
        next = visibleFrom(node, -1);
        break;
      // Le premier enfant d'un nœud le suit : l'outline est dans l'ordre du texte, chaque parent avant ses enfants.
      case 'ArrowRight':
        if (expandable && collapsed.has(node)) setCollapsed(node, false);
        else if (expandable) next = node + 1;
        break;
      case 'ArrowLeft':
        if (expandable && !collapsed.has(node)) setCollapsed(node, true);
        else next = parent;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = visibleFrom(hidden.length, -1);
        break;
      case 'Enter':
        onJump(node);
        break;
      default:
        return;
    }
    // Ni la colonne ni la page ne défilent d'elles-mêmes.
    event.preventDefault();
    if (next !== null) focusNode(next);
  }
</script>

<!--
  L'en-tête : le titre, et la bascule du côté affiché, comme celle de la vue du diff. Elle précède l'arbre dans
  l'ordre de Tab.
-->
<div class="head">
  <h2>Outline</h2>
  <div class="sides" role="group" aria-label="Côté de l'outline">
    <button type="button" title="Outline de la base reconstituée" aria-pressed={side === 'base'} onclick={() => onSide('base')}>
      Base
    </button>
    <button type="button" title="Outline de l'Après" aria-pressed={side === 'after'} onclick={() => onSide('after')}>Après</button>
  </div>
</div>
{#if !outline}
  <p class="empty">L'outline s'affichera avec le diff net.</p>
{:else if outline.length === 0}
  <p class="empty">Rien à montrer : {sideText} n'a ni division, ni section, ni paragraphe.</p>
{:else}
  <!--
    L'arbre, à plat : un nœud par ligne, dans l'ordre du texte, son nom en retrait selon son niveau, ses repères à
    sa droite ; ses éléments sont construits à part (tree-items.ts), et l'arbre reçoit leurs clics et leurs
    touches. Un repère est une image nommée, hors du nom du nœud, qui reste son libellé seul. Un nœud n'est pas un
    <button> : dès que quelqu'un lit les `labels` d'un élément qu'un <label> peut viser (le remplissage
    automatique du navigateur le fait), le document garde une liste vivante qu'il parcourt à chaque insertion ;
    avec des milliers de noms, construire le diff deviendrait cent fois plus lent.
    Le nœud mis en évidence est le nœud courant, et la sélection de l'arbre, comme dans l'outline de RDz qui suit
    l'éditeur.
  -->
  <div class="scroll" bind:this={scroll}>
    <ul
      class="tree"
      role="tree"
      aria-label="Outline de {sideText}"
      bind:this={tree}
      onfocusin={(event) => (focused = nodeOf(event.target))}
      onfocusout={(event) => {
        if (!tree?.contains(event.relatedTarget as Node | null)) focused = null;
      }}
      onclick={(event) => {
        const node = event.target instanceof Element ? nodeOf(event.target.closest('[role="treeitem"]')) : null;
        if (node !== null) onClick(event, node);
      }}
      onkeydown={(event) => {
        const node = nodeOf(event.target);
        if (node !== null) onKey(event, node);
      }}
    ></ul>
  </div>
{/if}

<style>
  .head {
    display: flex;
    flex: none;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    padding: 8px 12px 6px;
  }

  h2 {
    margin: 0;
    font-size: 0.95rem;
  }

  /* Les deux boutons, accolés : un seul est enfoncé. */
  .sides {
    display: flex;
  }

  .sides button {
    padding: 2px 10px;
    font: inherit;
    font-size: 12.5px;
    color: inherit;
    cursor: pointer;
    background: var(--panel-2);
    border: 1px solid var(--border);
    border-radius: 6px;
  }

  .sides button:first-child {
    border-start-end-radius: 0;
    border-end-end-radius: 0;
  }

  .sides button + button {
    margin-left: -1px;
    border-start-start-radius: 0;
    border-end-start-radius: 0;
  }

  .sides button[aria-pressed='true'] {
    color: var(--accent-text);
    background: var(--accent-bg);
    border-color: var(--accent);
  }

  .empty {
    margin: 0;
    padding: 0 12px;
    color: var(--muted);
  }

  /*
    L'arbre défile dans la colonne, qui garde la hauteur de la fenêtre. Ses milliers de nœuds sont isolés du reste
    de la page : sans ce confinement, chaque frame du défilement du diff les reprenait au pre-paint et à la peinture
    (6 ms de plus par frame sur 45 000 lignes).
  */
  .scroll {
    flex: 1 1 0;
    min-height: 0;
    overflow: auto;
    padding: 0 6px 12px;
    contain: content;
  }

  .tree {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  /*
    Une ligne par nœud : son nom, puis ses repères, alignés en colonnes à droite. Le script construit les nœuds,
    hors du gabarit : leurs règles visent l'intérieur de l'arbre.
  */
  .tree :global([role='treeitem']) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 10px 12px;
    align-items: center;
    cursor: pointer;
    border-radius: 4px;
  }

  /* Sous un parent réduit. */
  .tree :global([role='treeitem'][hidden]) {
    display: none;
  }

  /*
    Le nom, comme dans la source, abrégé s'il ne tient pas : son infobulle le donne en entier. Chaque niveau le
    décale de 12 px ; le triangle d'un nœud qui a des enfants se place juste devant. Le survol et la mise en
    évidence ne colorent que lui : les repères gardent le fond de la colonne.
  */
  .tree :global(.node) {
    display: flex;
    grid-column: 1;
    min-width: 0;
    padding: 1px 6px 1px 20px;
    font: 12px/18px var(--mono);
    color: var(--text);
    white-space: pre;
    border: 1px solid transparent;
    border-radius: 4px;
  }

  .tree :global([aria-level='2'] > .node) {
    padding-left: 32px;
  }

  .tree :global([aria-level='3'] > .node) {
    padding-left: 44px;
  }

  .tree :global([aria-level='4'] > .node) {
    padding-left: 56px;
  }

  .tree :global([role='treeitem']:hover > .node) {
    background: var(--panel-2);
    border-color: var(--border);
  }

  .tree :global(.twisty) {
    flex: none;
    width: 14px;
    margin-left: -14px;
    color: var(--muted);
  }

  .tree :global(.name) {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .tree :global(.division > .node) {
    font-weight: 700;
  }

  /* Le nœud courant : celui où l'on est arrivé. */
  .tree :global([aria-current='true'] > .node) {
    color: var(--accent-text);
    background: var(--accent-bg);
    border-color: var(--accent);
  }

  /* Le repère d'un nœud : une barre de la couleur de son type, comme les repères des différences du ruban. */
  .tree :global(.mark) {
    grid-column: 2;
    grid-row: 1;
    justify-self: center;
    width: 4px;
    height: 12px;
    background: var(--kind);
    border-radius: 1px;
  }

  .tree :global(.mark.added) {
    --kind: var(--addition);
  }

  .tree :global(.mark.deleted) {
    --kind: var(--deletion);
  }

  .tree :global(.mark.modified) {
    --kind: var(--modification);
  }

  /* Le losange d'un chevauchement, comme dans le ruban, dans la dernière colonne. */
  .tree :global(.mark.overlap) {
    --kind: var(--overlap);
    grid-column: 3;
    width: 6px;
    height: 6px;
    transform: rotate(45deg);
  }
</style>
