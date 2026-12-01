<!--
  Le nom de la source, modifiable : le nom détecté sur le premier texte collé, que le relecteur peut
  corriger, ou qu'il saisit quand rien n'est détecté. Un badge dit d'où vient le nom.
-->
<script lang="ts">
  import type { NameState } from './source-naming';

  interface Props {
    /** Le nom tel que tapé, ou le nom détecté. */
    value: string;
    state: NameState;
    onRename: (name: string) => void;
  }

  let { value, state, onRename }: Props = $props();

  const BADGES: Record<NameState, string> = {
    typed: '',
    detected: 'détecté',
    incomplete: 'à compléter',
    missing: 'non détecté : à saisir',
    awaiting: 'détecté au premier collage',
  };
  const todo = $derived(state === 'incomplete' || state === 'missing');
</script>

<span class="name-field">
  <input
    type="text"
    aria-label="Nom de la source"
    title="Nom de la source (modifiable)"
    placeholder="Nom ?"
    class:todo
    {value}
    spellcheck="false"
    autocomplete="off"
    oninput={(event) => onRename(event.currentTarget.value)}
  />
  {#if BADGES[state]}
    <span class="badge" class:todo>{BADGES[state]}</span>
  {/if}
</span>

<style>
  .name-field {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    align-items: center;
  }

  input {
    box-sizing: content-box;
    width: 10ch;
    padding: 1px 6px;
    font: 600 14px var(--mono);
    color: var(--text);
    /* Les noms COBOL s'écrivent en majuscules : la saisie s'y affiche, sans déplacer le curseur. */
    text-transform: uppercase;
    background: transparent;
    border: 1px solid transparent;
    border-radius: 5px;
  }

  input:hover,
  input:focus {
    background: var(--panel-2);
    border-color: var(--border);
    outline: none;
  }

  input::placeholder {
    color: var(--muted);
    text-transform: none;
  }

  /* Un nom à compléter ou à saisir : le trait orange des alertes. */
  input.todo {
    border-color: var(--alert);
  }

  .badge {
    padding: 0 6px;
    font-size: 11px;
    color: var(--muted);
    white-space: nowrap;
    background: var(--panel-2);
    border-radius: 9px;
  }

  .badge.todo {
    color: var(--overlap-text);
    background: var(--overlap-bg);
  }
</style>
