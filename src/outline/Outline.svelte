<!--
  L'outline d'un côté du diff net (glossaire, Outline ; ADR-0008) : ses divisions, ses sections et ses
  paragraphes, dans l'ordre du texte, en arbre tout développé, chacun avec ses repères du diff net. Une bascule
  Base / Après, dans son en-tête, demande l'autre côté ; un clic sur un nom demande le saut vers son en-tête ; le
  nœud courant, celui où l'on est, est marqué. Le composant ne fait que signaler la bascule et le saut : la page
  change de côté, et amène le diff sur la ligne. Tant qu'il n'y a pas de diff net, ou quand le côté n'a aucun nœud,
  il le dit.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import type { SideKind } from '../diff-view/diff-view';
  import type { Outline, OutlineMark } from '../engine';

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

  /** Le nom de chaque repère : son infobulle, et son texte pour un lecteur d'écran. */
  const MARK_NAMES: Readonly<Record<OutlineMark, string>> = { added: 'ajouté', deleted: 'supprimé', modified: 'modifié' };

  /** Le côté dans les textes, avec son article. */
  const sideName = $derived(side === 'base' ? 'la base reconstituée' : "l'Après");

  /** Entrée ou Espace sur un nom : le saut, comme au clic, sans que l'Espace fasse défiler la colonne. */
  function onKey(event: KeyboardEvent, node: number) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onJump(node);
  }

  // Le nœud courant, nœud par nœud : la navigation le change à chaque pression de N, de C ou de F7, et seuls
  // l'ancien et le nouveau nœud se redessinent alors, au lieu de comparer chacun des milliers de nœuds d'une
  // longue outline à `current`.
  const isCurrent = $state<Record<number, boolean>>({});
  let flagged: number | null = null;
  $effect.pre(() => {
    if (flagged !== null) isCurrent[flagged] = false;
    flagged = current;
    if (flagged !== null) isCurrent[flagged] = true;
  });

  /** La zone où l'arbre défile. */
  let scroll = $state<HTMLElement>();

  // Le nœud courant défile dans la colonne pour rester visible, au plus près ; s'il l'est déjà, rien ne bouge. Une
  // fois le document à jour : aria-current est alors sur le nouveau nœud.
  $effect(() => {
    if (!scroll || current === null || !outline) return;
    const area = scroll;
    void tick().then(() => {
      const node = area.querySelector('[aria-current="true"]');
      if (!node) return;
      const box = node.getBoundingClientRect();
      const view = area.getBoundingClientRect();
      if (box.top < view.top) area.scrollTop -= view.top - box.top;
      else if (box.bottom > view.bottom) area.scrollTop += box.bottom - view.bottom;
    });
  });

  /** Les nœuds du premier niveau, puis les enfants de chaque nœud, dans l'ordre du texte. */
  const tree = $derived.by(() => {
    const roots: number[] = [];
    const children: number[][] = (outline ?? []).map(() => []);
    outline?.forEach(({ parent }, index) => (parent === null ? roots : children[parent]!).push(index));
    return { roots, children };
  });
</script>

<!--
  Les nœuds d'un niveau : le nom de chacun, ses repères à sa droite, et ses enfants dessous. Un repère est une
  image nommée, hors du nom, qui garde son seul libellé pour nom accessible. Un nom n'est pas un <button> : dès
  que quelqu'un lit les `labels` d'un élément qu'un <label> peut viser (le remplissage automatique du navigateur
  le fait), le document garde une liste vivante qu'il parcourt à chaque insertion ; avec des milliers de noms,
  construire le diff deviendrait cent fois plus lent.
-->
{#snippet nodes(indexes: readonly number[])}
  {#each indexes as index (index)}
    {@const node = outline![index]!}
    <li>
      <span
        role="button"
        tabindex="0"
        class="node {node.kind}"
        title={node.label}
        aria-current={isCurrent[index] ? 'true' : undefined}
        onclick={() => onJump(index)}
        onkeydown={(event) => onKey(event, index)}>{node.label}</span
      >
      {#if node.mark}
        <span class="mark {node.mark}" role="img" aria-label={MARK_NAMES[node.mark]} title={MARK_NAMES[node.mark]}></span>
      {/if}
      {#if node.overlap}
        <span class="mark overlap" role="img" aria-label="chevauchement" title="chevauchement"></span>
      {/if}
      {#if tree.children[index]!.length > 0}
        <ul>{@render nodes(tree.children[index]!)}</ul>
      {/if}
    </li>
  {/each}
{/snippet}

<!-- L'en-tête : le titre, et la bascule du côté affiché, comme celle de la vue du diff. -->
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
  <div class="scroll" bind:this={scroll}>
    <ul class="tree" aria-label="Outline de {sideName}">{@render nodes(tree.roots)}</ul>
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

  ul {
    margin: 0;
    padding: 0 0 0 12px;
    list-style: none;
  }

  .tree {
    padding: 0;
  }

  /* Un nom et ses repères sur une rangée, les repères alignés en colonnes à droite ; les enfants dessous. */
  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 10px 12px;
    align-items: center;
  }

  li > ul {
    grid-column: 1 / -1;
  }

  /* Le repère d'un nœud : une barre de la couleur de son type, comme les repères des différences du ruban. */
  .mark {
    grid-column: 2;
    justify-self: center;
    width: 4px;
    height: 12px;
    background: var(--kind);
    border-radius: 1px;
  }

  .mark.added {
    --kind: var(--addition);
  }

  .mark.deleted {
    --kind: var(--deletion);
  }

  .mark.modified {
    --kind: var(--modification);
  }

  /* Le losange d'un chevauchement, comme dans le ruban, dans la dernière colonne. */
  .mark.overlap {
    --kind: var(--overlap);
    grid-column: 3;
    width: 6px;
    height: 6px;
    transform: rotate(45deg);
  }

  /* Un nom par ligne, comme dans la source, abrégé s'il ne tient pas : son infobulle le donne en entier. */
  .node {
    display: block;
    box-sizing: border-box;
    width: 100%;
    padding: 1px 6px;
    overflow: hidden;
    font: 12px/18px var(--mono);
    color: var(--text);
    text-align: left;
    text-overflow: ellipsis;
    white-space: pre;
    cursor: pointer;
    background: none;
    border: 1px solid transparent;
    border-radius: 4px;
  }

  .node:hover {
    background: var(--panel-2);
    border-color: var(--border);
  }

  .division {
    font-weight: 700;
  }

  /* Le nœud courant : celui où l'on est arrivé. */
  .node[aria-current='true'] {
    color: var(--accent-text);
    background: var(--accent-bg);
    border-color: var(--accent);
  }
</style>
