#!/usr/bin/env python3
"""
Data preparation script for holiAtlas neuroanatomy viewer (Phase 1).
Memory-efficient version: processes one volume at a time.
"""

import sys
import gc
import warnings
warnings.filterwarnings('ignore')

import nibabel as nib
import numpy as np
import pandas as pd
import json
import shutil
from pathlib import Path
from typing import Dict, List, Any, Tuple
from scipy import ndimage

sys.stdout.reconfigure(line_buffering=True)

# Paths
PROJECT_ROOT = Path(__file__).parent.parent
ASSETS_DIR = PROJECT_ROOT / "assets" / "holiatlas"
OUTPUT_DIR = PROJECT_ROOT / "public" / "assets"
ATLAS_OUTPUT_DIR = OUTPUT_DIR / "holiatlas"

SOURCE_DIR = Path("/home/Haroun/Downloads/atlas_v1.0")

ANATOMICAL_GROUPS = {
    'Right Frontal Lobe': 'Neocortex',
    'Left Frontal Lobe': 'Neocortex',
    'Right Parietal Lobe': 'Neocortex',
    'Left Parietal Lobe': 'Neocortex',
    'Right Temporal Lobe': 'Neocortex',
    'Left Temporal Lobe': 'Neocortex',
    'Right Occipital Lobe': 'Neocortex',
    'Left Occipital Lobe': 'Neocortex',
    'Right Hippocampus': 'Hippocampus/Limbic',
    'Left Hippocampus': 'Hippocampus/Limbic',
    'Right Amigdala': 'Hippocampus/Limbic',
    'Left Amigdala': 'Hippocampus/Limbic',
    'Right Limbic Lobe': 'Hippocampus/Limbic',
    'Left Limbic Lobe': 'Hippocampus/Limbic',
    'Right Insular Lobe': 'Hippocampus/Limbic',
    'Left Insular Lobe': 'Hippocampus/Limbic',
    'Right Thalamus': 'Subcortical Nuclei',
    'Left Thalamus': 'Subcortical Nuclei',
    'Right Accumbens': 'Subcortical Nuclei',
    'Left Accumbens': 'Subcortical Nuclei',
    'Right Caudate': 'Subcortical Nuclei',
    'Left Caudate': 'Subcortical Nuclei',
    'Right Pallidum': 'Subcortical Nuclei',
    'Left Pallidum': 'Subcortical Nuclei',
    'Right Putamen': 'Subcortical Nuclei',
    'Left Putamen': 'Subcortical Nuclei',
    'Right Substantia Nigra': 'Subcortical Nuclei',
    'Left Substantia Nigra': 'Subcortical Nuclei',
    'Right Subthalamic Nucleus': 'Subcortical Nuclei',
    'Left Subthalamic Nucleus': 'Subcortical Nuclei',
    'Right Red Nucleus': 'Subcortical Nuclei',
    'Left Red Nucleus': 'Subcortical Nuclei',
    'Right Basal Forebrain': 'Subcortical Nuclei',
    'Left Basal Forebrain': 'Subcortical Nuclei',
    'Brainstem': 'Brainstem',
    'Right Cerebellar GM': 'Cerebellum',
    'Left Cerebellar GM': 'Cerebellum',
    'Right Cerebellum WM': 'Cerebellum',
    'Left Cerebellum WM': 'Cerebellum',
    'Right Cerebrum WM': 'White Matter',
    'Left Cerebrum WM': 'White Matter',
    '3rd Ventricle': 'CSF/Ventricles',
    '4th Ventricle': 'CSF/Ventricles',
    'Right Inferior Lateral Ventricle': 'CSF/Ventricles',
    'Left Inferior Lateral Ventricle': 'CSF/Ventricles',
    'Right Lateral Ventricle': 'CSF/Ventricles',
    'Left Lateral Ventricle': 'CSF/Ventricles',
    'CSF Hull': 'CSF/Ventricles',
    'Background': 'Background',
    'Empty': 'Background',
    'vessels+connective tissue': 'Other',
    'WM Lesion': 'Other',
}

