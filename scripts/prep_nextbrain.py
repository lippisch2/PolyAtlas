#!/usr/bin/env python3
"""
NextBrain data prep script for PolyAtlas.

Converts NextBrain NIfTI data (sub-01) into quantized NPZ volumes + JSON manifests
for use in the PolyAtlas viewer.

Source: /home/Haroun/Downloads/ds007677-download/ (OpenNeuro ds007677)
Output: public/assets/nextbrain/ (NPZ volumes + label JSON)
"""

import json
import shutil
import gc
from pathlib import Path
import numpy as np
import nibabel as nb

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------
HOME = Path.home()
SOURCE_DIR = HOME / "Downloads" / "ds007677-download"
OUTPUT_DIR = Path("public") / "assets" / "nextbrain"
ASSETS_DIR = Path("public") / "assets"

SOURCE_SUB01 = SOURCE_DIR / "derivatives" / "sub-01" / "ses-01" / "anat"

# ---------------------------------------------------------------------------
# Label groups (clinical groupings matching HoliAtlas for UI consistency)
# ---------------------------------------------------------------------------
# NextBrain labels -> group mapping based on label name keywords
GROUP_RULES = [
    # (group_name, [keywords that match label name])
    ("Neocortex", ["gyrus", "cortex", "area_", "striate", "insular", "parstriangularis",
                   "parsopercularis", "parsorbitalis", "roland", "precentral", "postcentral",
                   "superiorfrontal", "middletemporal", "inferiortemporal", "fusiform",
                   "lingual", "cuneus", "precuneus", "occipital", "parietal", "frontal",
                   "temporal", "cingulate", "retrosplenial", "parahippocampal",
                   "entorhinal", "presubiculum", "subiculum", "transversetemporal",
                   "supramarginal", "angular", "heschl", "planum", "frontalpole",
                   "temporalpole", "occipitalpole", "calcarine", "pericalcarine",
                   "isthmuscingulate", "posteriorcingulate", "anteriorcingulate",
                   "rostralanteriorcingulate", "rostralmiddlefrontal",
                   "superiorfrontal", "superiorparietal", "superiortemporal",
                   "lateraloccipital", "lateralorbitofrontal", "medialorbitofrontal",
                   "paracentral", "parsorbitalis", "parsopercularis", "parstriangularis",
                   "bankssts", "caudalanteriorcingulate", "caudalmiddlefrontal"]),
    ("CSF/Ventricles", ["ventricle", "third_ventricle", "fourth_ventricle",
                        "lateral_ventricle", "atrium_of_lateral_ventricle",
                        "inferior_horn", "posterior_horn", "cerebral_aqueduct",
                        "velum_interpositum", "preoptic_recess", "pineal_recess",
                        "suprapineal_recess", "choroid_plexus", "csf", "interventricular_foramen",
                        "subfornical_organ", "organum_vasculosum", "median_eminence"]),
    ("Hippocampus/Limbic", ["hippocampus", "hippocampal", "dentate", "ca1", "ca2", "ca3",
                            "ca4", "subiculum", "subicul", "presubiculum", "parasubiculum",
                            "prosubiculum", "entorhinal", "amygdala", "amygdaloid",
                            "fornix", "fimbria", "indusium_griseum", "septum", "septoh",
                            "limbic", "uncus", "uncal", "retrosplenial", "parahippocampal",
                            "lingual_gyrus", "isthmus_cingulate"]),
    ("Subcortical Nuclei", ["thalamus", "thalamic", "pallidum", "putamen", "caudate",
                            "accumbens", "globus", "nucleus_accumbens", "nucleus_caudatus",
                            "nucleus_accumbens", "red_nucleus", "substantia_nigra",
                            "oculomotor", "trochlear", "trigeminal", "abducens",
                            "facial", "vestibulocochlear", "cochlear", "olivary",
                            "olive", "raphe", "cuneate", "gracile", "arcuate",
                            "hypoglossal", "accessory", "ambiguus", "solitary",
                            "dorsal_motor", "paratrigeminal", "interstitial",
                            "medial_geniculate", "lateral_geniculate", "inferior_colliculus",
                            "superior_colliculus", "pretectal", "periaqueductal",
                            "edinger", "parabrachial", "locus", "nucleus_coeruleus",
                            "parabigeminal", "cuneiform", "pedunculopontine",
                            "mesencephalic", "pontine", "medulla", "medullary",
                            "pons", "pontine_", "bulbar", "reticular", "locus_coeruleus",
                            "raphe_", "nucleus_raphe", "paramedian", "parabrachial"]),
    ("Cerebellum", ["cerebellum", "cerebellar", "crus", "lobule", "flocculus",
                    "nodulus", "uvula", "tonsil", "pyramis", "biventral", "culmen",
                    "declive", "folium", "semilunar", "dentate", "interpositus",
                    "fastigial", "globose", "emboliform", "purkinje", "granular",
                    "molecular", "climbing", "climber", "vermis", "hemisphere_cerebell",
                    "deep_nuclei_cerebell", "vestibulocerebell", "spinocerebell",
                    "vestibulocerebell"]),
    ("Brainstem", ["midbrain", "mesencephalon", "pons", "medulla", "bulbar",
                   "reticular", "tegmentum", "tectum", "colliculus", "cerebral_peduncle",
                   "crus_cerebri", "cerebral_peduncle", "substantia_nigra", "red_nucleus",
                   "periaqueductal", "pretectal", "edinger", "oculomotor",
                   "trochlear", "abducens", "facial", "vestibulocochlear",
                   "trigeminal", "hypoglossal", "accessory", "vagus", "glossopharyngeal",
                   "corticospinal", "corticobulbar", "medial_lemniscus", "lateral_lemniscus",
                   "spinal_lemniscus", "trigeminal_lemniscus", "pontine_", "bulbar"]),
    ("White Matter", ["white_matter", "wm_", "corona_radiata", "internal_capsule",
                      "external_capsule", "extreme_capsule", "uncinate_fasciculus",
                      "superior_longitudinal_fasciculus", "inferior_longitudinal_fasciculus",
                      "arcuate_fasciculus", "forceps", "corpus_callosum", "callosum",
                      "anterior_commissure", "posterior_commissure", "hippocampal_commissure",
                      "habenular_commissure", "optic_radiation", "geniculocalcarine",
                      "meyer", "geniculocalcarine", "retrolenticular", "sublenticular",
                      "retrolenticular", "corticospinal", "corticobulbar",
                      "medial_lemniscus", "lateral_lemniscus", "spinal_lemniscus",
                      "trigeminal_lemniscus", "medial_lemniscal", "superior_cerebellar_peduncle",
                      "middle_cerebellar_peduncle", "inferior_cerebellar_peduncle",
                      "pontocerebellar", "corticopontine", "frontopontine",
                      "occipitopontine", "parietopontine", "temporopontine",
                      "inferior_cerebellar_peduncle", "superior_cerebellar_peduncle",
                      "superior_cerebellar", "inferior_cerebellar", "middle_cerebellar",
                      "restiform_body", "juxtarestiform", "inferior_cerebellar_peduncle",
                      "anterior_limb", "posterior_limb", "genu", "retrolenticular",
                      "sublenticular", "retrolenticular", "anterior_thalamic_radiation",
                      "inferior_thalamic_radiation", "posterior_thalamic_radiation",
                      "mammillothalamic", "mammillothalamic_tract", "cingulum",
                      "cingulum_bundle", "fasciculus_longitudinalis", "superior_longitudinal_fasciculus",
                      "inferior_longitudinal_fasciculus", "arcuate_fasciculus",
                      "middle_longitudinal_fasciculus", "vertical_fasciculus",
                      "short_fasciculus", "short_association", "long_association",
                      "projection_fiber", "projection_fibers", "association_fiber",
                      "association_fibers", "commissural", "commissure", "fornix",
                      "fimbria", "stria_terminalis", "stria_medullaris",
                      "optic_tract", "optic_radiation", "geniculocalcarine",
                      "meyer", "retinogeniculate", "geniculate", "medial_geniculate",
                      "lateral_geniculate", "auditory_radiation", "visual_radiation"]),
    ("Other", ["unknown", "other", "unspecified", "misc", "blood_vessel",
               "vasculature", "meninges", "pia", "arachnoid", "dura",
               "choroid_plexus", "ependyma", "subependymal", "periventricular",
               "perivascular", "perivascular_space", "virchow_robin", "glymphatic"]),
    ("Background", ["background", "outside", "non_brain", "air", "skull", "scalp"]),
]

