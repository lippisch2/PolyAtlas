/**
 * NPZ / NPY loader for the browser.
 *
 * np.savez_compressed() produces a ZIP archive whose entries are DEFLATE-compressed
 * .npy files. We therefore:
 *   1. parse the ZIP central directory,
 *   2. inflate each entry with DecompressionStream('deflate-raw'),
 *   3. parse the .npy header (descr / fortran_order / shape).
 *
 * Arrays are exposed together with their memory order so callers can compute
 * correct strides.
 */

export interface NpyArray {
  /** Typed view over the decoded buffer. */
  data: Uint16Array | Uint8Array | Float32Array;
  /** Logical shape, e.g. [362, 434, 362] */
  shape: number[];
  /** "<u2", "|u1", "<f4", ... */
  dtype: string;
  /** True when the on-disk layout is column-major (numpy default for these atlases). */
  fortranOrder: boolean;
  /** Element strides in memory for each logical axis. */
  strides: number[];
}

const EOCD_SIG = 0x06054b50;
const CEN_SIG = 0x02014b50;

/** Inflate a raw DEFLATE stream (as used by ZIP method 8). */
async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof (globalThis as any).DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream is not supported by this WebView');
  }
  // Copy into a fresh ArrayBuffer so Blob/stream is happy with any byte offset.
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const ds = new (globalThis as any).DecompressionStream('deflate-raw');
  const stream = new Blob([copy]).stream().pipeThrough(ds);
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localOffset: number;
}

/** Read entries from the ZIP central directory (robust vs. streaming data descriptors). */
function readCentralDirectory(buf: ArrayBuffer): ZipEntry[] {
  const view = new DataView(buf);
  const u8 = new Uint8Array(buf);

  // Locate End Of Central Directory (scan backwards, max 64KB comment).
  let eocd = -1;
  const stop = Math.max(0, buf.byteLength - 0x10000 - 22);
  for (let i = buf.byteLength - 22; i >= stop; i--) {
    if (view.getUint32(i, true) === EOCD_SIG) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Not a ZIP archive (no EOCD)');

  const count = view.getUint16(eocd + 10, true);
  const cdOffset = view.getUint32(eocd + 16, true);

  const entries: ZipEntry[] = [];
  let p = cdOffset;

  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== CEN_SIG) break;
    const method = view.getUint16(p + 10, true);
    const compressedSize = view.getUint32(p + 20, true);
    const uncompressedSize = view.getUint32(p + 24, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const localOffset = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nameLen));

    entries.push({ name, method, compressedSize, uncompressedSize, localOffset });
    p += 46 + nameLen + extraLen + commentLen;
  }

  return entries;
}

/** Extract (and inflate if needed) the payload of one ZIP entry. */
async function extractEntry(buf: ArrayBuffer, e: ZipEntry): Promise<Uint8Array> {
  const view = new DataView(buf);
  if (view.getUint32(e.localOffset, true) !== 0x04034b50) {
    throw new Error(`Bad local header for ${e.name}`);
  }
  const nameLen = view.getUint16(e.localOffset + 26, true);
  const extraLen = view.getUint16(e.localOffset + 28, true);
  const start = e.localOffset + 30 + nameLen + extraLen;
  const raw = new Uint8Array(buf, start, e.compressedSize);

  if (e.method === 0) return raw;
  if (e.method === 8) return inflateRaw(raw);
  throw new Error(`Unsupported ZIP compression method ${e.method}`);
}

function parseNpyHeader(bytes: Uint8Array): {
  dtype: string; fortranOrder: boolean; shape: number[]; dataOffset: number;
} {
  if (bytes[0] !== 0x93 || bytes[1] !== 0x4e /* N */ || bytes[2] !== 0x55 /* U */) {
    throw new Error('Not a .npy payload');
  }
  const major = bytes[6];
  const headerLen = major === 1 ? bytes[8] | (bytes[9] << 8) : 0;
  const headerStart = 10;
  const header = new TextDecoder().decode(bytes.subarray(headerStart, headerStart + headerLen));

  const dtype = /'descr'\s*:\s*'([^']+)'/.exec(header)?.[1] ?? '<u2';
  const fortranOrder = /'fortran_order'\s*:\s*(True|False)/.exec(header)?.[1] === 'True';
  const shapeStr = /'shape'\s*:\s*\(([^)]*)\)/.exec(header)?.[1] ?? '';
  const shape = shapeStr
    .split(',')
    .map(s => s.trim())
    .filter(s => s.length > 0)
    .map(s => parseInt(s, 10));

  return { dtype, fortranOrder, shape, dataOffset: headerStart + headerLen };
}

