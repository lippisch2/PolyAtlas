#!/usr/bin/env python3
"""
Compress holiAtlas data assets for APK bundling.
Reduces 362MB of raw NPY/NPZ data to ~50-100MB using high-compression NPZ.
"""

import numpy as np
from pathlib import Path
import sys

sys.stdout.reconfigure(line_buffering=True)

ATLAS_DIR = Path("public/assets/holiatlas")

def compress_npy_to_npz(src: Path, dst: Path, compress_level: int = 9):
    """Convert uncompressed .npy to highly compressed .npz."""
    print(f"Compressing {src.name}...")
    data = np.load(src)
    print(f"  Original: {data.shape}, dtype={data.dtype}, size={src.stat().st_size / 1024 / 1024:.1f} MB")
    
    # Save with maximum compression
    np.savez_compressed(dst, data=data, compress_level=compress_level)
    
    new_size = dst.stat().st_size / 1024 / 1024
    print(f"  Compressed: {dst.stat().st_size / 1024 / 1024:.1f} MB ({(new_size / (src.stat().st_size / 1024 / 1024) * 100):.1f}% of original)")
    print(f"  Saved: {(src.stat().st_size - dst.stat().st_size) / 1024 / 1024:.1f} MB")


def main():
    ATLAS_DIR.mkdir(parents=True, exist_ok=True)
    
    # Convert .npy label volumes to compressed .npz
    compress_npy_to_npz(
        ATLAS_DIR / "structure_labels.npy",
        ATLAS_DIR / "structure_labels.npz",
        compress_level=9
    )
    
    compress_npy_to_npz(
        ATLAS_DIR / "substructure_labels.npy",
        ATLAS_DIR / "substructure_labels.npz",
        compress_level=9
    )
    
    # Re-compress existing NPZ with higher compression
    for f in ["t1_quantized.npz", "t2_quantized.npz"]:
        src = ATLAS_DIR / f
        if not src.exists():
            print(f"Skipping {f} (not found)")
            continue
        
        print(f"\nRe-compressing {f}...")
        # Load and re-save with max compression
        npz = np.load(src)
        data = npz[list(npz.keys())[0]]
        dst = ATLAS_DIR / f.replace(".npz", "_max.npz")
        np.savez_compressed(dst, data=data, compress_level=9)
        print(f"  New size: {dst.stat().st_size / 1024 / 1024:.1f} MB")
    
    # Print summary
    print("\n" + "=" * 50)
    print("COMPRESSION COMPLETE")
    print("=" * 50)
    total = sum(f.stat().st_size for f in ATLAS_DIR.rglob("*") if f.is_file())
    print(f"Total atlas directory size: {total / 1024 / 1024:.1f} MB")


if __name__ == "__main__":
    main()