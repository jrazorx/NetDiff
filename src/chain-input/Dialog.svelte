<!--
  Une fenêtre modale : le reste de la page est inerte tant qu'elle est ouverte. Échap ou « Fermer » la
  ferment.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    title: string;
    onClose: () => void;
    children: Snippet;
  }

  let { title, onClose, children }: Props = $props();
  const id = $props.id();

  const open = (dialog: HTMLDialogElement) => {
    dialog.showModal();
    return () => dialog.close();
  };
</script>

<dialog aria-labelledby="{id}-title" onclose={onClose} {@attach open}>
  <header>
    <h2 id="{id}-title">{title}</h2>
    <button type="button" onclick={(event) => event.currentTarget.closest('dialog')?.close()}>Fermer</button>
  </header>
  {@render children()}
</dialog>

<style>
  dialog {
    box-sizing: border-box;
    flex-direction: column;
    gap: 0.75rem;
    width: min(1400px, 94vw);
    height: 88vh;
    padding: 1rem 1.25rem;
    color: var(--text);
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 10px;
  }

  dialog[open] {
    display: flex;
  }

  dialog::backdrop {
    background: rgba(0, 0, 0, 0.6);
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  h2 {
    margin: 0;
    font-size: 16px;
  }

  button {
    padding: 0.3rem 0.8rem;
    font: inherit;
    color: inherit;
    cursor: pointer;
    background: var(--panel-2);
    border: 1px solid var(--border);
    border-radius: 6px;
  }
</style>