function makeTypedArray(dtype: string, buffer: ArrayBuffer, byteOffset: number, length: number) {
  switch (dtype) {
    case '|u1':
    case '<u1':
      return new Uint8Array(buffer, byteOffset, length);
    case '<u2':
      return new Uint16Array(buffer, byteOffset, length);
    case '<f4':
      return new Float32Array(buffer, byteOffset, length);
    case '<f8':
      return new Float64Array(buffer, byteOffset, length);
    default:
      throw new Error(`Unsupported dtype ${dtype}`);
  }
}

export function computeStrides(shape: number[], fortranOrder: boolean): number[] {
  const n = shape.length;
  const strides = new Array(n).fill(1);
  if (fortranOrder) {
    for (let i = 1; i < n; i++) strides[i] = strides[i - 1] * shape[i - 1];
  } else {
    for (let i = n - 2; i >= 0; i--) strides[i] = strides[i + 1] * shape[i + 1];
  }
  return strides;
}

function decodeNpy(bytes: Uint8Array): NpyArray {
  const { dtype, fortranOrder, shape, dataOffset } = parseNpyHeader(bytes);
  const count = shape.reduce((a, b) => a * b, 1);
  const itemSize =
    dtype === '|u1' || dtype === '<u1' ? 1
      : dtype === '<u2' ? 2
        : dtype === '<f4' ? 4
          : dtype === '<f8' ? 8
            : 0;
  if (!itemSize) throw new Error(`Unsupported dtype ${dtype}`);

  const byteOffset = bytes.byteOffset + dataOffset;
  const byteLength = count * itemSize;

  // Reuse the inflated buffer when it is correctly aligned. Volumes here are
  // 100-200 MB, so a defensive copy would double peak memory and can get the
  // WebView killed on phones. Copy only when alignment forces it.
  let payload: Uint8Array;
  if (byteOffset % itemSize === 0 && byteOffset + byteLength <= bytes.buffer.byteLength) {
    payload = new Uint8Array(bytes.buffer, byteOffset, byteLength);
  } else {
    payload = bytes.slice(dataOffset, dataOffset + byteLength);
  }
  const data = makeTypedArray(dtype, payload.buffer as ArrayBuffer, payload.byteOffset, count) as NpyArray['data'];

  return { data, shape, dtype, fortranOrder, strides: computeStrides(shape, fortranOrder) };
}

/** Load an .npz and return all contained arrays by base name (e.g. "t1"). */
export async function loadNpz(url: string): Promise<Map<string, NpyArray>> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  const res = await fetch(url, { signal: controller.signal });
  clearTimeout(timeout);
  if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status} ${res.statusText}`);
  const buf = await res.arrayBuffer();

  const out = new Map<string, NpyArray>();
  for (const entry of readCentralDirectory(buf)) {
    if (!entry.name.toLowerCase().endsWith('.npy')) continue;
    const name = entry.name.replace(/\.npy$/i, '').replace(/.*\//, '');
    try {
      const payload = await extractEntry(buf, entry);
      out.set(name, decodeNpy(payload));
    } catch (e) {
      // Some archives carry auxiliary arrays (e.g. compress_level saved as int64).
      // Skip anything we cannot decode instead of failing the whole volume.
      console.warn(`Skipping ${entry.name}:`, e);
    }
  }
  return out;
}

/** Load a plain .npy file. */
export async function loadNpy(url: string): Promise<NpyArray> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status} ${res.statusText}`);
  return decodeNpy(new Uint8Array(await res.arrayBuffer()));
}

/** Index of a voxel (i, j, k) in the flat array, honouring memory order. */
export function voxelIndex(strides: number[], i: number, j: number, k: number): number {
  return i * strides[0] + j * strides[1] + k * strides[2];
}
