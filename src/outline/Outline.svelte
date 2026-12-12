<!--
  L'outline d'un côté du diff net (glossaire, Outline ; ADR-0008) : ses divisions, ses sections et ses
  paragraphes, dans l'ordre du texte, en arbre tout développé. Une bascule Base / Après, dans son en-tête, demande
  l'autre côté ; un clic sur un nom demande le saut vers son en-tête ; le nœud courant, celui où l'on est, est
  marqué. Le composant ne fait que signaler la bascule et le saut : la page change de côté, et amène le diff sur
  la ligne. Tant qu'il n'y a pas de diff net, ou quand le côté n'a aucun nœud, il le dit.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { SideKind } from '../diff-view/diff-view';
  import type { Outline } from '../engine';

  interface Props {
    /** L'outline du côté affiché, null tant qu'il n'y a pas de diff net. */
    outline: Outline | null;
    /** Le côté affiché. */
    side: SideKind;
    /** Le nœud courant, mis en évidence, par son rang dans l'outline, ou null. */
    current: number | null;
    /** Un clic sur un nom : le saut vers l'en-tête du nœud de ce rang. */
    onJump: (node: number) => void;
    /** La bascule Base / Après : le côté demandé. */
    onSide: (side: SideKind) => void;
  }

  let { outline, side, current, onJump, onSide }: Props = $props();

  /** Le côté dans les textes, avec son article. */
  const sideName = $derived(side === 'base' ? 'la base reconstituée' : "l'Après");

  /** Entrée ou Espace sur un nom : le saut, comme au clic, sans que l'Espace fasse défiler la colonne. */
  function onKey(event: KeyboardEvent, node: number) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onJump(node);
  }

  /** La zone où l'arbre défile. */
  let scroll = $state<HTMLElement>();

  // Le nœud courant défile dans la colonne pour rester visible, au plus près ; s'il l'est déjà, rien ne bouge.
  $effect(() => {
    if (!scroll || current === null || !outline) return;
    const node = scroll.querySelector('[aria-current="true"]');
    if (!node) return;
    const box = node.getBoundingClientRect();
    const view = scroll.getBoundingClientRect();
    if (box.top < view.top) scroll.scrollTop -= view.top - box.top;
    else if (box.bottom > view.bottom) scroll.scrollTop += box.bottom - view.bottom;
  });

  /**
   * Ce que le lecteur d'écran dit de chaque nœud : son niveau dans l'arbre, son rang parmi ceux de son parent et
   * leur nombre, et s'il a des enfants. L'arbre est rendu à plat, un nœud par ligne : ces propriétés portent
   * l'imbrication. Un parent précède ses enfants dans l'outline.
   */
  const shape = $derived.by(() => {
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
      parent: nodes.map((_, index) => count.has(index)),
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
  // restent ensuite. Avant le rendu : l'effet qui le fait défiler en vue le trouve à sa place.
  $effect.pre(() => {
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
  <p class="empty">Rien à montrer : {sideName} n'a ni division, ni section, ni paragraphe.</p>
{:else}
  <!--
    L'arbre, à plat : un nœud par ligne, dans l'ordre du texte, son niveau en retrait. Un nœud n'est pas un
    <button> : dès que quelqu'un lit les `labels` d'un élément qu'un <label> peut viser (le remplissage
    automatique du navigateur le fait), le document garde une liste vivante qu'il parcourt à chaque insertion ;
    avec des milliers de noms, construire le diff deviendrait cent fois plus lent. Son nom est son libellé seul.
  -->
  <div class="scroll" bind:this={scroll}>
    <ul class="tree" role="tree" aria-label="Outline de {sideName}">
      {#each outline as node, index}
        <li
          role="treeitem"
          tabindex="0"
          class={node.kind}
          aria-label={node.label}
          aria-level={shape.level[index]}
          aria-posinset={shape.position[index]}
          aria-setsize={shape.siblings[index]}
          aria-expanded={shape.parent[index] ? !collapsed.has(index) : undefined}
          aria-current={index === current ? 'true' : undefined}
          aria-selected={index === current ? true : undefined}
          hidden={hidden[index]}
          onclick={(event) => onClick(event, index)}
          onkeydown={(event) => onKey(event, index)}
        >
          {#if shape.parent[index]}<span class="twisty" aria-hidden="true">{collapsed.has(index) ? '▸' : '▾'}</span>{/if}<span
            class="name"
            title={node.label}
            >{node.label}</span
          >
        </li>
      {/each}
    </ul>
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

  /* L'arbre défile dans la colonne, qui garde la hauteur de la fenêtre. */
  .scroll {
    flex: 1 1 0;
    min-height: 0;
    overflow: auto;
    padding: 0 6px 12px;
  }

  .tree {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  /*
    Un nom par ligne, comme dans la source, abrégé s'il ne tient pas : son infobulle le donne en entier. Chaque
    niveau le décale de 12 px ; le triangle d'un nœud qui a des enfants se place juste devant son nom.
  */
  [role='treeitem'] {
    display: flex;
    box-sizing: border-box;
    padding: 1px 6px 1px 20px;
    font: 12px/18px var(--mono);
    color: var(--text);
    white-space: pre;
    cursor: pointer;
    border: 1px solid transparent;
    border-radius: 4px;
  }

  /* Sous un parent réduit. */
  [role='treeitem'][hidden] {
    display: none;
  }

  [aria-level='2'] {
    padding-left: 32px;
  }

  [aria-level='3'] {
    padding-left: 44px;
  }

  [aria-level='4'] {
    padding-left: 56px;
  }

  [role='treeitem']:hover {
    background: var(--panel-2);
    border-color: var(--border);
  }

  .twisty {
    flex: none;
    width: 14px;
    margin-left: -14px;
    color: var(--muted);
  }

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .division {
    font-weight: 700;
  }

  /* Le nœud courant : celui où l'on est arrivé. */
  [role='treeitem'][aria-current='true'] {
    color: var(--accent-text);
    background: var(--accent-bg);
    border-color: var(--accent);
  }
</style>
