#!/usr/bin/env python3
"""
Generic NIfTI atlas -> PolyAtlas asset converter.

Given a label volume (optional LUT / name map) and one or more contrast
volumes, this produces the asset layout PolyAtlas expects:

    public/assets/<id>/
        labels.npz                # uint16 label volume (downsampled)
        <contrast>_quantized.npz  # uint8 RGB or uint16 scalar volume
        labels.json
        groups.json
        contrasts.json
        coordinate_system.json

All volumes are resampled onto one shared target grid (derived from the label
affine + --target-mm) so the overlay stays pixel-aligned with the contrast.

Examples
--------
python scripts/prep_generic_atlas.py \
  --id innerear --name "Inner Ear" \
  --labels /path/labels.nii.gz \
  --lut /path/lut.txt \
  --contrast ct=/path/ct.nii.gz \
  --target-mm 0.2
"""

import argparse
import json
from pathlib import Path

import nibabel as nib
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "public" / "assets"


def parse_lut(path):
    """FreeSurfer-style LUT: id name r g b a."""
    labels = {}
    if not path:
        return labels
    with open(path, "r", errors="ignore") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            parts = line.split()
            if len(parts) < 6:
                continue
            try:
                lid = int(parts[0])
                r, g, b = int(parts[2]), int(parts[3]), int(parts[4])
            except ValueError:
                continue
            labels[lid] = {
                "name": parts[1].replace("_", " "),
                "rgb": (r, g, b),
            }
    return labels


def hsv_color(i, total):
    """Deterministic pleasant color for label i."""
    import colorsys

    h = (i * 0.618033988749895) % 1.0
    s = 0.62
    v = 0.82
    r, g, b = colorsys.hsv_to_rgb(h, s, v)
    return int(r * 255), int(g * 255), int(b * 255)


