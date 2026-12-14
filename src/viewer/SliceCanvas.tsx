import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Label } from '../types';
import { loadNpz, NpyArray, voxelIndex, computeStrides } from '../utils/npzLoader';
import { loadWebPVolume, WebPVolume } from '../utils/webpLoader';
import { Lang, t, PLANE_LABELS } from '../utils/translations';

type Plane = 'axial' | 'coronal' | 'sagittal';
export type ViewMode = Plane;

interface SliceCanvasProps {
  dataUrl: string;
  labelUrl: string;
  labels: Label[];
  visible: Record<number, boolean>;
  dimensions: [number, number, number];
  viewMode: 'axial' | 'coronal' | 'sagittal';
  onViewModeChange: (plane: 'axial' | 'coronal' | 'sagittal') => void;
  lang: Lang;
  zoom: number;
  pan: { x: number; y: number };
  overlayOpacity: number;
  onZoomChange: (zoom: number) => void;
  onPanChange: (pan: { x: number; y: number }) => void;
  wmNames?: Map<number, string>;
}

interface LoadedVolume {
  arr: NpyArray;
  shape: number[];
  lo: number;
  hi: number;
  isRgb: boolean;
}

const PLANE_LABEL: Record<Plane, string> = {
  axial: 'Axial',
  coronal: 'Coronal',
  sagittal: 'Sagittal',
};

const PLANES: Plane[] = ['axial', 'coronal', 'sagittal'];

