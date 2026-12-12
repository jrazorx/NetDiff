<!--
  Le repli d'une colonne de la page (ADR-0006, ADR-0008) : le panneau de gauche, ou l'outline à droite. Ouverte,
  un bouton sous elle la replie ; repliée, une bande étroite la remplace, sur toute la hauteur, avec en haut un
  nom écrit de haut en bas et en bas le bouton qui la rouvre. Le focus passe au bouton qui fait l'inverse, à la
  place de celui qui disparaît. La colonne elle-même reste dans la page, cachée par la page tant qu'elle est
  repliée : elle se rouvre telle qu'elle était. Pas de raccourci clavier : Ctrl+B est pris par Firefox.
-->
<script lang="ts">
  import { tick } from 'svelte';

  interface Props {
    /** Le bord de la page où est la colonne : la première colonne de la grille de la page, ou la dernière. */
    edge: 'left' | 'right';
    /** La colonne, avec son article, dans le nom des boutons : « le panneau », « l'outline ». */
    column: string;
    /** L'identifiant de la colonne, que commandent les boutons. */
    controls: string;
    /** Ce que garde la bande, écrit de haut en bas, ou null pour rien. */
    name: string | null;
    /** La colonne est repliée. */
    folded: boolean;
  }

  let { edge, column, controls, name, folded = $bindable() }: Props = $props();

  let foldButton = $state<HTMLButtonElement>();
  let unfoldButton = $state<HTMLButtonElement>();

  /** Replie ou rouvre la colonne, et donne le focus au bouton qui fait l'inverse. */
  async function fold(next: boolean) {
    folded = next;
    await tick();
    (next ? unfoldButton : foldButton)?.focus();
  }

  // La flèche montre où va la colonne : vers son bord pour la replier, vers le diff pour la rouvrir.
  const toEdge = $derived(edge === 'left' ? '«' : '»');
  const toDiff = $derived(edge === 'left' ? '»' : '«');
</script>

{#if folded}
  <div class="band {edge}">
    {#if name}<p class="name" title={name}>{name}</p>{/if}
    <button
      type="button"
      aria-label="Rouvrir {column}"
      aria-expanded="false"
      aria-controls={controls}
      title="Rouvrir {column}"
      bind:this={unfoldButton}
      onclick={() => fold(false)}>{toDiff}</button
    >
  </div>
{:else}
  <div class="fold {edge}">
    <button type="button" aria-expanded="true" aria-controls={controls} bind:this={foldButton} onclick={() => fold(true)}>
      {#if edge === 'left'}<span aria-hidden="true">{toEdge}</span> Replier {column}{:else}Replier {column}
        <span aria-hidden="true">{toEdge}</span>{/if}
    </button>
  </div>
{/if}

<style>
  /* Sous la colonne, le bouton qui la replie, toujours en vue, quel que soit le défilement de la colonne. */
  .fold {
    grid-row: 2;
    padding: 6px 12px;
    border-top: 1px solid var(--border);
  }

  .fold.left {
    grid-column: 1;
    border-right: 1px solid var(--border);
  }

  .fold.right {
    grid-column: -2;
    text-align: right;
    border-left: 1px solid var(--border);
  }

  .fold button {
    padding: 2px 8px;
    font: inherit;
    font-size: 12.5px;
    color: var(--muted);
    cursor: pointer;
    background: none;
    border: 1px solid transparent;
    border-radius: 6px;
  }

  .fold button:hover {
    color: var(--text);
    background: var(--panel-2);
    border-color: var(--border);
  }

  /* La colonne repliée : une bande étroite, sur toute la hauteur. En haut, le nom, à lire de haut en bas ; en
     bas, à la place du bouton qui a replié la colonne, celui qui la rouvre. */
  .band {
    display: flex;
    grid-row: 1 / 3;
    flex-direction: column;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
    box-sizing: border-box;
    width: 34px;
    min-height: 0;
    padding: 12px 0 7px;
  }

  .band.left {
    grid-column: 1;
    border-right: 1px solid var(--border);
  }

  .band.right {
    grid-column: -2;
    border-left: 1px solid var(--border);
  }

  .name {
    min-height: 0;
    margin: 0;
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
    writing-mode: vertical-rl;
  }

  /* Sans nom, le bouton reste en bas. */
  .band button {
    flex: none;
    width: 26px;
    height: 24px;
    margin-top: auto;
    padding: 0;
    font: 15px/1 var(--sans);
    color: var(--text);
    cursor: pointer;
    background: var(--panel-2);
    border: 1px solid var(--border);
    border-radius: 6px;
  }
</style>