STRUCTURE_COLORS = {
    'Background': '#000000',
    '3rd Ventricle': '#4A90E2',
    '4th Ventricle': '#4A90E2',
    'Right Inferior Lateral Ventricle': '#5DA0E5',
    'Left Inferior Lateral Ventricle': '#5DA0E5',
    'Right Lateral Ventricle': '#7BB0F0',
    'Left Lateral Ventricle': '#7BB0F0',
    'CSF Hull': '#99C9FF',
    'Right Frontal Lobe': '#FF6B35',
    'Left Frontal Lobe': '#FF6B35',
    'Right Parietal Lobe': '#FF8C57',
    'Left Parietal Lobe': '#FF8C57',
    'Right Temporal Lobe': '#FFA726',
    'Left Temporal Lobe': '#FFA726',
    'Right Occipital Lobe': '#FFC107',
    'Left Occipital Lobe': '#FFC107',
    'Right Limbic Lobe': '#9C27B0',
    'Left Limbic Lobe': '#9C27B0',
    'Right Hippocampus': '#BA68C8',
    'Left Hippocampus': '#BA68C8',
    'Right Amigdala': '#E91E63',
    'Left Amigdala': '#E91E63',
    'Right Insular Lobe': '#D1C4E9',
    'Left Insular Lobe': '#D1C4E9',
    'Right Thalamus': '#4CAF50',
    'Left Thalamus': '#4CAF50',
    'Right Accumbens': '#8BC34A',
    'Left Accumbens': '#8BC34A',
    'Right Caudate': '#CDDC39',
    'Left Caudate': '#CDDC39',
    'Right Pallidum': '#FFEB3B',
    'Left Pallidum': '#FFEB3B',
    'Right Putamen': '#FFC107',
    'Left Putamen': '#FFC107',
    'Right Substantia Nigra': '#9C27B0',
    'Left Substantia Nigra': '#9C27B0',
    'Right Subthalamic Nucleus': '#673AB7',
    'Left Subthalamic Nucleus': '#673AB7',
    'Right Red Nucleus': '#3F51B5',
    'Left Red Nucleus': '#3F51B5',
    'Right Basal Forebrain': '#00BCD4',
    'Left Basal Forebrain': '#00BCD4',
    'Brainstem': '#00BCD4',
    'Right Cerebellar GM': '#26A69A',
    'Left Cerebellar GM': '#26A69A',
    'Right Cerebellum WM': '#009688',
    'Left Cerebellum WM': '#009688',
    'Right Cerebrum WM': '#E0E0E0',
    'Left Cerebrum WM': '#E0E0E0',
    'vessels+connective tissue': '#607D8B',
    'WM Lesion': '#F44336',
}

GROUP_COLORS = {
    'Neocortex': '#FF6B35',
    'Hippocampus/Limbic': '#BA68C8',
    'Subcortical Nuclei': '#4CAF50',
    'Brainstem': '#00BCD4',
    'Cerebellum': '#26A69A',
    'White Matter': '#E0E0E0',
    'CSF/Ventricles': '#4A90E2',
    'Background': '#000000',
    'Other': '#808080',
}


def hex_to_rgb(hex_color: str) -> Dict[str, int]:
    hex_color = hex_color.lstrip('#')
    return {'r': int(hex_color[0:2], 16), 'g': int(hex_color[2:4], 16), 'b': int(hex_color[4:6], 16)}


def quantize_volume(data: np.ndarray, percentile: float = 99.5) -> np.uint16:
    lower = np.percentile(data, 100 - percentile)
    upper = np.percentile(data, percentile)
    clipped = np.clip(data, lower, upper)
    if upper > lower:
        normalized = (clipped - lower) / (upper - lower)
    else:
        normalized = np.zeros_like(clipped)
    return (normalized * 65535).astype(np.uint16)