/** Number of slices available along the axis of each plane. */
function planeExtent(plane: Plane, dims: [number, number, number]): number {
  const [d0, d1, d2] = dims;
  if (plane === 'axial') return d2;
  if (plane === 'coronal') return d1;
  return d0;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Build a colour lookup table (RGBA per label id) honouring the visibility map. */
function buildLut(labels: Label[], visible: Record<number, boolean>, alpha: number): Uint8ClampedArray {
  const maxId = labels.reduce((m, l) => Math.max(m, l.id), 0);
  const lut = new Uint8ClampedArray((maxId + 1) * 4);
  for (const l of labels) {
    if (visible[l.id] === false) continue;
    const o = l.id * 4;
    lut[o] = l.color.rgb.r;
    lut[o + 1] = l.color.rgb.g;
    lut[o + 2] = l.color.rgb.b;
    lut[o + 3] = alpha;
  }
  return lut;
}

/** Robust intensity window: sample the volume and take 0.5 / 99.5 percentiles. */
function computeWindow(arr: NpyArray): { lo: number; hi: number } {
  const d = arr.data;
  const step = Math.max(1, Math.floor(d.length / 200000));
  const samples: number[] = [];
  for (let i = 0; i < d.length; i += step) {
    const v = d[i];
    if (v > 0) samples.push(v);
  }
  if (samples.length === 0) return { lo: 0, hi: 255 };
  samples.sort((a, b) => a - b);
  const lo = samples[Math.floor(samples.length * 0.005)];
  const hi = samples[Math.floor(samples.length * 0.995)];
  return { lo, hi: hi > lo ? hi : lo + 1 };
}

/** Geometry of one orthogonal slice: pixel size plus row/col -> voxel-index mapper. */
function sliceGeometry(plane: Plane, arr: NpyArray, index: number) {
  const shape = arr.shape;
  // For 4-D RGB volumes the last axis (3) is the colour channel, not a spatial
  // axis. Spatial indexing must ignore it, otherwise strides are off by a
  // factor of 3 and the image appears tripled / shifted.
  const isRgb = shape.length === 4 && shape[3] === 3;
  const [d0, d1, d2] = isRgb ? [shape[0], shape[1], shape[2]] : shape;
  const st = isRgb ? computeStrides([d0, d1, d2], arr.fortranOrder) : arr.strides;
  if (plane === 'axial') {
    const k = clamp(index, 0, d2 - 1);
    return {
      k,
      width: d1,
      height: d0,
      idxAt: (row: number, col: number) => voxelIndex(st, row, col, k),
    };
  }
  if (plane === 'coronal') {
    const k = clamp(index, 0, d1 - 1);
    return {
      k,
      width: d0,
      height: d2,
      idxAt: (row: number, col: number) => voxelIndex(st, col, k, row),
    };
  }
  const k = clamp(index, 0, d0 - 1);
  return {
    k,
    width: d1,
    height: d2,
    idxAt: (row: number, col: number) => voxelIndex(st, k, col, row),
  };
}

/** Fixed in-plane rotation applied to single orthogonal views (degrees CCW). */
const SINGLE_VIEW_ROTATION: Record<Plane, number> = {
  axial: -90,
  coronal: 180,
  sagittal: 180,
};

/** Fit an image into the canvas and apply zoom / pan. */
function sliceLayout(
  canvasW: number,
  canvasH: number,
  width: number,
  height: number,
  zoom: number,
  pan: { x: number; y: number }
) {
  const fit = Math.max(canvasW / width, canvasH / height) * 0.98;
  const s = fit * zoom;
  const dw = width * s;
  const dh = height * s;
  return { s, dw, dh, dx: (canvasW - dw) / 2 + pan.x, dy: (canvasH - dh) / 2 + pan.y };
}

/**
 * Map a screen (canvas) point to an image pixel (row, col), accounting for
 * the fixed in-plane rotation applied about the canvas centre.
 */
function screenToImagePixel(
  mx: number,
  my: number,
  canvasW: number,
  canvasH: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  width: number,
  height: number,
  rotationDeg: number
): { row: number; col: number } | null {
  const cx = canvasW / 2;
  const cy = canvasH / 2;

  // Undo the canvas-centre rotation: rotate the screen point by -rotationDeg around (cx, cy).
  const theta = (-rotationDeg * Math.PI) / 180;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const dx2 = mx - cx;
  const dy2 = my - cy;
  const mx2 = cx + dx2 * cos - dy2 * sin;
  const my2 = cy + dx2 * sin + dy2 * cos;

  // Map the unrotated screen point into the offscreen image pixel space.
  const s = dw / width;
  const col = Math.floor((mx2 - dx) / s);
  const row = Math.floor((my2 - dy) / s);

  if (col < 0 || row < 0 || col >= width || row >= height) return null;
  return { row, col };
}

// ---------------------------------------------------------------------------
// Single-plane pane (orthogonal)
// ---------------------------------------------------------------------------

interface PaneProps {
  plane: Plane;
  vol: LoadedVolume | null;
  lab: NpyArray | null;
  labVersion: number;
  lut: Uint8ClampedArray;
  nameById: Map<number, string>;
  status: string;
  index: number;
  max: number;
  zoom: number;
  pan: { x: number; y: number };
  active: boolean;
  compact: boolean;
  lang: Lang;
  onActivate: (plane: Plane) => void;
  onIndexChange: (index: number) => void;
  onPanChange: (pan: { x: number; y: number }) => void;
  onZoomChange: (zoom: number) => void;
  volVersion: number;
}

const Pane: React.FC<PaneProps> = ({
  plane,
  vol,
  lab,
  labVersion,
  lut,
  nameById,
  status,
  index,
  max,
  zoom,
  pan,
  active,
  compact,
  lang,
  onActivate,
  onIndexChange,
  onPanChange,
  onZoomChange,
  volVersion,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const offRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ w: 320, h: 320 });
  const dprRef = useRef(1);
  const [hover, setHover] = useState<{ id: number; name: string } | null>(null);
  const [cursor, setCursor] = useState<{ row: number; col: number; id: number; name: string; screenX: number; screenY: number } | null>(null);

  // Render the canvas at the container's real size × device pixel ratio so it
  // fills the window and stays sharp on high-DPI phones (cap DPR to limit memory).
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      dprRef.current = dpr;
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      setSize(prev => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  const touchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const prevSingleTouchRef = useRef<{ x: number; y: number } | null>(null);
  const prevTwoTouchRef = useRef<{ t1: { x: number; y: number }; t2: { x: number; y: number } } | null>(null);
  const tapRef = useRef<{ startTime: number; startX: number; startY: number } | null>(null);
  const rafRef = useRef<number | null>(null);
  const pendingPan = useRef({ x: 0, y: 0 });
  const pendingZoom = useRef(1);

  const flushTouch = useCallback(() => {
    if (pendingPan.current.x !== 0 || pendingPan.current.y !== 0) {
      // Pointer deltas are CSS pixels; pan is stored in canvas (device) pixels.
      const k = dprRef.current || 1;
      onPanChange({
        x: pan.x + pendingPan.current.x * k,
        y: pan.y + pendingPan.current.y * k,
      });
      pendingPan.current = { x: 0, y: 0 };
    }
    if (pendingZoom.current !== 1) {
      onZoomChange(Math.max(0.25, Math.min(8, zoom * pendingZoom.current)));
      pendingZoom.current = 1;
    }
    rafRef.current = null;
  }, [onPanChange, onZoomChange, pan, zoom]);

  const scheduleFlush = useCallback(() => {
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(flushTouch);
    }
  }, [flushTouch]);

  const getDistance = (t1: { x: number; y: number }, t2: { x: number; y: number }) => {
    const dx = t1.x - t2.x;
    const dy = t1.y - t2.y;
    return Math.sqrt(dx * dx + dy * dy);
  };

  const hoverAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || !vol || !lab) return;
    const rect = canvas.getBoundingClientRect();
    const { width, height } = sliceGeometry(plane, vol.arr, index);
    const labIdxAt = sliceGeometry(plane, lab, index).idxAt;
    const { s, dw, dh, dx, dy } = sliceLayout(canvas.width, canvas.height, width, height, zoom, pan);
    const mx = (clientX - rect.left) * (canvas.width / rect.width);
    const my = (clientY - rect.top) * (canvas.height / rect.height);
    const rotationDeg = SINGLE_VIEW_ROTATION[plane];
    const px = screenToImagePixel(mx, my, canvas.width, canvas.height, dx, dy, dw, dh, width, height, rotationDeg);
    if (!px) {
      setHover(null);
      return;
    }
    const id = lab.data[labIdxAt(px.row, px.col)] as number;
    if (!id) {
      setHover({ id: 0, name: 'Background' });
      return;
    }
    setHover({ id, name: nameById.get(id) ?? `Label ${id}` });
  };

  const placeCursorAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || !vol || !lab) return;
    const rect = canvas.getBoundingClientRect();
    const { width, height } = sliceGeometry(plane, vol.arr, index);
    const labIdxAt = sliceGeometry(plane, lab, index).idxAt;
    const { s, dw, dh, dx, dy } = sliceLayout(canvas.width, canvas.height, width, height, zoom, pan);
    const mx = (clientX - rect.left) * (canvas.width / rect.width);
    const my = (clientY - rect.top) * (canvas.height / rect.height);
    const rotationDeg = SINGLE_VIEW_ROTATION[plane];
    const px = screenToImagePixel(mx, my, canvas.width, canvas.height, dx, dy, dw, dh, width, height, rotationDeg);
    if (!px) return;
    const id = lab.data[labIdxAt(px.row, px.col)] as number;
    const cxScreen = dx + px.col * s;
    const cyScreen = dy + px.row * s;
    const name = id ? nameById.get(id) ?? `Label ${id}` : 'Background';
    setCursor({ row: px.row, col: px.col, id, name, screenX: cxScreen, screenY: cyScreen });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    onActivate(plane);
    touchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touchesRef.current.size === 1) {
      prevSingleTouchRef.current = { x: e.clientX, y: e.clientY };
      tapRef.current = { startTime: performance.now(), startX: e.clientX, startY: e.clientY };
    } else if (touchesRef.current.size === 2) {
      prevTwoTouchRef.current = null;
      prevSingleTouchRef.current = null;
      tapRef.current = null;
    }
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    touchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (touchesRef.current.size === 2) {
      const [t1, t2] = Array.from(touchesRef.current.values());
      const dist = getDistance(t1, t2);

      if (prevTwoTouchRef.current) {
        const prevDist = getDistance(prevTwoTouchRef.current.t1, prevTwoTouchRef.current.t2);
        if (prevDist > 0) {
          const scale = dist / prevDist;
          pendingZoom.current *= scale;
          scheduleFlush();
        }
      }
      prevTwoTouchRef.current = { t1, t2 };
      tapRef.current = null;
      return;
    }

    if (prevSingleTouchRef.current) {
      const dx = e.clientX - prevSingleTouchRef.current.x;
      const dy = e.clientY - prevSingleTouchRef.current.y;
      prevSingleTouchRef.current = { x: e.clientX, y: e.clientY };
      // Rotate finger delta by plane rotation so pan matches finger on screen
      // regardless of plane rotation (e.g. axial is -90deg).
      const rotationDeg = SINGLE_VIEW_ROTATION[plane];
      const theta = (rotationDeg * Math.PI) / 180;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      const panDeltaX = dx * cos + dy * sin;
      const panDeltaY = -dx * sin + dy * cos;
      pendingPan.current.x += panDeltaX;
      pendingPan.current.y += panDeltaY;
      scheduleFlush();
    }
    if (tapRef.current) {
      const ddx = Math.abs(e.clientX - tapRef.current.startX);
      const ddy = Math.abs(e.clientY - tapRef.current.startY);
      if (ddx > 15 || ddy > 15) tapRef.current = null;
    }
    hoverAt(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    touchesRef.current.delete(e.pointerId);
    prevTwoTouchRef.current = null;
    prevSingleTouchRef.current = null;
    scheduleFlush();
    if (touchesRef.current.size === 0 && tapRef.current) {
      const dt = performance.now() - tapRef.current.startTime;
      const dx = Math.abs(e.clientX - tapRef.current.startX);
      const dy = Math.abs(e.clientY - tapRef.current.startY);
      if (dt < 250 && dx < 15 && dy < 15) {
        placeCursorAt(e.clientX, e.clientY);
      }
      tapRef.current = null;
    }
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    touchesRef.current.delete(e.pointerId);
    prevTwoTouchRef.current = null;
    prevSingleTouchRef.current = null;
    tapRef.current = null;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  // Draw the slice whenever anything relevant changes.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    if (!vol) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const { k, width, height, idxAt } = sliceGeometry(plane, vol.arr, index);
    const width2 = width;
    const height2 = height;

    let off = offRef.current;
    if (!off) {
      off = document.createElement('canvas');
      offRef.current = off;
    }
    if (off.width !== width2 || off.height !== height2) {
      off.width = width2;
      off.height = height2;
    }
    const offCtx = off.getContext('2d');
    if (!offCtx) return;

    const img = offCtx.createImageData(width2, height2);
    const px = img.data;
    const { lo, hi } = vol;
    const scale = 255 / (hi - lo);
    const labData = lab?.data;
    const sameShape =
      !!lab && lab.shape[0] === vol.shape[0] && lab.shape[1] === vol.shape[1] && lab.shape[2] === vol.shape[2];
    // Labels may use a different memory order than the contrast volume (e.g. a
    // C-ordered RGB histology underlay with a Fortran-ordered label map), so
    // index them with their own strides.
    const labIdxAt = sameShape ? sliceGeometry(plane, lab!, index).idxAt : null;

    let o = 0;
    for (let row = 0; row < height2; row++) {
      for (let col = 0; col < width2; col++) {
        const vi = idxAt(row, col);
        let r: number, gg: number, b: number;
        if (vol.isRgb) {
          const base = vi * 3;
          r = vol.arr.data[base] as number;
          gg = vol.arr.data[base + 1] as number;
          b = vol.arr.data[base + 2] as number;
        } else {
          const raw = vol.arr.data[vi] as number;
          let g = (raw - lo) * scale;
          g = g < 0 ? 0 : g > 255 ? 255 : g;
          r = g;
          gg = g;
          b = g;
        }

        if (labIdxAt) {
          const id = labData![labIdxAt(row, col)] as number;
          if (id > 0) {
            const o4 = id * 4;
            if (o4 + 3 < lut.length) {
              const a = lut[o4 + 3] / 255;
              if (a > 0) {
                r = r + (lut[o4] - r) * a;
                gg = gg + (lut[o4 + 1] - gg) * a;
                b = b + (lut[o4 + 2] - b) * a;
              }
            }
          }
        }

        px[o++] = r;
        px[o++] = gg;
        px[o++] = b;
        px[o++] = 255;
      }
    }

    offCtx.putImageData(img, 0, 0);

    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const { s, dw, dh, dx, dy } = sliceLayout(
      canvas.width,
      canvas.height,
      width2,
      height2,
      zoom,
      pan
    );

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // Apply fixed single-view rotation about the image centre.
    const rotationDeg = SINGLE_VIEW_ROTATION[plane];
    const ccx = canvas.width / 2;
    const ccy = canvas.height / 2;
    if (rotationDeg !== 0) {
      ctx.save();
      ctx.translate(ccx, ccy);
      ctx.rotate((rotationDeg * Math.PI) / 180);
      ctx.translate(-ccx, -ccy);
    }
    ctx.drawImage(off, 0, 0, width2, height2, dx, dy, dw, dh);
    if (rotationDeg !== 0) {
      ctx.restore();
    }

    // Draw cursor (red cross) at placed position
    if (cursor) {
      const cxScreen = dx + cursor.col * s;
      const cyScreen = dy + cursor.row * s;
      ctx.save();
      if (rotationDeg !== 0) {
        ctx.translate(ccx, ccy);
        ctx.rotate((rotationDeg * Math.PI) / 180);
        ctx.translate(-ccx, -ccy);
      }
      ctx.strokeStyle = '#ff0000';
      ctx.lineWidth = 2 * dprRef.current;
      ctx.beginPath();
      ctx.moveTo(cxScreen - 8 * dprRef.current, cyScreen);
      ctx.lineTo(cxScreen + 8 * dprRef.current, cyScreen);
      ctx.moveTo(cxScreen, cyScreen - 8 * dprRef.current);
      ctx.lineTo(cxScreen, cyScreen + 8 * dprRef.current);
      ctx.stroke();
      ctx.fillStyle = '#ff0000';
      ctx.beginPath();
      ctx.arc(cxScreen, cyScreen, 2 * dprRef.current, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    void k;
  }, [vol, lab, labVersion, lut, plane, index, zoom, pan.x, pan.y, size, cursor, volVersion]);

  // Wheel: step through slices (desktop) / zoom with Ctrl (desktop)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      onActivate(plane);
      if (e.ctrlKey) {
        const dir = Math.sign(e.deltaY);
        onZoomChange(Math.max(0.25, Math.min(8, zoom * (dir > 0 ? 0.9 : 1.1))));
      } else {
        const dir = Math.sign(e.deltaY);
        onIndexChange(clamp(index + dir, 0, max - 1));
      }
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [index, max, onIndexChange, onActivate, plane, zoom, onZoomChange]);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        minWidth: 0,
        minHeight: 0,
        background: '#0B0E14',
        border: '1px solid #2A3346',
        borderRadius: 10,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '6px 10px',
          background: 'linear-gradient(to bottom, rgba(11,14,20,0.85), rgba(11,14,20,0))',
          fontSize: 11,
          color: '#E2E8F0',
          cursor: 'default',
          flexShrink: 0,
          pointerEvents: 'none',
        }}
      >
        <span
          style={{
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.5px',
            color: active ? '#38BDF8' : '#94A3B8',
            fontFeatureSettings: '"tnum"',
          }}
        >
          {PLANE_LABELS[lang][plane]}
        </span>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
          <span
            style={{
              fontFeatureSettings: '"tnum"',
              fontVariantNumeric: 'tabular-nums',
              fontWeight: 700,
            }}
          >
            {clamp(index, 0, max - 1) + 1} / {max}
          </span>
          <button
            onClick={() => {
              onZoomChange(1);
              onPanChange({ x: 0, y: 0 });
            }}
            style={{
              padding: '2px 6px',
              background: zoom !== 1 || pan.x !== 0 || pan.y !== 0 ? '#38BDF8' : '#1B2230',
              border: `1px solid ${zoom !== 1 || pan.x !== 0 || pan.y !== 0 ? '#38BDF8' : '#2A3346'}`,
              borderRadius: 4,
              color: zoom !== 1 || pan.x !== 0 || pan.y !== 0 ? '#0B0E14' : '#94A3B8',
              fontSize: 10,
              fontWeight: 700,
              cursor: 'pointer',
              WebkitTapHighlightColor: 'transparent',
              marginTop: 2,
            }}
          >
            {t('reset', lang)}
          </button>
        </div>
      </div>

      <div ref={wrapRef} style={{ flex: 1, minHeight: 0, position: 'relative', background: '#000', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
        <canvas
          ref={canvasRef}
          width={size.w}
          height={size.h}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onPointerLeave={(e: React.PointerEvent<HTMLCanvasElement>) => {
            if (e.pointerType === 'mouse') {
              handlePointerUp(e);
              setHover(null);
            }
          }}
          style={{
            display: 'block',
            width: '100%',
            height: '100%',
            touchAction: 'none',
            cursor: 'crosshair',
          }}
        />
        {status && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#8ab',
              fontSize: 12,
              pointerEvents: 'none',
              textAlign: 'center',
              padding: 8,
            }}
          >
            {status}
          </div>
        )}
        {cursor && (
          <div
            style={{
              position: 'absolute',
              left: 10,
              top: 10,
              padding: '5px 10px',
              background: 'rgba(11,14,20,0.88)',
              border: '1px solid #EA580C',
              borderRadius: 6,
              fontSize: 11,
              color: '#E2E8F0',
              pointerEvents: 'none',
              whiteSpace: 'nowrap',
              zIndex: 1000,
              boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
            }}
          >
            <strong style={{ color: '#FCA5A5' }}>{cursor.name}</strong>
            <span style={{ color: '#EA580C', marginLeft: 6 }}>#{cursor.id}</span>
          </div>
        )}
      </div>

      <input
        type="range"
        min={0}
        max={Math.max(0, max - 1)}
        value={clamp(index, 0, max - 1)}
        onChange={e => onIndexChange(parseInt(e.target.value, 10))}
        style={{
          width: '100%',
          margin: 0,
          accentColor: '#EA580C',
          height: compact ? 16 : 18,
          flexShrink: 0,
          // Clean track styling: thin grey line with amber thumb
          cursor: 'pointer',
          WebkitTapHighlightColor: 'transparent',
        }}
      />
    </div>
  );
};

