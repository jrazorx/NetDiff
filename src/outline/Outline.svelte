<!--
  L'outline d'un côté du diff net (glossaire, Outline ; ADR-0008) : ses divisions, ses sections et ses
  paragraphes, dans l'ordre du texte, en arbre tout développé. Un clic sur un nom demande le saut vers son
  en-tête ; le nœud courant est marqué. Le composant ne fait que signaler le saut : la page amène le diff sur
  la ligne. Tant qu'il n'y a pas de diff net, ou quand le côté n'a aucun nœud, il le dit.
-->
<script lang="ts">
  import type { SideKind } from '../diff-view/diff-view';
  import type { Outline } from '../engine';

  interface Props {
    /** L'outline du côté affiché, null tant qu'il n'y a pas de diff net. */
    outline: Outline | null;
    /** Le côté affiché. */
    side: SideKind;
    /** Le nœud courant, par son rang dans l'outline, ou null. */
    current: number | null;
    /** Un clic sur un nom : le saut vers l'en-tête du nœud de ce rang. */
    onJump: (node: number) => void;
  }

  let { outline, side, current, onJump }: Props = $props();

  /** Le côté dans les textes, avec son article. */
  const sideName = $derived(side === 'base' ? 'la base reconstituée' : "l'Après");

  /** Entrée ou Espace sur un nom : le saut, comme au clic, sans que l'Espace fasse défiler la colonne. */
  function onKey(event: KeyboardEvent, node: number) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onJump(node);
  }

  /** Les nœuds du premier niveau, puis les enfants de chaque nœud, dans l'ordre du texte. */
  const tree = $derived.by(() => {
    const roots: number[] = [];
    const children: number[][] = (outline ?? []).map(() => []);
    outline?.forEach(({ parent }, index) => (parent === null ? roots : children[parent]!).push(index));
    return { roots, children };
  });
</script>

<!--
  Les nœuds d'un niveau, et sous chacun ses enfants. Un nom n'est pas un <button> : dès que quelqu'un lit les
  `labels` d'un élément qu'un <label> peut viser (le remplissage automatique du navigateur le fait), le
  document garde une liste vivante qu'il parcourt à chaque insertion ; avec des milliers de noms, construire
  le diff deviendrait cent fois plus lent.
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
        aria-current={index === current ? 'true' : undefined}
        onclick={() => onJump(index)}
        onkeydown={(event) => onKey(event, index)}>{node.label}</span
      >
      {#if tree.children[index]!.length > 0}
        <ul>{@render nodes(tree.children[index]!)}</ul>
      {/if}
    </li>
  {/each}
{/snippet}

<h2>Outline</h2>
{#if !outline}
  <p class="empty">L'outline s'affichera avec le diff net.</p>
{:else if outline.length === 0}
  <p class="empty">Rien à montrer : {sideName} n'a ni division, ni section, ni paragraphe.</p>
{:else}
  <div class="scroll">
    <ul class="tree" aria-label="Outline de {sideName}">{@render nodes(tree.roots)}</ul>
  </div>
{/if}

<style>
  h2 {
    flex: none;
    margin: 0;
    padding: 10px 12px 6px;
    font-size: 0.95rem;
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