def compute_label_geometry(label_data: np.ndarray, label_ids: List[int]) -> Tuple[Dict, Dict, Dict]:
    """
    Compute bounding boxes, centroids, voxel counts slice-by-slice (memory-efficient).
    Processes one 2D slice at a time instead of loading all coordinates at once.
    """
    bboxes: Dict[int, Dict[str, int]] = {}
    centroid_sums: Dict[int, List[float]] = {}
    voxel_counts: Dict[int, int] = {}

    INF = float('inf')
    for lid in label_ids:
        bboxes[lid] = {'x_min': INF, 'x_max': -INF, 'y_min': INF, 'y_max': -INF, 'z_min': INF, 'z_max': -INF}
        centroid_sums[lid] = [0.0, 0.0, 0.0]
        voxel_counts[lid] = 0

    depth = label_data.shape[0]
    print(f"    Processing {depth} z-slices...")

    for z in range(depth):
        slice_2d = label_data[z, :, :]
        unique_vals, counts = np.unique(slice_2d, return_counts=True)

        for val, count in zip(unique_vals, counts):
            lid = int(val)
            if lid == 0:
                continue
            if lid not in bboxes:
                bboxes[lid] = {'x_min': INF, 'x_max': -INF, 'y_min': INF, 'y_max': -INF, 'z_min': INF, 'z_max': -INF}
                centroid_sums[lid] = [0.0, 0.0, 0.0]
                voxel_counts[lid] = 0

            ys, xs = np.where(slice_2d == lid)
            if len(xs) == 0:
                continue

            bbox = bboxes[lid]
            bbox['x_min'] = min(bbox['x_min'], int(xs.min()))
            bbox['x_max'] = max(bbox['x_max'], int(xs.max()))
            bbox['y_min'] = min(bbox['y_min'], int(ys.min()))
            bbox['y_max'] = max(bbox['y_max'], int(ys.max()))
            bbox['z_min'] = min(bbox['z_min'], z)
            bbox['z_max'] = max(bbox['z_max'], z)

            centroid_sums[lid][0] += float(xs.sum())
            centroid_sums[lid][1] += float(ys.sum())
            centroid_sums[lid][2] += float(z * len(xs))
            voxel_counts[lid] += int(count)

        if (z + 1) % 50 == 0:
            print(f"    Slice {z + 1}/{depth}")

    centroids = {}
    for lid in bboxes:
        vc = voxel_counts[lid]
        bbox = bboxes[lid]
        if vc == 0:
            bboxes[lid] = {'x_min': 0, 'x_max': 0, 'y_min': 0, 'y_max': 0, 'z_min': 0, 'z_max': 0}
            centroids[lid] = {'x': 0.0, 'y': 0.0, 'z': 0.0}
        else:
            bboxes[lid] = {
                'x_min': int(bbox['x_min']), 'x_max': int(bbox['x_max']),
                'y_min': int(bbox['y_min']), 'y_max': int(bbox['y_max']),
                'z_min': int(bbox['z_min']), 'z_max': int(bbox['z_max']),
            }
            centroids[lid] = {
                'x': centroid_sums[lid][0] / vc,
                'y': centroid_sums[lid][1] / vc,
                'z': centroid_sums[lid][2] / vc,
            }

    return bboxes, centroids, voxel_counts


def load_excel_metadata(excel_path: Path) -> pd.DataFrame:
    df = pd.read_excel(excel_path, sheet_name='Sheet1')
    df.columns = [
        'sub_structure_name', 'label', 'structure_name', 'structure_label',
        'tissue_name', 'tissue_label', 'organ_label', 'organ_id',
        'hemisphere_id', 'left_right_label', 'notes'
    ]
    df = df.dropna(subset=['sub_structure_name', 'label'])
    df = df[df['sub_structure_name'].astype(str).str.strip() != '']
    df = df[df['sub_structure_name'].astype(str) != 'NaN']
    df['label'] = df['label'].astype(int)
    for col in ['sub_structure_name', 'structure_name', 'tissue_name', 'left_right_label', 'notes']:
        if col in df.columns:
            df[col] = df[col].fillna('Unknown').astype(str).str.strip()
    return df


