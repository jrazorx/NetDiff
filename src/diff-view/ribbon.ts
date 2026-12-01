// Le ruban de repères, le long de l'ascenseur : un repère par différence, de la couleur de son type, et
// un losange par chevauchement. Construit avec createElement, comme le reste de l'affichage.
//
// Le ruban a la hauteur de la piste de l'ascenseur, et y place chaque repère à l'échelle de tout le
// document. Comme la règle d'aperçu de VS Code, un repère plus petit que le minimum est centré sur ce
// qu'il signale, et aucun repère ne déborde du ruban.

/** La hauteur minimale d'un repère, en pixels : une différence d'une ligne reste visible sur une grosse source. */
const MIN_MARKER_HEIGHT = 4;

/**
 * Un repère : ses classes (ce qu'il signale, et son type), et son infobulle, qui lui sert aussi de nom.
 * Un repère de taille fixe (`size`, en pixels, comme le losange d'un chevauchement) garde la taille que
 * lui donne le CSS, centré sur ce qu'il signale ; les autres ont la hauteur de ce qu'ils signalent.
 */
export interface Marker {
  readonly className: string;
  readonly title: string;
  readonly size?: number;
}

/** Ce qu'un repère signale dans le document : son haut et sa hauteur, en pixels. */
export interface Span {
  readonly top: number;
  readonly height: number;
}

export class Ribbon {
  readonly element: HTMLElement;
  readonly #markers: HTMLElement[];
  readonly #sizes: readonly (number | undefined)[];

  /**
   * `onPick` : appelé avec le rang du repère cliqué. `onJump` : appelé, pour un clic entre les repères,
   * avec la position cliquée, de 0 (en haut du ruban) à 1 (en bas).
   */
  constructor(markers: readonly Marker[], onPick: (index: number) => void, onJump: (fraction: number) => void) {
    this.element = document.createElement('nav');
    this.element.className = 'diff-ribbon';
    this.element.setAttribute('aria-label', 'Ruban de repères');
    this.#sizes = markers.map(({ size }) => size);
    this.#markers = markers.map(({ className, title }) => {
      const marker = document.createElement('button');
      marker.type = 'button';
      marker.className = `diff-marker ${className}`;
      marker.title = title;
      // Hors de l'ordre de tabulation : au clavier, N et P parcourent déjà les différences.
      marker.tabIndex = -1;
      return marker;
    });
    this.element.append(...this.#markers);
    const indexOf = new Map<Element, number>(this.#markers.map((marker, index) => [marker, index]));
    this.element.addEventListener('click', (event) => {
      const marker = (event.target as Element).closest('.diff-marker');
      if (marker) return onPick(indexOf.get(marker)!);
      const { top, height } = this.element.getBoundingClientRect();
      if (height > 0) onJump((event.clientY - top) / height);
    });
  }

  /** Donne au repère de rang `index` l'aspect de la sélection, ou le lui retire. */
  setSelected(index: number, selected: boolean): void {
    const marker = this.#markers[index]!;
    marker.classList.toggle('selected', selected);
    if (selected) marker.setAttribute('aria-current', 'true');
    else marker.removeAttribute('aria-current');
  }

  /** Encadre finement le repère de rang `index`, quand ce qu'il signale est survolé dans le document. */
  setHovered(index: number, hovered: boolean): void {
    this.#markers[index]!.classList.toggle('hovered', hovered);
  }

  /**
   * Place les repères : `track` est la hauteur de la piste de l'ascenseur, `documentHeight` celle de
   * tout le document, et `span` donne ce que signale chaque repère. Les positions sont posées par le
   * CSSOM, que la CSP admet.
   */
  place(track: number, documentHeight: number, span: (index: number) => Span): void {
    this.element.style.setProperty('height', `${track}px`);
    const scale = track / Math.max(documentHeight, track);
    this.#markers.forEach((marker, index) => {
      const { top, height } = span(index);
      const fixed = this.#sizes[index];
      const size = fixed ?? Math.max(MIN_MARKER_HEIGHT, height * scale);
      const center = (top + height / 2) * scale;
      const y = Math.min(Math.max(center - size / 2, 0), track - size);
      marker.style.setProperty('top', `${y}px`);
      if (fixed === undefined) marker.style.setProperty('height', `${size}px`);
    });
  }
}
