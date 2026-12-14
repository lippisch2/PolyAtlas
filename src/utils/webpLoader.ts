/**
 * WebP slice loader for atlas volumes (ver1.1).
 *
 * Volumes are stored as per-slice WebP files in a directory:
 *   public/assets/<atlas>/webp/<contrast>/metadata.json
 *   public/assets/<atlas>/webp/<contrast>/000.webp
 *   public/assets/<atlas>/webp/<contrast>/001.webp
 *   ...
 *
 * Each slice is decoded via an offscreen <canvas> and reassembled into
 * a flat typed array matching the original dtype/shape.
 *
 * Returns an NpyArray-compatible object so SliceCanvas can use it
 * interchangeably with loadNpz output.
 */

import { computeStrides } from './npzLoader';

export interface WebPVolume {
  data: Uint8Array | Uint16Array;
  shape: number[];
  dtype: string;
  fortranOrder: boolean;
  strides: number[];
  isRgb: boolean;
}

interface WebPMetadata {
  atlas: string;
  contrast: string;
  dtype: string;
  shape: number[];        // [Z, Y, X] or [Z, Y, X, 3] for RGB
  is_rgb: boolean;
  is_uint16: boolean;
  n_slices: number;
  slice_shape: number[];  // [Y, X]
  webp_quality: number;
  vmin?: number;
  vmax?: number;
}

/** Base directory for WebP slice storage. */
const WEBP_ROOT = '/assets';

/** Decode one WebP slice into a flat pixel array via offscreen canvas. */
async function decodeWebPSlice(
  sliceUrl: string,
  width: number,
  height: number,
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D
): Promise<Uint8ClampedArray> {
  const img = new Image();
  img.src = sliceUrl;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error(`Failed to load WebP: ${sliceUrl}`));
  });

  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, width, height).data;
}

/**
 * Load a WebP-stored volume and return an NpyArray-compatible object.
 *
 * @param metadataUrl - URL to the metadata.json file (e.g. /assets/holiatlas/webp/t1/metadata.json)
 */
export async function loadWebPVolume(
  metadataUrl: string
): Promise<WebPVolume> {
  const metaRes = await fetch(metadataUrl);
  if (!metaRes.ok) {
    throw new Error(`Failed to fetch WebP metadata ${metadataUrl}: ${metaRes.status} ${metaRes.statusText}`);
  }
  const meta: WebPMetadata = await metaRes.json();

  const { shape, is_rgb, is_uint16, vmin, vmax, n_slices, slice_shape } = meta;
  const zDim = shape[0];
  const yDim = shape[1];
  const xDim = shape[2];
  const hasRgb = is_rgb && shape.length === 4 && shape[3] === 3;

  const baseDir = metadataUrl.split('?')[0].replace(/\/metadata\.json$/, '');

  // Allocate output array
  let data: Uint8Array | Uint16Array;
  if (is_uint16) {
    data = new Uint16Array(zDim * yDim * xDim);
  } else if (hasRgb) {
    data = new Uint8Array(zDim * yDim * xDim * 3);
  } else {
    data = new Uint8Array(zDim * yDim * xDim);
  }

  // Offscreen canvas for decoding WebP slices
  const canvas = document.createElement('canvas');
  canvas.width = xDim;
  canvas.height = yDim;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Cannot create 2D canvas context for WebP decoding');

  // Decode all slices concurrently (network+decompression), then copy pixels sequentially
  const slicePromises = Array.from({ length: n_slices }, async (_, i) => {
    const sliceUrl = `${baseDir}/${i.toString().padStart(3, '0')}.webp`;
    return decodeWebPSlice(sliceUrl, xDim, yDim, canvas, ctx);
  });

  const slicePixels = await Promise.all(slicePromises);

  // Copy pixels from each slice into the flat output array
  const rgba = new Uint32Array(slicePixels[0].buffer); // view RGBA as 32-bit for faster access
  const bytesPerSlice = xDim * yDim;

  for (let i = 0; i < n_slices; i++) {
    const pixels = slicePixels[i];
    const base = i * bytesPerSlice;

    if (hasRgb) {
      // RGB: copy R,G,B channels (skip A)
      const rgbOut = data as Uint8Array;
      for (let y = 0; y < yDim; y++) {
        const rowOff = y * xDim;
        for (let x = 0; x < xDim; x++) {
          const src = (rowOff + x) * 4;
          const dst = (base + rowOff + x) * 3;
          rgbOut[dst] = pixels[src];
          rgbOut[dst + 1] = pixels[src + 1];
          rgbOut[dst + 2] = pixels[src + 2];
        }
      }
    } else if (is_uint16) {
      // Grayscale uint16: requantize from uint8 using stored vmin/vmax
      const u16Out = data as Uint16Array;
      const range = vmax! - vmin!;
      for (let y = 0; y < yDim; y++) {
        const rowOff = y * xDim;
        for (let x = 0; x < xDim; x++) {
          const gray = pixels[(rowOff + x) * 4]; // R channel
          u16Out[base + rowOff + x] = Math.round((gray / 255) * range + vmin!);
        }
      }
    } else {
      // Grayscale uint8: copy R channel
      const u8Out = data as Uint8Array;
      for (let y = 0; y < yDim; y++) {
        const rowOff = y * xDim;
        for (let x = 0; x < xDim; x++) {
          u8Out[base + rowOff + x] = pixels[(rowOff + x) * 4]; // R channel
        }
      }
    }
  }

  const fortranOrder = false;
  const shapeOut = hasRgb ? [zDim, yDim, xDim, 3] : [zDim, yDim, xDim];
  const dtype = is_uint16 ? '<u2' : '|u1';

  return {
    data,
    shape: shapeOut,
    dtype,
    fortranOrder,
    strides: computeStrides(shapeOut, fortranOrder),
    isRgb: hasRgb,
  };
}