def build_labels_manifest(df, substructure_data):
    print("  Computing bounding boxes and centroids...")
    label_ids = df['label'].tolist()
    bboxes, centroids, voxel_counts = compute_label_geometry(substructure_data, label_ids)
    print(f"  Geometry computed for {len(label_ids)} labels")

    labels = []
    for _, row in df.iterrows():
        label_id = int(row['label'])
        sub_structure_name = str(row['sub_structure_name']).strip()
        structure_name = str(row['structure_name']).strip() if pd.notna(row['structure_name']) else sub_structure_name
        tissue_name = str(row['tissue_name']).strip() if pd.notna(row['tissue_name']) else 'Unknown'
        hemisphere = str(row['left_right_label']).strip() if pd.notna(row['left_right_label']) else 'Center'

        color_hex = STRUCTURE_COLORS.get(
            structure_name,
            GROUP_COLORS.get(ANATOMICAL_GROUPS.get(structure_name, 'Other'), '#808080')
        )
        rgb = hex_to_rgb(color_hex)
        group = ANATOMICAL_GROUPS.get(structure_name, 'Other')

        labels.append({
            'id': label_id,
            'name': sub_structure_name,
            'parent_structure': structure_name,
            'structure_name': structure_name,
            'group': group,
            'tissue_type': tissue_name,
            'hemisphere': hemisphere,
            'color': {'hex': color_hex, 'rgb': rgb},
            'bounding_box': bboxes[label_id],
            'centroid': centroids[label_id],
            'voxel_count': voxel_counts[label_id],
        })

    labels.sort(key=lambda l: l['id'])
    return labels


def build_group_mappings(labels):
    groups_dict = {}
    for label in labels:
        group_name = label['group']
        if group_name not in groups_dict:
            groups_dict[group_name] = {
                'structures': [],
                'color': label['color']['hex'],
                'tissue_type': label['tissue_type'],
            }
        groups_dict[group_name]['structures'].append({
            'id': label['id'],
            'name': label['name'],
            'parent_structure': label['parent_structure'],
        })

    groups_list = []
    for group_name in sorted(groups_dict.keys()):
        groups_list.append({'name': group_name, **groups_dict[group_name]})
    return groups_list


def build_coordinate_system(t1_img):
    affine = t1_img.affine
    return {
        'dimensions': list(t1_img.shape),
        'voxel_size': [float(abs(affine[0, 0])), float(abs(affine[1, 1])), float(abs(affine[2, 2]))],
        'origin': [float(affine[0, 3]), float(affine[1, 3]), float(affine[2, 3])],
        'orientation': 'RAS',
        'affine': affine.tolist(),
    }


def save_npz_compressed(filepath: Path, data: np.ndarray, name: str = 'data'):
    np.savez_compressed(filepath, **{name: data})


def process_single_volume(filepath: Path, percentile: float = 99.5) -> np.ndarray:
    """Load one volume, quantize, and return - freeing memory after."""
    print(f"  Loading {filepath.name}...")
    img = nib.load(str(filepath))
    data = img.get_fdata()
    print(f"    Shape: {data.shape}, dtype: {data.dtype}, range: [{data.min():.1f}, {data.max():.1f}]")
    quantized = quantize_volume(data, percentile)
    del data, img
    gc.collect()
    return quantized