// ---------------------------------------------------------------------------

const SliceCanvas: React.FC<SliceCanvasProps> = ({
  dataUrl,
  labelUrl,
  labels,
  visible,
  dimensions,
  viewMode,
  onViewModeChange,
  lang,
  zoom,
  pan,
  overlayOpacity,
  onZoomChange,
  onPanChange,
  wmNames,
}) => {
  const mriRef = useRef<LoadedVolume | null>(null);
  const labRef = useRef<NpyArray | null>(null);

  const [slices, setSlices] = useState<Record<Plane, number>>({
    axial: Math.floor(dimensions[2] / 2),
    coronal: Math.floor(dimensions[1] / 2),
    sagittal: Math.floor(dimensions[0] / 2),
  });
  const [status, setStatus] = useState(t('loading', lang));
  const [labVersion, setLabVersion] = useState(0);
  const [volVersion, setVolVersion] = useState(0);

  // ---------------- data loading ----------------
  useEffect(() => {
    let cancelled = false;
    // Drop the previous volume immediately so the garbage collector can reclaim
    // it while the next one decodes; otherwise two 100-200 MB volumes overlap.
    mriRef.current = null;
    setStatus(t('loading', lang));

    (async () => {
      try {
        const isWebP = dataUrl.includes('metadata.json');
        let first: NpyArray | WebPVolume | null = null;
        if (isWebP) {
          first = await loadWebPVolume(dataUrl);
        } else {
          const mriMap = await loadNpz(dataUrl);
          const vol = mriMap.values().next().value as NpyArray | undefined;
          if (!vol) throw new Error('No array inside NPZ');
          first = vol;
        }

        if (cancelled || !first) return;
        const shape = first.shape;
        const isRgb = 'isRgb' in first ? first.isRgb : (shape.length === 4 && shape[3] === 3);
        const { lo, hi } = isRgb ? { lo: 0, hi: 255 } : computeWindow(first as NpyArray);
        mriRef.current = { arr: first as NpyArray, shape, lo, hi, isRgb };
        setStatus('');
        setVolVersion(v => v + 1);
      } catch (e: any) {
        console.error(e);
        if (!cancelled) {
          const msg =
            e?.name === 'AbortError'
              ? 'Volume request timed out.'
              : e?.message ?? String(e);
          setStatus(`Failed to load volume: ${msg}`);
        }
      }
    })();

    return () => {
      cancelled = true;
      mriRef.current = null;
    };
  }, [dataUrl]);

  useEffect(() => {
    let cancelled = false;
    labRef.current = null;
    (async () => {
      try {
        const map = await loadNpz(labelUrl);
        const first = map.values().next().value as NpyArray | undefined;
        if (!cancelled && first) {
          labRef.current = first;
          setLabVersion(v => v + 1);
        }
      } catch (e) {
        console.warn('Label volume unavailable', e);
        const msg =
          (e as Error)?.name === 'AbortError'
            ? 'Label request timed out.'
            : e instanceof Error
              ? e.message
              : String(e);
        if (!cancelled) setStatus(`Failed to load labels: ${msg}`);
      }
    })();
    return () => {
      cancelled = true;
      labRef.current = null;
    };
  }, [labelUrl]);

  // ---------------- derived values ----------------
  const lut = buildLut(labels, visible, Math.round(255 * overlayOpacity));
  const nameById = (() => {
    const m = new Map<number, string>();
    for (const l of labels) m.set(l.id, l.name);
    // White Matter labels are not rendered but can still be named by the cursor.
    if (wmNames) {
      for (const [id, name] of wmNames) m.set(id, name);
    }
    return m;
  })();

  const setSlice = useCallback(
    (plane: Plane, value: number) => {
      const extent = planeExtent(plane, dimensions);
      setSlices(prev => ({ ...prev, [plane]: clamp(value, 0, extent - 1) }));
    },
    [dimensions]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      const plane = viewMode;
      const step = e.shiftKey ? 10 : 1;
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        const dir = e.key === 'ArrowUp' ? -step : step;
        setSlice(plane, slices[plane] + dir);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        onZoomChange(Math.min(8, zoom * 1.15));
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        onZoomChange(Math.max(0.25, zoom / 1.15));
      } else if (e.key === 'PageUp' || e.key === 'PageDown') {
        e.preventDefault();
        const dir = e.key === 'PageUp' ? 10 : -10;
        setSlice(plane, slices[plane] + dir);
      }
    },
    [viewMode, dimensions, slices, setSlice, zoom, onZoomChange]
  );

  const vol = mriRef.current;
  const lab = labRef.current;

  return (
    <div
      tabIndex={0}
      onKeyDown={handleKeyDown}
      style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, outline: 'none' }}
    >
      {/* Toolbar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '4px 10px',
          background: '#131822',
          borderBottom: '1px solid #2A3346',
          flexShrink: 0,
        }}
      >
        <div style={{ flex: 1 }} />
        <span
          style={{
            fontSize: 10,
            color: '#64748B',
            fontFeatureSettings: '"tnum"',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {(zoom * 100).toFixed(0)}%
        </span>
      </div>

      {/* Panes */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', padding: 4, background: '#111120' }}>
        <Pane
          plane={viewMode}
          vol={vol}
          lab={lab}
          labVersion={labVersion}
          lut={lut}
          nameById={nameById}
          status={status}
          index={slices[viewMode]}
          max={planeExtent(viewMode, dimensions)}
          zoom={zoom}
          pan={pan}
          active
          compact={false}
          lang={lang}
          onActivate={onViewModeChange}
          onIndexChange={v => setSlice(viewMode, v)}
          onPanChange={onPanChange}
          onZoomChange={onZoomChange}
          volVersion={volVersion}
        />
      </div>
    </div>
  );
};

export default SliceCanvas;
