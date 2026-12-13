#!/usr/bin/env python3
"""
Convert NPZ atlas volumes to per-slice WebP storage for ver1.1.

For each atlas contrast:
  - Requantize uint16 -> uint8 (store min/max for reconstruction)
  - Save each 2D slice as a WebP file: public/assets/<atlas>/webp/<contrast>/<idx:03d>.webp
  - Write metadata.json with dimensions, dtype, scale info, slice count

Usage:
  python3 scripts/prep_webp_atlas.py
"""

import json
import numpy as np
from pathlib import Path
from PIL import Image
import io
import sys

sys.stdout.reconfigure(line_buffering=True)

ASSETS_ROOT = Path("public/assets")
WEBQ = 80  # WebP quality

ATLASES = [
    # (atlas_dir, contrast_name, npz_file, array_key, is_rgb, is_uint16)
    ("holiatlas", "t1", "t1_quantized.npz", "t1", False, True),
    ("holiatlas", "t2", "t2_quantized.npz", "t2", False, True),
    ("nextbrain", "he", "he_quantized.npz", "mri", True, False),
    ("nextbrain", "lfb", "lfb_quantized.npz", "mri", True, False),
    ("innerear", "ct", "ct_quantized.npz", "mri", False, False),
    ("jhuwm", "fa", "fa_quantized.npz", "fa", False, True),
    ("jhuwm", "md", "md_quantized.npz", "md", False, True),
]


def requantize_u16_to_u8(arr: np.ndarray):
    """Requantize uint16 to uint8, returning (u8_array, vmin, vmax)."""
    vmin = float(arr.min())
    vmax = float(arr.max())
    if vmax > vmin:
        u8 = ((arr.astype(np.float32) - vmin) / (vmax - vmin) * 255.0).astype(np.uint8)
    else:
        u8 = np.zeros_like(arr, dtype=np.uint8)
    return u8, vmin, vmax


def reconstruct_u16_from_u8(u8: np.ndarray, vmin: float, vmax: float) -> np.ndarray:
    """Reconstruct uint16 from uint8 using stored min/max."""
    return (u8.astype(np.float32) / 255.0 * (vmax - vmin) + vmin).astype(np.uint16)


def slice_to_webp(arr_2d: np.ndarray, quality: int = WEBQ) -> bytes:
    """Encode a 2D uint8 array as WebP bytes."""
    img = Image.fromarray(arr_2d)
    buf = io.BytesIO()
    img.save(buf, format="WEBP", quality=quality, method=6)
    return buf.getvalue()


def rgb_slice_to_webp(arr_2d_rgb: np.ndarray, quality: int = WEBQ) -> bytes:
    """Encode a 2D RGB uint8 array as WebP bytes."""
    img = Image.fromarray(arr_2d_rgb, mode="RGB")
    buf = io.BytesIO()
    img.save(buf, format="WEBP", quality=quality, method=6)
    return buf.getvalue()


def main():
    for atlas, contrast, npz_file, array_key, is_rgb, is_uint16 in ATLASES:
        npz_path = ASSETS_ROOT / atlas / npz_file
        if not npz_path.exists():
            print(f"SKIP (missing): {npz_path}")
            continue

        print(f"\n=== {atlas}/{contrast} ===")
        npz = np.load(npz_path)
        arr = npz[array_key]
        print(f"  Shape: {arr.shape}, dtype: {arr.dtype}, size: {arr.nbytes / 1e6:.1f} MB")

        # Determine volume dimensions
        if is_rgb:
            # shape: (Z, Y, X, 3) -> slices along Z
            n_slices = arr.shape[0]
            slice_shape = arr.shape[1:3]  # (Y, X)
            vol_dims = list(arr.shape[:3])  # [Z, Y, X]
        else:
            # shape: (Z, Y, X) -> slices along Z
            n_slices = arr.shape[0]
            slice_shape = arr.shape[1:]  # (Y, X)
            vol_dims = list(arr.shape)  # [Z, Y, X]

        # Output directory
        out_dir = ASSETS_ROOT / atlas / "webp" / contrast
        out_dir.mkdir(parents=True, exist_ok=True)

        # Requantize if needed
        vmin = vmax = None
        if is_uint16:
            arr_u8, vmin, vmax = requantize_u16_to_u8(arr)
            print(f"  Requantized u16 -> u8, vmin={vmin:.1f}, vmax={vmax:.1f}")
        else:
            arr_u8 = arr

        # Save each slice
        total_bytes = 0
        for i in range(n_slices):
            if is_rgb:
                sl = arr_u8[i, :, :, :]  # (Y, X, 3)
                webp_bytes = rgb_slice_to_webp(sl)
            else:
                sl = arr_u8[i, :, :]  # (Y, X)
                webp_bytes = slice_to_webp(sl)

            slice_path = out_dir / f"{i:03d}.webp"
            slice_path.write_bytes(webp_bytes)
            total_bytes += len(webp_bytes)

            if (i + 1) % 50 == 0:
                print(f"  Slice {i + 1}/{n_slices} done...")

        # Metadata
        meta = {
            "atlas": atlas,
            "contrast": contrast,
            "dtype": "<u2" if is_uint16 else "|u1",
            "shape": vol_dims,  # [Z, Y, X] or [Z, Y, X, 3] for RGB
            "is_rgb": is_rgb,
            "is_uint16": is_uint16,
            "n_slices": n_slices,
            "slice_shape": list(slice_shape),
            "webp_quality": WEBQ,
        }
        if is_uint16:
            meta["vmin"] = vmin
            meta["vmax"] = vmax

        meta_path = out_dir / "metadata.json"
        meta_path.write_text(json.dumps(meta, indent=2))

        orig_mb = arr.nbytes / 1e6
        webp_mb = total_bytes / 1e6
        print(f"  Saved {n_slices} WebP slices: {webp_mb:.1f} MB (was {orig_mb:.1f} MB, {webp_mb/orig_mb*100:.1f}%)")
        print(f"  Metadata: {meta_path}")

    print("\nDone!")


if __name__ == "__main__":
    main()