# ---------------------------------------------------------------------------
# Helper functions
# ---------------------------------------------------------------------------
def clamp(v, lo, hi):
    return max(lo, min(hi, v))

def label_to_group(label_name):
    """Map a label name to a group using keyword rules."""
    name_lower = label_name.lower()
    for group_name, keywords in GROUP_RULES:
        for kw in keywords:
            if kw.lower() in name_lower:
                return group_name
    return "Other"

def parse_lut(lut_path):
    """Parse a FreeSurfer-style LUT file.
    Format: id name r g b a
    """
    labels = []
    with open(lut_path, 'r') as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith('#'):
                continue
            parts = line.split()
            if len(parts) < 6:
                continue
            try:
                lid = int(parts[0])
                name = parts[1]
                r, g, b, a = int(parts[2]), int(parts[3]), int(parts[4]), int(parts[5])
                labels.append({
                    'id': lid,
                    'name': name,
                    'color': {'hex': f'#{r:02x}{g:02x}{b:02x}',
                              'rgb': {'r': r, 'g': g, 'b': b}},
                    'group': label_to_group(name),
                    'tissue_type': 'histology',
                    'hemisphere': 'unknown',
                    'bounding_box': {'x_min': 0, 'x_max': 0, 'y_min': 0, 'y_max': 0,
                                   'z_min': 0, 'z_max': 0},
                    'centroid': {'x': 0, 'y': 0, 'z': 0},
                    'voxel_count': 0,
                })
            except (ValueError, IndexError):
                continue
    return labels

