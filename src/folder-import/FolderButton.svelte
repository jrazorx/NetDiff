<!--
  « Importer un dossier… », sous la liste des sources : il ouvre le sélecteur de dossier de Windows. Le
  navigateur lit le dossier choisi sur le poste, sans rien envoyer, même s'il parle de « téléversement »
  (ADR-0002, ADR-0007).
-->
<script lang="ts">
  import { chosenFolder, type FolderListing } from './folder-reading';

  interface Props {
    /** Un dossier est choisi. */
    onFolder: (folder: FolderListing) => void;
  }

  let { onFolder }: Props = $props();
  let input = $state<HTMLInputElement>();

  function chosen(event: Event & { currentTarget: HTMLInputElement }) {
    const files = [...(event.currentTarget.files ?? [])];
    // Le même dossier, choisi de nouveau, sera de nouveau importé. Un dossier vide est refusé, comme tout
    // dossier sans source.
    event.currentTarget.value = '';
    onFolder(chosenFolder(files));
  }
</script>

<button type="button" title="Importer un dossier de sources : un sous-dossier par source" onclick={() => input?.click()}>Importer un dossier…</button>
<input type="file" webkitdirectory hidden bind:this={input} onchange={chosen} />

<style>
  button {
    height: 26px;
    padding: 0 10px;
    font: inherit;
    font-size: 12.5px;
    color: var(--muted);
    cursor: pointer;
    background: none;
    border: 1px dashed var(--zone-border);
    border-radius: 6px;
  }

  button:hover {
    color: var(--text);
    border-color: var(--accent);
  }
</style>