def axis_indices(src_origin, src_zoom, dst_origin, dst_zoom, n_src, n_out):
    world = dst_origin + np.arange(n_out) * dst_zoom
    idx = np.round((world - src_origin) / src_zoom).astype(np.int64)
    return np.clip(idx, 0, n_src - 1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--id", required=True)
    ap.add_argument("--name", default=None)
    ap.add_argument("--labels", required=True, help="label NIfTI (.nii/.nii.gz)")
    ap.add_argument("--lut", default=None)
    ap.add_argument("--names", default=None, help="JSON {id: name} override")
    ap.add_argument("--contrast", action="append", default=[], help="name=path")
    ap.add_argument("--out", default=None)
    ap.add_argument("--target-mm", type=float, default=0.3)
    ap.add_argument("--window", default=None,
                    help="scalar contrast display window as LO,HI (HU for CT)")
    ap.add_argument("--uint8", action="store_true",
                    help="store scalar contrast as uint8 instead of uint16 (smaller)")
    ap.add_argument("--exclude-ids", default="",
                    help="comma-separated label ids to drop from the overlay")
    ap.add_argument("--max-dim", type=int, default=512,
                    help="cap the longest output axis to keep phone memory sane")
    args = ap.parse_args()

    out_dir = Path(args.out) if args.out else ASSETS / args.id
    out_dir.mkdir(parents=True, exist_ok=True)

    name_overrides = {}
    if args.names:
        name_overrides = {int(k): v for k, v in json.load(open(args.names)).items()}
    lut = parse_lut(args.lut)

    print(f"Loading labels {args.labels} ...")
    lab_img = nib.load(args.labels)
    lab = np.asanyarray(lab_img.dataobj).astype(np.uint16)
    if lab.ndim > 3:
        lab = lab[..., 0]
    exclude = {int(v) for v in args.exclude_ids.replace(",", " ").split() if v.strip()}
    if exclude:
        print(f"  excluding ids from overlay: {sorted(exclude)}")
        lab = lab.copy()
        lab[np.isin(lab, list(exclude))] = 0
    zooms = [float(z) for z in lab_img.header.get_zooms()[:3]]
    origin = [float(v) for v in lab_img.affine[:3, 3]]

    # Target spacing: honour --target-mm but never exceed --max-dim.
    mm = float(args.target_mm)
    dims = []
    for n, z in zip(lab.shape, zooms):
        dims.append(int(np.ceil((n - 1) * z / mm)) + 1)
    longest = max(dims)
    if longest > args.max_dim:
        mm *= longest / args.max_dim
        dims = [int(np.ceil((n - 1) * z / mm)) + 1 for n, z in zip(lab.shape, zooms)]
    print(f"  source {lab.shape} @ {zooms} mm -> target {dims} @ {mm:.3f} mm")

    idx = [
        axis_indices(origin[a], zooms[a], origin[a], mm, lab.shape[a], dims[a])
        for a in range(3)
    ]
    lab_ds = lab[np.ix_(*idx)]
    np.savez_compressed(out_dir / "labels.npz",
                        labels=np.asfortranarray(lab_ds.astype(np.uint16)))
    print(f"  labels npz: {lab_ds.nbytes / 1e6:.1f} MB raw, "
          f"{len(np.unique(lab_ds))} ids present")

    # ---- Labels / groups manifests -------------------------------------
    present = [int(v) for v in np.unique(lab_ds) if int(v) != 0]
    labels = []
    groups = [{
        "name": "Structures",
        "structures": [],
        "color": "#808080",
        "tissue_type": "unknown",
    }]
    for i, lid in enumerate(present):
        meta = lut.get(lid, {})
        name = name_overrides.get(lid) or meta.get("name") or f"Structure {lid}"
        rgb = meta.get("rgb") or hsv_color(i, len(present))
        labels.append({
            "id": lid,
            "name": name,
            "parent_structure": "",
            "structure_name": name,
            "group": "Structures",
            "tissue_type": "unknown",
            "hemisphere": "unknown",
            "color": {
                "hex": f"#{rgb[0]:02x}{rgb[1]:02x}{rgb[2]:02x}",
                "rgb": {"r": rgb[0], "g": rgb[1], "b": rgb[2]},
            },
            "bounding_box": {"x_min": 0, "x_max": 0, "y_min": 0, "y_max": 0,
                             "z_min": 0, "z_max": 0},
            "centroid": {"x": 0, "y": 0, "z": 0},
            "voxel_count": 0,
        })
        groups[0]["structures"].append({"id": lid, "name": name, "parent_structure": ""})

    with open(out_dir / "labels.json", "w") as f:
        json.dump(labels, f, indent=2)
    with open(out_dir / "groups.json", "w") as f:
        json.dump(groups, f, indent=2)
    print(f"  {len(labels)} labels in 1 group")

    # ---- Contrasts -----------------------------------------------------
    contrasts = {}
    for spec in args.contrast:
        if "=" not in spec:
            raise SystemExit(f"--contrast must be name=path, got {spec!r}")
        cname, cpath = spec.split("=", 1)
        print(f"Loading contrast {cname}: {cpath} ...")
        img = nib.load(cpath)
        arr = np.asanyarray(img.dataobj)
        cz = [float(z) for z in img.header.get_zooms()[:3]]
        co = [float(v) for v in img.affine[:3, 3]]
        cidx = [
            axis_indices(co[a], cz[a], origin[a], mm, arr.shape[a], dims[a])
            for a in range(3)
        ]
        is_rgb = arr.ndim == 4 and arr.shape[3] >= 3
        scalar_dtype = np.uint8 if args.uint8 else np.uint16
        scalar_max = 255.0 if args.uint8 else 65535.0
        out = np.empty(tuple(dims) + ((3,) if is_rgb else ()), dtype=np.uint8 if is_rgb else scalar_dtype)
        vmin = float(np.nanmin(arr))
        vmax = float(np.nanmax(arr))
        if args.window and not is_rgb:
            wlo, whi = [float(x) for x in args.window.split(",")]
            vmin, vmax = wlo, whi
        print(f"  source {arr.shape} range {vmin:.3f}..{vmax:.3f}")
        scale = 255.0 if is_rgb and vmax <= 1.5 else (255.0 if is_rgb else 65535.0)
        for slab in range(dims[0]):
            block = arr[cidx[0][slab]][np.ix_(cidx[1], cidx[2])]
            if is_rgb:
                block = block[..., :3].astype(np.float32)
                if scale == 255.0 and vmax <= 1.5:
                    block *= 255.0
                np.clip(block, 0, 255, out=block)
                out[slab] = block.astype(np.uint8)
            else:
                if block.ndim > 2:
                    block = block[..., 0]
                block = block.astype(np.float32)
                if vmax > vmin:
                    block = (block - vmin) / (vmax - vmin) * scalar_max
                np.clip(block, 0, scalar_max, out=block)
                out[slab] = block.astype(scalar_dtype)
        del arr
        np.savez_compressed(out_dir / f"{cname}_quantized.npz", mri=out)
        contrasts[cname] = {
            "path": f"assets/{args.id}/{cname}_quantized.npz",
            "description": cname.upper(),
        }
        print(f"  saved {cname} ({out.nbytes / 1e6:.1f} MB raw)")

    if contrasts:
        with open(out_dir / "contrasts.json", "w") as f:
            json.dump(contrasts, f, indent=2)

    coord = {
        "dimensions": [int(v) for v in dims],
        "voxel_size": [mm, mm, mm],
        "origin": origin,
        "orientation": "RAS",
        "affine": [
            [mm, 0.0, 0.0, origin[0]],
            [0.0, mm, 0.0, origin[1]],
            [0.0, 0.0, mm, origin[2]],
            [0.0, 0.0, 0.0, 1.0],
        ],
    }
    with open(out_dir / "coordinate_system.json", "w") as f:
        json.dump(coord, f, indent=2)
    print(f"Done -> {out_dir}")


if __name__ == "__main__":
    main()
