<!--
  La zone de collage d'un Avant ou d'un Après : on y colle un texte (Ctrl+V, ou le menu contextuel), ou
  on y dépose un fichier local, que le navigateur lit sans rien envoyer. On n'y tape pas : le texte
  collé n'y reste pas, il part dans la chaîne, et la page ne garde jamais les textes dans le DOM. Un
  dossier de sources lâché ici s'importe, comme sur le reste de la page.
-->
<script lang="ts">
  import { droppedDirectories } from '../folder-import/folder-reading';
  import type { Origin } from './source-input';

  interface Props {
    /** Le nom de la zone : « Change set 2 — Avant ». */
    label: string;
    placeholder: string;
    onText: (text: string, origin: Origin) => void;
    onNotice: (message: string) => void;
  }

  let { label, placeholder, onText, onNotice }: Props = $props();
  let dragging = $state(false);

  const PASTED: Origin = { kind: 'pasted' };

  function paste(event: ClipboardEvent) {
    event.preventDefault();
    const text = event.clipboardData?.getData('text/plain') ?? '';
    if (text === '') onNotice('Le presse-papiers ne contient pas de texte.');
    else onText(text, PASTED);
  }

  // Un texte arrivé sans passer par l'événement paste : on le prend comme un collage.
  function input(event: Event & { currentTarget: HTMLTextAreaElement }) {
    const text = event.currentTarget.value;
    event.currentTarget.value = '';
    if (text !== '') onText(text, PASTED);
  }

  // Taper au clavier n'a pas de sens dans une zone de collage.
  function beforeInput(event: InputEvent) {
    if (event.inputType.startsWith('insert') && event.inputType !== 'insertFromPaste' && event.inputType !== 'insertFromDrop') {
      event.preventDefault();
    }
  }

  function dragOver(event: DragEvent) {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    dragging = true;
  }

  async function drop(event: DragEvent) {
    dragging = false;
    // Un dossier ne se lit pas comme un fichier : la zone le laisse à la page, qui l'importe.
    if (droppedDirectories(event.dataTransfer).length > 0) return;
    event.preventDefault();
    const files = [...(event.dataTransfer?.files ?? [])];
    const [file] = files;
    if (file) {
      // Lu par le navigateur, sur le poste : rien n'est envoyé.
      onText(await file.text(), { kind: 'file', name: file.name });
      if (files.length > 1) onNotice(`Un seul fichier par zone : ${file.name} retenu.`);
      return;
    }
    const text = event.dataTransfer?.getData('text/plain') ?? '';
    if (text !== '') onText(text, PASTED);
  }

  // L'assistant ne demande qu'une chose : coller. La zone prend le focus dès qu'elle apparaît.
  const focus = (textarea: HTMLTextAreaElement) => textarea.focus();
</script>

<textarea
  aria-label={label}
  {placeholder}
  class:dragging
  spellcheck="false"
  autocomplete="off"
  autocapitalize="off"
  onpaste={paste}
  oninput={input}
  onbeforeinput={beforeInput}
  ondragenter={dragOver}
  ondragover={dragOver}
  ondragleave={() => (dragging = false)}
  ondrop={drop}
  {@attach focus}
></textarea>

<style>
  textarea {
    box-sizing: border-box;
    display: block;
    /* Sans contention de taille, un texte posé dans la zone ferait remesurer la page à chaque frame. */
    contain: strict;
    width: 100%;
    height: 132px;
    padding: 38px 0.75rem 0;
    font: 13.5px var(--sans);
    color: var(--text);
    text-align: center;
    resize: none;
    cursor: text;
    background: var(--panel);
    border: 1.5px dashed var(--zone-border);
    border-radius: 8px;
  }

  textarea::placeholder {
    color: var(--muted);
    opacity: 1;
  }

  textarea:focus {
    border-color: var(--accent);
    outline: none;
    background: var(--accent-wash);
  }

  textarea.dragging {
    border-style: solid;
    border-color: var(--accent);
    background: var(--accent-bg);
  }
</style>
