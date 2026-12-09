<!--
  La confirmation qui précède un import quand du texte est déjà collé : l'import remplace toute la session.
  Une fenêtre modale, ouverte avant la lecture des textes du dossier. « Annuler », le premier bouton, prend le
  focus : Entrée par mégarde ne remplace rien. « Annuler », Échap ou la fermeture de la fenêtre ne changent
  rien à la session. Un bouton répond dès son clic : le navigateur ne prévient de la fermeture que plus tard,
  parfois des centaines de millisecondes après, et l'import attend la réponse pour finir.
-->
<script lang="ts">
  import { count } from '../diff-view/texts';

  interface Props {
    /** Le nombre de sources du dossier. */
    sources: number;
    /** La réponse du relecteur : vrai pour remplacer la session. */
    onAnswer: (replace: boolean) => void;
  }

  let { sources, onAnswer }: Props = $props();
  const id = $props.id();
  let answered = false;

  const open = (dialog: HTMLDialogElement) => {
    dialog.showModal();
    return () => dialog.close();
  };

  /** La réponse, une seule fois : celle d'un bouton, ou le refus d'une fermeture par Échap. */
  function settle(replace: boolean) {
    if (answered) return;
    answered = true;
    onAnswer(replace);
  }

  function answer(event: MouseEvent & { currentTarget: HTMLButtonElement }, replace: boolean) {
    event.currentTarget.closest('dialog')?.close();
    settle(replace);
  }
</script>

<dialog aria-labelledby="{id}-title" aria-describedby="{id}-text" onclose={() => settle(false)} {@attach open}>
  <h2 id="{id}-title">Remplacer la session ?</h2>
  <p id="{id}-text">Le dossier compte {count(sources, 'source', 'sources')}. Les importer remplace toute la session et ses textes.</p>
  <div class="answers">
    <button type="button" onclick={(event) => answer(event, false)}>Annuler</button>
    <button type="button" class="primary" onclick={(event) => answer(event, true)}>Remplacer</button>
  </div>
</dialog>

<style>
  dialog {
    box-sizing: border-box;
    width: min(440px, 94vw);
    padding: 1rem 1.25rem;
    color: var(--text);
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 10px;
  }

  dialog::backdrop {
    background: var(--backdrop);
  }

  h2 {
    margin: 0;
    font-size: 16px;
  }

  p {
    margin: 0.75rem 0 1rem;
    line-height: 1.45;
  }

  .answers {
    display: flex;
    gap: 0.5rem;
    justify-content: flex-end;
  }

  button {
    padding: 0.35rem 0.9rem;
    font: inherit;
    color: inherit;
    cursor: pointer;
    background: var(--panel-2);
    border: 1px solid var(--border);
    border-radius: 6px;
  }

  button.primary {
    color: var(--accent-text);
    background: var(--accent-bg);
    border-color: var(--accent);
  }
</style>
