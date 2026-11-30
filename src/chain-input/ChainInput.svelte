<!--
  Saisie minimale de la chaîne d'une source : une liste de paires Avant / Après, une par change set,
  avec le résumé de chaque écart tiers entre deux paires. L'assistant pas à pas la remplacera.
-->
<script lang="ts">
  import type { ThirdPartyGap } from '../engine';
  import type { PastedChangeSet } from './pasted-chain';

  interface Props {
    changeSets: PastedChangeSet[];
    /** Les écarts tiers calculés par le moteur : celui d'indice i suit le change set i + 1. */
    gaps: readonly (ThirdPartyGap | null)[];
  }

  let { changeSets = $bindable(), gaps }: Props = $props();

  function add() {
    changeSets.push({ before: '', after: '' });
  }

  function remove(index: number) {
    changeSets.splice(index, 1);
  }
</script>

<ol class="chain">
  {#each changeSets as changeSet, index (index)}
    {#if index > 0}
      <li class="gap" aria-label="Écart tiers entre les change sets {index} et {index + 1}">
        <span class="badge">{gaps[index - 1]?.summary ?? '…'}</span>
      </li>
    {/if}
    <li class="change-set">
      <label>
        <span>Change set {index + 1} — Avant</span>
        <textarea bind:value={changeSet.before} wrap="off" spellcheck="false" autocomplete="off" autocapitalize="off"></textarea>
      </label>
      <label>
        <span>Change set {index + 1} — Après</span>
        <textarea bind:value={changeSet.after} wrap="off" spellcheck="false" autocomplete="off" autocapitalize="off"></textarea>
      </label>
      {#if changeSets.length > 1}
        <button type="button" class="remove" onclick={() => remove(index)}>Supprimer le change set {index + 1}</button>
      {/if}
    </li>
  {/each}
</ol>
<button type="button" class="add" onclick={add}>Ajouter un change set</button>

<style>
  .chain {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .change-set {
    display: grid;
    grid-template-columns: 1fr 1fr auto;
    gap: 1rem;
    align-items: start;
  }

  label {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  textarea {
    /* Sans contention de taille, la grille remesure la largeur de chaque ligne collée (50 000 lignes,
       sans retour à la ligne) à chaque frame où le diff défile : 30 ms par frame. */
    contain: strict;
    height: 6rem;
    resize: vertical;
    font: inherit;
    font-family: var(--mono);
    color: inherit;
    background: var(--panel);
    border: 1px solid var(--border);
  }

  .gap {
    text-align: center;
  }

  .badge {
    padding: 0 0.5rem;
    font-size: 12.5px;
    color: var(--muted);
    border: 1px solid var(--border);
    border-radius: 999px;
  }

  button {
    font: inherit;
    font-size: 12.5px;
    color: inherit;
    cursor: pointer;
    background: var(--panel-2);
    border: 1px solid var(--border);
    border-radius: 6px;
  }

  .remove {
    margin-top: 1.4rem;
  }

  .add {
    align-self: flex-start;
    margin-top: 0.5rem;
  }
</style>
