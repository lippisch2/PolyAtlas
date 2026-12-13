import { AtlasSourceId } from './types';

export type { AtlasSourceId };

/** Absolute asset URL with a per-build cache-busting query. */
export function assetUrl(path: string): string {
  if (!path) return '';
  const url = path.startsWith('/') ? path : `/${path}`;
  const version = typeof __ASSET_VERSION__ === 'string' ? __ASSET_VERSION__ : 'dev';
  return `${url}${url.includes('?') ? '&' : '?'}v=${version}`;
}

export interface AtlasSourceConfig {
  id: AtlasSourceId;
  /** Short label shown in the atlas selector. */
  label: string;
  /** Accent colour for the selector button. */
  color: string;
  labelsPath: string;
  groupsPath: string;
  contrastsPath: string;
  coordPath: string | null;
  /** NPZ label volume used for the coloured overlay. */
  labelUrl: string;
  fallbackDimensions: [number, number, number];
  /** Groups (in display order) that are never rendered but still named on hover. */
  hiddenGroups: string[];
  /** Convert snake_case label names to Title Case for the cursor tooltip. */
  prettifyNames: boolean;
  /** Drop the id-0 background label (NextBrain/packages use it as "Unknown"). */
  dropZeroId: boolean;
  /** Source citation for the atlas (displayed when the info button is tapped). */
  source: { name: string; url?: string };
  /** Show a legend-like ordering hint when sorting groups. */
  groupOrder: string[];
  contrastLabels: Record<string, { label: string; color: string }>;
}

export const ATLAS_SOURCES: Record<AtlasSourceId, AtlasSourceConfig> = {
  holiatlas: {
    id: 'holiatlas',
    label: 'HoliAtlas',
    color: '#4a90e2',
    labelsPath: '/assets/labels.json',
    groupsPath: '/assets/groups.json',
    contrastsPath: '/assets/contrasts.json',
    coordPath: null,
    labelUrl: '/assets/holiatlas/substructure_labels.npz',
    fallbackDimensions: [362, 434, 362],
    hiddenGroups: ['White Matter'],
    prettifyNames: false,
    dropZeroId: false,
    source: { name: 'HoliAtlas', url: 'https://www.openanatomy.org/' },
    groupOrder: ['Neocortex', 'Subcortical Nuclei', 'Hippocampus/Limbic', 'Cerebellum', 'Brainstem', 'CSF/Ventricles', 'Other'],
    contrastLabels: {
      t1: { label: 'T1', color: '#4a90e2' },
      t2: { label: 'T2', color: '#c0c0c0' },
    },
  },
  nextbrain: {
    id: 'nextbrain',
    label: 'NextBrain',
    color: '#ff6b35',
    labelsPath: '/assets/nextbrain_labels.json',
    groupsPath: '/assets/nextbrain_groups.json',
    contrastsPath: '/assets/nextbrain_contrasts.json',
    coordPath: '/assets/nextbrain_coordinate_system.json',
    labelUrl: '/assets/nextbrain/substructure_labels.npz',
    fallbackDimensions: [447, 865, 588],
    hiddenGroups: ['White Matter'],
    prettifyNames: true,
    dropZeroId: true,
    source: { name: 'NextBrain (ds007677)', url: 'https://openneuro.org/datasets/ds007677' },
    groupOrder: ['Neocortex', 'Subcortical Nuclei', 'Hippocampus/Limbic', 'Cerebellum', 'Brainstem', 'CSF/Ventricles', 'Other'],
    contrastLabels: {
      he: { label: 'H&E', color: '#c65d8a' },
      lfb: { label: 'LFB', color: '#4a90e2' },
    },
  },
  innerear: {
    id: 'innerear',
    label: 'Inner Ear',
    color: '#2ecc71',
    labelsPath: '/assets/innerear/labels.json',
    groupsPath: '/assets/innerear/groups.json',
    contrastsPath: '/assets/innerear/contrasts.json',
    coordPath: '/assets/innerear/coordinate_system.json',
    labelUrl: '/assets/innerear/labels.npz',
    fallbackDimensions: [256, 256, 265],
    hiddenGroups: [],
    prettifyNames: false,
    dropZeroId: true,
    source: { name: 'SPL Inner Ear Atlas (2018)', url: 'https://www.openanatomy.org/atlases/nac/inner-ear-2018-02.zip' },
    groupOrder: ['Structures'],
    contrastLabels: {
      ct: { label: 'CT', color: '#9aa7b0' },
    },
  },
  cardiac: {
    id: 'cardiac',
    label: 'Cardiac',
    color: '#e74c3c',
    labelsPath: '/assets/cardiac/labels.json',
    groupsPath: '/assets/cardiac/groups.json',
    contrastsPath: '/assets/cardiac/contrasts.json',
    coordPath: '/assets/cardiac/coordinate_system.json',
    labelUrl: '/assets/cardiac/labels.npz',
    fallbackDimensions: [256, 256, 256],
    hiddenGroups: [],
    prettifyNames: false,
    dropZeroId: true,
    source: { name: 'Cardiac Atlas (AMRG)', url: 'https://www.cardiacatlas.org/' },
    groupOrder: ['Structures'],
    contrastLabels: {},
  },
  jhuwm: {
    id: 'jhuwm',
    label: 'JHU WM Tract',
    color: '#8e44ad',
    labelsPath: '/assets/jhuwm/labels.json',
    groupsPath: '/assets/jhuwm/groups.json',
    contrastsPath: '/assets/jhuwm/contrasts.json',
    coordPath: '/assets/jhuwm/coordinate_system.json',
    labelUrl: '/assets/jhuwm/labels.npz',
    fallbackDimensions: [182, 218, 182],
    hiddenGroups: [],
    prettifyNames: false,
    dropZeroId: true,
    source: { name: 'JHU WM Tract Atlas', url: 'https://www.mristudio.org/jhu-wm-tract-atlas/' },
    groupOrder: ['White Matter', 'Other'],
    contrastLabels: {
      fa: { label: 'FA', color: '#9aa7b0' },
      md: { label: 'MD', color: '#9aa7b0' },
    },
  },
};

export const ATLAS_SOURCE_LIST: AtlasSourceId[] = ['holiatlas', 'nextbrain', 'innerear', 'jhuwm'];

export function atlasConfig(id: AtlasSourceId): AtlasSourceConfig {
  return ATLAS_SOURCES[id];
}

export function resolveContrastLabel(
  cfg: AtlasSourceConfig,
  key: string
): { label: string; color: string } {
  return cfg.contrastLabels[key] ?? { label: key.toUpperCase(), color: '#ff6b35' };
}