def save_npz_compressed(path, arr, name):
    """Save array as compressed NPZ (Fortran order uint16)."""
    arr = np.ascontiguousarray(arr, dtype=np.uint16)
    # Save as Fortran-ordered (column-major) to match numpy default
    arr_fortran = np.asfortranarray(arr)
    np.savez_compressed(path, **{name: arr_fortran})

def compute_bounding_boxes(labels, data_shape):
    """Compute bounding boxes and centroids from label data.
    We don't have the label data here, so return empty bboxes.
    The viewer doesn't strictly require them.
    """
    for label in labels:
        label['bounding_box'] = {'x_min': 0, 'x_max': 0, 'y_min': 0, 'y_max': 0,
                                  'z_min': 0, 'z_max': 0}
        label['centroid'] = {'x': 0, 'y': 0, 'z': 0}
        label['voxel_count'] = 0
    return labels

def build_group_mappings(labels):
    """Build groups list from labels."""
    groups_dict = {}
    for label in labels:
        gname = label['group']
        if gname not in groups_dict:
            groups_dict[gname] = {
                'name': gname,
                'structures': [],
                'color': '#808080',
                'tissue_type': 'histology',
            }
        groups_dict[gname]['structures'].append({
            'id': label['id'],
            'name': label['name'],
            'parent_structure': '',
        })
    groups = list(groups_dict.values())
    # Sort groups by clinical importance
    group_rank = {
        'Neocortex': 0,
        'Subcortical Nuclei': 1,
        'Hippocampus/Limbic': 2,
        'Cerebellum': 3,
        'Brainstem': 4,
        'White Matter': 5,
        'CSF/Ventricles': 6,
        'Other': 7,
        'Background': 8,
    }
    groups.sort(key=lambda g: group_rank.get(g['name'], 99))
    return groups

# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
def main():
    SOURCE_SUB01.mkdir(parents=True, exist_ok=True)
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)

    # Check source files exist
    labelmap_src = SOURCE_SUB01 / 'LABELS.aparc.nii.gz'
    # H&E and LFB stains have git-annex hash suffixes; find them
    he_src_candidates = list(SOURCE_SUB01.glob('HEc.nii.gz.*'))
    lfb_src_candidates = list(SOURCE_SUB01.glob('LFBc.nii.gz.*'))
    lut_src = SOURCE_DIR / 'derivatives' / 'sub-01' / 'sub-01_lut.txt'

    # Copy git-annex files to proper names
    he_src = OUTPUT_DIR / 'HEc.nii.gz'
    lfb_src = OUTPUT_DIR / 'LFBc.nii.gz'
    if he_src_candidates and not he_src.exists():
        shutil.copy2(he_src_candidates[0], he_src)
    if lfb_src_candidates and not lfb_src.exists():
        shutil.copy2(lfb_src_candidates[0], lfb_src)

    missing = []
    for f in [labelmap_src, lut_src]:
        if not f.exists():
            missing.append(str(f))
    if missing:
        print(f"ERROR: Missing source files: {missing}")
        print(f"Ensure NextBrain data is in {SOURCE_SUB01}")
        return

    # Check MRI sources
    mri_available = {}
    if he_src.exists():
        mri_available['he'] = he_src
    if lfb_src.exists():
        mri_available['lfb'] = lfb_src

    print("=" * 60)
    print("NEXTBRAIN DATA PREPARATION")
    print("=" * 60)

    # ---- Parse LUT ----
    print("\nParsing LUT...")
    labels = parse_lut(lut_src)
    print(f"  Parsed {len(labels)} labels from LUT")

    # ---- Load labelmap to get unique labels present in data ----
    print("\nLoading labelmap...")
    labelmap_img = nb.load(str(labelmap_src))
    labelmap_data = labelmap_img.get_fdata().astype(np.uint16)
    unique_labels = np.unique(labelmap_data)
    present_ids = set(int(v) for v in unique_labels)
    print(f"  Shape: {labelmap_img.shape}")
    print(f"  Unique labels in data: {len(present_ids)}")

    # Filter labels to only those present in data
    labels = [l for l in labels if l['id'] in present_ids]
    print(f"  Labels after filtering to data: {len(labels)}")

    # ---- Compute bounding boxes / centroids (optional, skip for speed) ----
    labels = compute_bounding_boxes(labels, labelmap_img.shape)

    # ---- Build groups ----
    groups = build_group_mappings(labels)
    print(f"  Groups: {len(groups)}")
    for g in groups:
        print(f"    {g['name']}: {len(g['structures'])} structures")

    # ---- Save labels.json ----
    labels_path = ASSETS_DIR / 'nextbrain_labels.json'
    with open(labels_path, 'w') as f:
        json.dump(labels, f, indent=2)
    print(f"\n  Saved labels.json ({len(labels)} labels)")

    # ---- Save groups.json ----
    groups_path = ASSETS_DIR / 'nextbrain_groups.json'
    with open(groups_path, 'w') as f:
        json.dump(groups, f, indent=2)
    print(f"  Saved groups.json ({len(groups)} groups)")

    # ---- Save coordinate_system.json ----
    coord_meta = {
        'dimensions': [int(d) for d in labelmap_img.shape],
        'voxel_size': [float(v) for v in labelmap_img.header.get_zooms()[:3]],
        'origin': [float(v) for v in labelmap_img.affine[:3, 3]],
        'orientation': 'RAS',
        'affine': [[float(v) for v in row] for row in labelmap_img.affine.tolist()],
    }
    coord_path = ASSETS_DIR / 'nextbrain_coordinate_system.json'
    with open(coord_path, 'w') as f:
        json.dump(coord_meta, f, indent=2)
    print(f"  Saved coordinate_system.json")

    # ---- Save MRI volumes (H&E and LFB stains) ----
    print("\nProcessing MRI volumes...")
    available_contrasts = ['labels']  # label volume always available
    for contrast_name, npz_name in [
        ('he', 'he_quantized.npz'),
        ('lfb', 'lfb_quantized.npz'),
    ]:
        src_file = mri_available.get(contrast_name)
        if not src_file:
            print(f"  Skipping {contrast_name} (source not found)")
            continue
        print(f"  Processing {contrast_name}...")
        try:
            img = nb.load(str(src_file))
            data = img.get_fdata()
            # Quantize to uint16
            data_min = float(data.min())
            data_max = float(data.max())
            if data_max > data_min:
                data_q = ((data - data_min) / (data_max - data_min) * 65535).astype(np.uint16)
            else:
                data_q = np.zeros_like(data, dtype=np.uint16)
            save_npz_compressed(OUTPUT_DIR / npz_name, data_q, contrast_name)
            del img, data, data_q
            gc.collect()
            print(f"    Saved {npz_name} (range: {data_min:.1f}-{data_max:.1f})")
            available_contrasts.append(contrast_name)
        except Exception as e:
            print(f"    ERROR processing {contrast_name}: {e}")
            print(f"    Skipping {contrast_name} - MRI data may need 'git annex get'")

    # ---- Save contrasts manifest ----
    contrasts = {}
    for cn in available_contrasts:
        if cn == 'labels':
            contrasts['labels'] = {
                'path': 'assets/nextbrain/substructure_labels.npz',
                'description': 'NextBrain label atlas'
            }
        elif cn == 'he':
            contrasts['he'] = {
                'path': 'assets/nextbrain/he_quantized.npz',
                'description': 'H&E stain (histology)'
            }
        elif cn == 'lfb':
            contrasts['lfb'] = {
                'path': 'assets/nextbrain/lfb_quantized.npz',
                'description': 'LFB stain (myelin histology)'
            }
    contrasts_path = ASSETS_DIR / 'nextbrain_contrasts.json'
    with open(contrasts_path, 'w') as f:
        json.dump(contrasts, f, indent=2)
    print(f"  Saved contrasts.json ({len(contrasts)} contrasts)")

    # Clean up
    del labelmap_img, labelmap_data
    gc.collect()

    print("\n" + "=" * 60)
    print("NEXTBRAIN PREPARATION COMPLETE")
    print("=" * 60)

if __name__ == '__main__':
    main()
