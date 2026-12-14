export interface Label {
  id: number;
  name: string;
  parent_structure: string;
  structure_name: string;
  group: string;
  tissue_type: string;
  hemisphere: string;
  color: {
    hex: string;
    rgb: { r: number; g: number; b: number };
  };
  bounding_box: {
    x_min: number;
    x_max: number;
    y_min: number;
    y_max: number;
    z_min: number;
    z_max: number;
  };
  centroid: { x: number; y: number; z: number };
  voxel_count: number;
}

export interface GroupInfo {
  name: string;
  structures: Array<{ id: number; name: string; parent_structure: string }>;
  color: string;
  tissue_type: string;
}

export interface CoordinateSystem {
  dimensions: number[];
  voxel_size: number[];
  origin: number[];
  orientation: string;
  affine: number[][];
}

export interface ContrastInfo {
  path: string;
  description: string;
}

export type ContrastType = string;

export type AtlasSourceId = 'holiatlas' | 'nextbrain' | 'innerear' | 'cardiac' | 'jhuwm';

export interface AtlasData {
  labels: Label[];
  labelsFr: Label[];
  groups: GroupInfo[];
  groupsFr: GroupInfo[];
  coordinateSystem: CoordinateSystem | null;
  contrasts: Record<string, ContrastInfo>;
  atlasSource: AtlasSourceId;
  dimensions: [number, number, number];
}