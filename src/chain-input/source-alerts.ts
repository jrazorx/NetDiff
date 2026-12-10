// Les alertes d'une source, toujours non bloquantes : celles d'un état de la chaîne (un texte collé), et
// celles de toute la chaîne. Le relecteur les retrouve en point orange sur l'état concerné dans la frise
// et sur la ligne de la source dans la liste. Quand c'est possible, une alerte porte sa correction en un clic.

import type { Alert } from '../engine';
import { computedOn, swapChangeSets, swapSides, textOf, zoneCount, type Computation, type SourceInput } from './source-input';
import type { SourceNaming } from './source-naming';
import { zoneOfState } from './zones';

/** Une alerte telle que la page la montre. */
export interface ShownAlert {
  readonly message: string;
  /** La correction en un clic, quand il y en a une. */
  readonly fix?: AlertFix | undefined;
}

/** Une correction en un clic, que « Annuler » défait. */
export interface AlertFix {
  /** Le libellé de son bouton : « Échanger Avant et Après ». */
  readonly label: string;
  /** L'avis qui la confirme : « Change set 2 : Avant et Après échangés. » */
  readonly done: string;
  readonly apply: (source: SourceInput) => SourceInput;
}

export interface SourceAlerts {
  /** Les alertes du texte de chaque zone : un point orange sur son état, leur texte au survol et dans l'étape. */
  readonly zones: readonly (readonly ShownAlert[])[];
  /** Toutes celles qui restent sur la chaîne, une fois chacune : un point orange sur la ligne de la source. */
  readonly all: readonly ShownAlert[];
  /**
   * Les notes du moteur sur les états de chaque zone (un change set importé aux états identiques) : à lire dans
   * l'étape, sans point orange, et sans compter parmi les alertes.
   */
  readonly zoneNotes: readonly (readonly string[])[];
  /** Toutes les notes de la chaîne, une fois chacune : avec les alertes, à l'étape « Diff net ». */
  readonly notes: readonly string[];
}

/** L'alerte de volume d'une session : sur la zone dont le texte fait passer le volume total collé au-delà de 100 Mo. */
export interface VolumeAlert {
  readonly source: number;
  readonly zone: number;
  readonly message: string;
}

/**
 * Au-delà de ce volume total collé, en caractères (un caractère d'un texte COBOL tient sur un octet),
 * NetDiff prévient que le calcul peut ralentir : 100 Mo, la taille prévue pour les plus gros Work Items
 * (spec, stories 107 et 108).
 */
export const MAX_VOLUME = 100_000_000;

/**
 * Les alertes d'une source : un texte qui porte un autre nom qu'elle, celles du moteur (alertes de saisie
 * et code déplacé), et celle du volume total collé. Une alerte du moteur calculée sur des textes remplacés
 * depuis n'est plus montrée ; un Avant qui ressemble trop peu à l'Après précédent non plus, quand l'un des
 * deux porte déjà un autre nom que la source : seul l'avertissement de nom s'affiche alors.
 */
export function sourceAlerts(
  source: SourceInput,
  naming: SourceNaming,
  computation: Computation | null,
  volume: VolumeAlert | null = null,
): SourceAlerts {
  const zones: ShownAlert[][] = Array.from({ length: zoneCount(source) }, () => []);
  naming.warnings.forEach((warning, zone) => {
    if (warning !== undefined) zones[zone]?.push({ message: warning });
  });
  for (const alert of computation?.netDiff.alerts ?? []) {
    const alertZones = alert.states.map(zoneOfState);
    if (!alertZones.every((zone) => computedOn(source, computation!.chain, zone))) continue;
    if (alert.kind === 'low-resemblance' && alertZones.some((zone) => naming.warnings[zone] ?? naming.warnings[zone - 1])) continue;
    const shown: ShownAlert = { message: alert.message, fix: fixOf(alert) };
    for (const zone of alertZones) zones[zone]!.push(shown);
  }
  if (volume?.source === source.id) zones[volume.zone]?.push({ message: volume.message });
  const zoneNotes: string[][] = Array.from({ length: zoneCount(source) }, () => []);
  const notes: string[] = [];
  for (const note of computation?.netDiff.notes ?? []) {
    const noteZones = note.states.map(zoneOfState);
    if (!noteZones.every((zone) => computedOn(source, computation!.chain, zone))) continue;
    for (const zone of noteZones) zoneNotes[zone]!.push(note.message);
    notes.push(note.message);
  }
  return { zones, all: [...new Set(zones.flat())], zoneNotes, notes };
}

function fixOf(alert: Alert): AlertFix | undefined {
  if (alert.kind === 'inverted-pair') {
    const { changeSet } = alert;
    return {
      label: 'Échanger Avant et Après',
      done: `Change set ${changeSet} : Avant et Après échangés.`,
      apply: (source) => swapSides(source, changeSet - 1),
    };
  }
  if (alert.kind === 'change-sets-out-of-order') {
    const [first, second] = alert.changeSets;
    return {
      label: `Échanger les change sets ${first} et ${second}`,
      done: `Change sets ${first} et ${second} échangés.`,
      apply: (source) => swapChangeSets(source, first - 1, second - 1),
    };
  }
  return undefined;
}

/**
 * L'alerte de volume d'une session, s'il y a lieu : sur la zone dont le texte fait passer le volume total
 * collé ou importé au-delà de `MAX_VOLUME`, les sources et leurs zones comptées dans l'ordre. Un texte
 * identique à celui de la zone précédente, gardé une seule fois, ne compte qu'une fois. Dès qu'un texte
 * importé y entre, l'alerte ne parle plus de collage.
 */
export function volumeAlert(sources: readonly SourceInput[]): VolumeAlert | null {
  let volume = 0;
  let imported = false;
  for (const source of sources) {
    for (let zone = 0; zone < zoneCount(source); zone++) {
      const text = textOf(source, zone);
      if (!text || (zone > 0 && textOf(source, zone - 1)?.text === text.text)) continue;
      volume += text.text.length;
      imported ||= text.origin.kind === 'imported';
      if (volume > MAX_VOLUME) {
        const megabytes = Math.round(volume / 1_000_000);
        return {
          source: source.id,
          zone,
          message: `Volume total ${imported ? '' : 'collé '}au-delà de 100 Mo (${megabytes} Mo avec ce texte) : le calcul peut ralentir.`,
        };
      }
    }
  }
  return null;
}
