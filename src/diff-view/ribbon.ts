// Le ruban de repères, le long de l'ascenseur : un repère par différence, de la couleur de son type, un
// losange par chevauchement, et, dans une voie à droite, un repère gris par occurrence de la mise en
// évidence. Construit avec createElement, comme le reste de l'affichage.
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

/** Les occurrences d'une mise en évidence, dans la voie qui leur est réservée, dans l'ordre du document. */
export interface OccurrenceLane {
  readonly count: number;
  /** La hauteur d'une occurrence dans le document, en pixels : celle d'une rangée. */
  readonly height: number;
  /** La position de l'occurrence `index` dans le document, en pixels : lue à chaque placement. */
  top(index: number): number;
  /** L'infobulle du repère des occurrences `first` à `last` (comprise), qui lui sert aussi de nom. */
  title(first: number, last: number): string;
}

export class Ribbon {
  readonly element: HTMLElement;
  readonly #markers: HTMLElement[];
  readonly #sizes: readonly (number | undefined)[];
  readonly #onPickOccurrence: (index: number) => void;
  /** La voie des occurrences : ses repères, et le rang de la première occurrence de chacun. */
  #lane: OccurrenceLane | null = null;
  #laneMarkers: HTMLElement[] = [];
  readonly #firstOccurrence = new Map<Element, number>();
  #track = 0;
  #documentHeight = 0;

  /**
   * `onPick` : appelé avec le rang du repère cliqué. `onJump` : appelé, pour un clic entre les repères,
   * avec la position cliquée, de 0 (en haut du ruban) à 1 (en bas). `onPickOccurrence` : appelé avec le
   * rang de la première occurrence du repère gris cliqué.
   */
  constructor(
    markers: readonly Marker[],
    onPick: (index: number) => void,
    onJump: (fraction: number) => void,
    onPickOccurrence: (index: number) => void = () => {},
  ) {
    this.#onPickOccurrence = onPickOccurrence;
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
      const occurrence = (event.target as Element).closest('.diff-occurrence-marker');
      if (occurrence) return this.#onPickOccurrence(this.#firstOccurrence.get(occurrence)!);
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
    this.#track = track;
    this.#documentHeight = documentHeight;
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
    this.#placeLane();
  }

  /**
   * Remplace la voie des occurrences (null : aucune), à l'échelle du dernier placement. Des occurrences si
   * proches qu'elles se recouvriraient sur le ruban partagent un repère : un clic l'amène à la première.
   */
  setOccurrences(lane: OccurrenceLane | null): void {
    this.#lane = lane;
    this.#placeLane();
  }

  #placeLane(): void {
    for (const marker of this.#laneMarkers) marker.remove();
    this.#laneMarkers = [];
    this.#firstOccurrence.clear();
    const lane = this.#lane;
    if (!lane || lane.count === 0) return;
    const track = this.#track;
    const scale = track / Math.max(this.#documentHeight, track);
    const size = Math.max(MIN_MARKER_HEIGHT, lane.height * scale);
    // Le centre de chaque occurrence sur le ruban.
    const center = (index: number) => (lane.top(index) + lane.height / 2) * scale;
    const markers: HTMLElement[] = [];
    for (let first = 0, middle = center(0); first < lane.count; ) {
      let last = first;
      let next = Infinity;
      while (last + 1 < lane.count && (next = center(last + 1)) < middle + size) last++;
      const y = Math.min(Math.max(middle - size / 2, 0), track - size);
      const marker = document.createElement('button');
      marker.type = 'button';
      marker.className = 'diff-occurrence-marker';
      marker.title = lane.title(first, last);
      marker.tabIndex = -1;
      marker.style.setProperty('top', `${y}px`);
      marker.style.setProperty('height', `${size}px`);
      this.#firstOccurrence.set(marker, first);
      markers.push(marker);
      first = last + 1;
      middle = next;
    }
    this.#laneMarkers = markers;
    this.element.append(...markers);
  }
}
