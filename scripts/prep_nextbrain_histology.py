#!/usr/bin/env python3
"""
Convert the real NextBrain histology volumes (H&E / LFB, RGB) into viewer NPZ
assets aligned to the label grid.

- Source: Downloads/ds007677-hi/HEc.nii.gz, LFBc.nii.gz (OpenNeuro ds007677)
- Labels: Downloads/ds007677-download/derivatives/sub-01/ses-01/anat/LABELS.aparc.nii.gz
- Output: public/assets/nextbrain/{substructure_labels,he_quantized,lfb_quantized}.npz
          plus nextbrain_coordinate_system.json / nextbrain_contrasts.json

Both histology and labels are 0.2 mm isotropic RAS with axis-aligned affines;
the labels are a sub-volume of the histology grid. We downsample everything to
0.3 mm with exactly the same index mapping so slices stay pixel-aligned.
"""

import json
from pathlib import Path

import nibabel as nib
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
HISTO_DIR = ROOT.parent.parent / "Downloads" / "ds007677-hi"
DERIV_DIR = ROOT.parent.parent / "Downloads" / "ds007677-download"
LABELMAP = DERIV_DIR / "derivatives" / "sub-01" / "ses-01" / "anat" / "LABELS.aparc.nii.gz"
OUT = ROOT / "public" / "assets" / "nextbrain"
ASSETS = ROOT / "public" / "assets"

TARGET_MM = 0.3


def ds_indices(n: int, src_mm: float = 0.2, dst_mm: float = TARGET_MM):
    n_out = int(np.ceil((n - 1) * src_mm / dst_mm)) + 1
    idx = np.round(np.arange(n_out) * dst_mm / src_mm).astype(int)
    return np.clip(idx, 0, n - 1)


def main():
    import sys
    wanted = [a.lower() for a in sys.argv[1:] if a.lower() in ("he", "lfb")] or ["he", "lfb"]
    OUT.mkdir(parents=True, exist_ok=True)

    print("Loading labelmap header...")
    lab_img = nib.load(str(LABELMAP))
    lab = np.asanyarray(lab_img.dataobj).astype(np.uint16)
    print(f"  labels {lab.shape} labels={len(np.unique(lab))}")

    ix = ds_indices(lab.shape[0])
    iy = ds_indices(lab.shape[1])
    iz = ds_indices(lab.shape[2])
    print(f"  0.3mm grid -> {len(ix)} x {len(iy)} x {len(iz)}")

    lab_ds = lab[np.ix_(ix, iy, iz)]
    np.savez_compressed(
        OUT / "substructure_labels.npz", labels=np.asfortranarray(lab_ds)
    )
    print(f"  saved labels npz ({lab_ds.nbytes/1e6:.1f} MB raw)")

    out_shape = (len(ix), len(iy), len(iz), 3)

    for key, fname in [("he", "HEc.nii.gz"), ("lfb", "LFBc.nii.gz")]:
        if key not in wanted:
            print(f"-- skipping {key} (not requested)")
            continue
        src = HISTO_DIR / fname
        if not src.exists() or src.stat().st_size < 100_000_000:
            print(f"!! {src} missing or still downloading, skipping {key}")
            continue

        print(f"\nLoading {key} histology ({src.stat().st_size/1e6:.0f} MB)...")
        img = nib.load(str(src))
        arr = np.asanyarray(img.dataobj)
        vmin, vmax = float(arr.min()), float(arr.max())
        print(f"  shape {arr.shape}, range {vmin:.4f}..{vmax:.4f}")
        unit_range = vmax <= 1.5

        # Histology grid -> label grid offset (in 0.2 mm voxels) per axis.
        off = (lab_img.affine[:3, 3] - img.affine[:3, 3]) / 0.2
        # Offsets must be axis-aligned, whole-grid translations only.
        assert abs(off[1] - round(off[1])) < 0.25 and abs(off[2] - round(off[2])) < 0.25
        print(f"  axis offsets (voxels): x={off[0]:.2f} y={off[1]:.2f} z={off[2]:.2f}")

        # Per-axis source index for every downsampled output index.
        hx = np.round(ix + off[0]).astype(int)
        hy = np.round(iy + off[1]).astype(int)
        hz = np.round(iz + off[2]).astype(int)
        assert hx.min() >= 0 and hx.max() < arr.shape[0]
        assert hy.min() >= 0 and hy.max() < arr.shape[1]
        assert hz.min() >= 0 and hz.max() < arr.shape[2]

        out = np.empty(out_shape, dtype=np.uint8)
        for oi in range(len(ix)):
            slab = arr[hx[oi]][hy][:, hz, :3].astype(np.float32)
            if unit_range:
                slab *= 255.0
            np.clip(slab, 0, 255, out=slab)
            out[oi] = slab.astype(np.uint8)
        del arr, img

        np.savez_compressed(OUT / f"{key}_quantized.npz", mri=out)
        print(f"  saved {key} npz ({out.nbytes/1e6:.1f} MB raw)")
        del out

    # Manifest updates -----------------------------------------------------
    contrasts = {
        "he": {
            "path": "assets/nextbrain/he_quantized.npz",
            "description": "H&E histology",
        },
        "lfb": {
            "path": "assets/nextbrain/lfb_quantized.npz",
            "description": "LFB myelin histology",
        },
    }
    with open(ASSETS / "nextbrain_contrasts.json", "w") as f:
        json.dump(contrasts, f, indent=2)

    coord = {
        "dimensions": [int(v) for v in out_shape[:3]],
        "voxel_size": [TARGET_MM, TARGET_MM, TARGET_MM],
        "origin": [float(v) for v in lab_img.affine[:3, 3]],
        "orientation": "RAS",
        "affine": [
            [TARGET_MM, 0.0, 0.0, float(lab_img.affine[0, 3])],
            [0.0, TARGET_MM, 0.0, float(lab_img.affine[1, 3])],
            [0.0, 0.0, TARGET_MM, float(lab_img.affine[2, 3])],
            [0.0, 0.0, 0.0, 1.0],
        ],
    }
    with open(ASSETS / "nextbrain_coordinate_system.json", "w") as f:
        json.dump(coord, f, indent=2)
    print("\nUpdated contrasts + coordinate system manifests")


if __name__ == "__main__":
    main()
