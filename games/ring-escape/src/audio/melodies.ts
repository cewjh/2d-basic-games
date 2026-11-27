import type { NoteTimbre } from '@games/audio';
import type { MelodyId } from '../sim';

export interface MelodySpec {
  id: MelodyId;
  label: string;
  notes: readonly number[];
}

export const MELODIES: Record<MelodyId, MelodySpec> = {
  pentatonic: {
    id: 'pentatonic',
    label: 'Yükselen Pentatonik',
    notes: [60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84, 86, 88]
  },
  'ode-to-joy': {
    id: 'ode-to-joy',
    label: 'Neşeye Övgü',
    notes: [
      64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 64, 62, 62,
      64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 62, 60, 60
    ]
  },
  'fur-elise': {
    id: 'fur-elise',
    label: 'Für Elise',
    notes: [
      76, 75, 76, 75, 76, 71, 74, 72, 69,
      60, 64, 69, 71, 64, 68, 71, 72,
      64, 76, 75, 76, 75, 76, 71, 74, 72, 69
    ]
  },
  'canon-d': {
    id: 'canon-d',
    label: 'Canon in D',
    notes: [78, 76, 74, 73, 71, 69, 71, 73, 74, 73, 71, 69, 67, 66, 67, 64]
  },
  'mountain-king': {
    id: 'mountain-king',
    label: 'Dağ Kralı',
    notes: [
      62, 64, 65, 67, 69, 65, 69,
      68, 64, 68, 67, 63, 67,
      62, 64, 65, 67, 69, 65, 69, 74, 72, 69, 65, 69, 72
    ]
  }
};

export const MELODY_IDS: readonly MelodyId[] = [
  'pentatonic',
  'ode-to-joy',
  'fur-elise',
  'canon-d',
  'mountain-king'
];

export const TIMBRE_LABELS: Record<NoteTimbre, string> = {
  marimba: 'Marimba',
  bell: 'Çan',
  synth: 'Synth'
};
