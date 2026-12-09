<!--
  Le dépôt d'un dossier de sources sur la page, depuis l'Explorateur : n'importe où, ou sur une zone de
  collage, qui le laisse passer. Le navigateur lit le dossier sur le poste, sans rien envoyer (ADR-0002,
  ADR-0007). Tout autre objet lâché hors d'une zone est refusé : le navigateur l'ouvrirait à la place de la
  page, et toute la saisie serait perdue.
-->
<script lang="ts">
  import { droppedDirectories, droppedFolder, type FolderListing } from './folder-reading';

  interface Props {
    /** Un dossier est déposé : son parcours commence, il peut échouer. */
    onFolder: (folder: Promise<FolderListing>) => void;
    onNotice: (message: string) => void;
  }

  let { onFolder, onNotice }: Props = $props();

  // Un dossier ne se distingue d'un fichier qu'au dépôt : ce qui vient de l'Explorateur est accepté, le reste
  // refusé. Une zone de collage qui a pris l'objet le garde.
  function dragOver(event: DragEvent) {
    if (event.defaultPrevented) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = event.dataTransfer.types.includes('Files') ? 'copy' : 'none';
  }

  function drop(event: DragEvent) {
    if (event.defaultPrevented) return;
    event.preventDefault();
    // Avant toute attente : le navigateur n'en donne plus rien ensuite.
    const folders = droppedDirectories(event.dataTransfer);
    const [folder] = folders;
    if (!folder) {
      if ((event.dataTransfer?.files.length ?? 0) > 0) onNotice("Un fichier se dépose sur une zone de collage ; sur la page, seul un dossier de sources s'importe.");
      return;
    }
    // Des fichiers lâchés en vrac avec le dossier n'en font pas un second.
    if (folders.length > 1) onNotice(`Un seul dossier à la fois : ${folder.name} retenu.`);
    onFolder(droppedFolder(folder));
  }
</script>

<svelte:window ondragover={dragOver} ondrop={drop} />