def prepare_atlas_assets():
    print("=" * 60)
    print("HoliAtlas Data Preparation - Phase 1")
    print("=" * 60)

    ATLAS_OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)

    # Copy source files
    source_files = {
        'T1w_average.nii.gz': 'T1w_average.nii.gz',
        'T2w_average.nii.gz': 'T2w_average.nii.gz',
        'structure_atlas.nii.gz': 'structure_atlas.nii.gz',
        'substructure_atlas.nii.gz': 'substructure_atlas.nii.gz',
        'HoliBrain_Protocol_v1.0.xlsx': 'HoliBrain_Protocol_v1.0.xlsx',
    }
    for src_name, dst_name in source_files.items():
        src = SOURCE_DIR / src_name
        dst = ASSETS_DIR / dst_name
        if src.exists() and not dst.exists():
            shutil.copy2(src, dst)
            print(f"  Copied {src_name}")

    missing = [f for f in source_files if not (ASSETS_DIR / f).exists()]
    if missing:
        print(f"\nERROR: Missing: {missing}")
        print(f"Ensure files in {ASSETS_DIR}")
        return

    # Process each MRI volume separately (memory-efficient)
    print("\nProcessing MRI volumes...")
    t1_quant = process_single_volume(ASSETS_DIR / 'T1w_average.nii.gz')
    save_npz_compressed(ATLAS_OUTPUT_DIR / 't1_quantized.npz', t1_quant, 't1')
    del t1_quant
    gc.collect()

    t2_quant = process_single_volume(ASSETS_DIR / 'T2w_average.nii.gz')
    save_npz_compressed(ATLAS_OUTPUT_DIR / 't2_quantized.npz', t2_quant, 't2')
    del t2_quant
    gc.collect()

    # Load label atlases (much smaller)
    print("\nLoading label atlases...")
    structure_img = nib.load(str(ASSETS_DIR / 'structure_atlas.nii.gz'))
    substructure_img = nib.load(str(ASSETS_DIR / 'substructure_atlas.nii.gz'))
    structure_data = structure_img.get_fdata().astype(np.uint16)
    substructure_data = substructure_img.get_fdata().astype(np.uint16)
    print(f"  Structure atlas: {len(np.unique(structure_data))} labels")
    print(f"  Substructure atlas: {len(np.unique(substructure_data))} labels")

    # Save label volumes
    np.save(ATLAS_OUTPUT_DIR / 'structure_labels.npy', structure_data.astype(np.uint16))
    np.save(ATLAS_OUTPUT_DIR / 'substructure_labels.npy', substructure_data.astype(np.uint16))

    # Get coordinate system from T1 image
    coord_meta = build_coordinate_system(structure_img)  # same affine as T1

    # Load Excel metadata
    print("\nProcessing label metadata...")
    df = load_excel_metadata(ASSETS_DIR / 'HoliBrain_Protocol_v1.0.xlsx')
    print(f"  {len(df)} rows")

    # Build labels manifest
    print("Building labels manifest...")
    labels = build_labels_manifest(df, substructure_data)
    print(f"  {len(labels)} labels")

    # Save labels.json
    with open(OUTPUT_DIR / 'labels.json', 'w') as f:
        json.dump(labels, f, indent=2)

    # Build groups
    groups = build_group_mappings(labels)
    with open(OUTPUT_DIR / 'groups.json', 'w') as f:
        json.dump(groups, f, indent=2)

    # Save coordinate system
    with open(OUTPUT_DIR / 'coordinate_system.json', 'w') as f:
        json.dump(coord_meta, f, indent=2)

    # Save contrasts manifest
    contrasts = {
        't1': {'path': 'assets/holiatlas/t1_quantized.npz', 'description': 'Normalized T1-weighted average'},
        't2': {'path': 'assets/holiatlas/t2_quantized.npz', 'description': 'Normalized T2-weighted average'},
    }
    with open(OUTPUT_DIR / 'contrasts.json', 'w') as f:
        json.dump(contrasts, f, indent=2)

    # Clean up large arrays
    del structure_data, substructure_data
    gc.collect()

    print("\n" + "=" * 60)
    print("PREPARATION COMPLETE")
    print("=" * 60)
    print(f"Structures: {len(labels)}, Groups: {len(groups)}")
    print(f"Output: {OUTPUT_DIR}")
    for g in groups:
        print(f"  - {g['name']}: {len(g['structures'])} structures")


if __name__ == '__main__':
    prepare_atlas_assets()