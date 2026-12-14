import React, { useState, useEffect, useCallback, useMemo } from 'react';
import SliceCanvas from './viewer/SliceCanvas';
import ContrastSwitch from './components/ContrastSwitch';
import AtlasSourceSwitch from './components/AtlasSourceSwitch';
import SegmentedToggle from './components/SegmentedToggle';
import { Label, GroupInfo, CoordinateSystem } from './types';
import { AtlasSourceId, ATLAS_SOURCE_LIST, assetUrl, atlasConfig, resolveContrastLabel } from './atlasConfig';
import { Lang, t, PLANE_LABELS } from './utils/translations';

const ATLAS_STORAGE_KEY = 'polyatlas.atlas';

function storedAtlasSource(): AtlasSourceId {
  try {
    const value = localStorage.getItem(ATLAS_STORAGE_KEY) as AtlasSourceId | null;
    if (value && ATLAS_SOURCE_LIST.includes(value)) return value;
  } catch {
    /* localStorage can be unavailable in private contexts */
  }
  return 'holiatlas';
}

function fetchWithTimeout(url: string, ms: number = 15000): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), ms);
  return fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timeout));
}

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  h /= 360;
  s /= 100;
  l /= 100;
  let r: number, g: number, b: number;
  if (s === 0) {
    r = g = b = l;
  } else {
    const hue2rgb = (p: number, q: number, t: number) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p + (q - p) * 1 / 6 * 6;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  return { r: Math.round(r * 255), g: Math.round(g * 255), b: Math.round(b * 255) };
}

function randomColor(): { hex: string; rgb: { r: number; g: number; b: number } } {
  const h = Math.floor(Math.random() * 360);
  const s = Math.floor(55 + Math.random() * 40);
  const l = Math.floor(40 + Math.random() * 35);
  const rgb = hslToRgb(h, s, l);
  const hex = `#${rgb.r.toString(16).padStart(2, '0')}${rgb.g.toString(16).padStart(2, '0')}${rgb.b.toString(16).padStart(2, '0')}`;
  return { hex, rgb };
}

/** Assign a distinct random color to every label within its group.
 *  White Matter labels are kept gray (never red/colored) so they stay subtle. */
function randomizeLabelColors(labels: Label[], groups: GroupInfo[]): Label[] {
  return labels.map(label => {
    if (label.group === 'Background') return label;
    if (label.group === 'White Matter') {
      return { ...label, color: { hex: '#808080', rgb: { r: 128, g: 128, b: 128 } } };
    }
    const c = randomColor();
    return { ...label, color: c };
  });
}

interface AtlasLoadState {
  labels: Label[];
  groups: GroupInfo[];
  contrasts: Record<string, { path: string; description: string }>;
  coordinateSystem: CoordinateSystem | null;
  dimensions: [number, number, number];
  atlasSource: AtlasSourceId;
  // French label translations (keyed arrays for Map serialization in state)
  frNameById: [number, string][];
  frGroupByName: [string, string][];
  wmNamesFr: [number, string][];
}

function App() {
  const [atlas, setAtlas] = useState<AtlasLoadState | null>(null);
  const [atlasSource] = useState<AtlasSourceId>(storedAtlasSource);
  const [viewMode, setViewMode] = useState<'axial' | 'coronal' | 'sagittal'>('axial');
  const [activeContrast, setActiveContrast] = useState<string>('t1');
  const [zoom, setZoom] = useState<number>(1.0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [visibleStructures, setVisibleStructures] = useState<Record<number, boolean>>({});
  const [visibleGroups, setVisibleGroups] = useState<Record<string, boolean>>({});
  const [colorSeed, setColorSeed] = useState<number>(0);
  const [wmNames, setWmNames] = useState<Map<number, string>>(new Map());
  const [wmNamesFr, setWmNamesFr] = useState<Map<number, string>>(new Map());
  const [lang, setLang] = useState<Lang>('en');
  const [loadError, setLoadError] = useState<string | null>(null);

  // Re-randomize colors for every structure within its group.
  const randomizeColors = useCallback(() => {
    if (!atlas) return;
    const nextLabels = randomizeLabelColors(atlas.labels, atlas.groups);
    setAtlas(prev => (prev ? { ...prev, labels: nextLabels } : null));
    setColorSeed(s => s + 1);
  }, [atlas]);

  // Load atlas metadata
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const cfg = atlasConfig(atlasSource);

        const [labelsResp, groupsResp, contrastsResp, labelsFrResp, groupsFrResp] =
          await Promise.all([
            fetchWithTimeout(assetUrl(cfg.labelsPath)),
            fetchWithTimeout(assetUrl(cfg.groupsPath)),
            fetchWithTimeout(assetUrl(cfg.contrastsPath)),
            // French label translations (may not exist for all atlases)
            fetchWithTimeout(assetUrl(cfg.labelsPath.replace('.json', '.fr.json'))).catch(() => null),
            fetchWithTimeout(assetUrl(cfg.groupsPath.replace('.json', '.fr.json'))).catch(() => null),
          ]);

        const labelsRaw: Label[] = await labelsResp.json();
        const groupsRaw: any[] = await groupsResp.json();

        // Load French label translations if available
        let labelsFrRaw: Label[] = [];
        let groupsFrRaw: any[] = [];
        if (labelsFrResp) {
          labelsFrRaw = await labelsFrResp.json();
        }
        if (groupsFrResp) {
          groupsFrRaw = await groupsFrResp.json();
        }

        // Build French name lookup maps (keyed by label id / group name)
        const frNameById = new Map<number, string>();
        labelsFrRaw.forEach(l => frNameById.set(l.id, l.name));
        const frGroupByName = new Map<string, string>();
        groupsFrRaw.forEach(g => frGroupByName.set(g.name, g.name));

        const groups: GroupInfo[] = groupsRaw
          .filter(
            (groupInfo: any) =>
              groupInfo.name !== 'Background' && !cfg.hiddenGroups.includes(groupInfo.name)
          )
          .map((groupInfo: any) => ({
            name: groupInfo.name,
            structures: groupInfo.structures || [],
            color: groupInfo.color || '#808080',
            tissue_type: groupInfo.tissue_type || 'unknown',
          }))
          .sort((a, b) => {
            const ra = cfg.groupOrder.indexOf(a.name);
            const rb = cfg.groupOrder.indexOf(b.name);
            return (ra < 0 ? 99 : ra) - (rb < 0 ? 99 : rb);
          });

        // Prettify snake_case anatomy names for the cursor tooltip.
        const pretty = (s: string) =>
          (s || '').replace(/_+/g, ' ').replace(/^./, c => c.toUpperCase());

        // Hidden groups (e.g. White Matter) are not rendered but still named by the cursor.
        const hiddenNames = new Map<number, string>();
        const hiddenNamesFr = new Map<number, string>();
        const labels: Label[] = randomizeLabelColors(
          labelsRaw
            .filter(l => {
              if (cfg.dropZeroId && l.id === 0) return false;
              if (l.group === 'Background') return false;
              if (cfg.hiddenGroups.includes(l.group)) {
                hiddenNames.set(l.id, cfg.prettifyNames ? pretty(l.name) : l.name);
                hiddenNamesFr.set(l.id, frNameById.get(l.id) ?? (cfg.prettifyNames ? pretty(l.name) : l.name));
                return false;
              }
              return true;
            })
            .map(l => (cfg.prettifyNames ? { ...l, name: pretty(l.name) } : l)),
          groups
        );
        setWmNames(hiddenNames);
        setWmNamesFr(hiddenNamesFr);

        const contrasts: Record<string, { path: string; description: string }> =
          await contrastsResp.json();

        // Coordinate system gives the true volume dimensions for scrolling.
        let dimensions: [number, number, number] = cfg.fallbackDimensions;
        if (cfg.coordPath) {
          try {
            const coordResp = await fetch(assetUrl(cfg.coordPath));
            const coord: CoordinateSystem = await coordResp.json();
            dimensions = [coord.dimensions[0], coord.dimensions[1], coord.dimensions[2]];
          } catch (e) {
            console.warn('Failed to load coordinate system, using defaults');
          }
        }

        // Initialize visibility
        const initialStructures: Record<number, boolean> = {};
        const initialGroups: Record<string, boolean> = {};
        labels.forEach(label => {
          initialStructures[label.id] = true;
          initialGroups[label.group] = true;
        });

        if (!cancelled) {
          setAtlas({
            labels,
            groups,
            contrasts,
            coordinateSystem: null,
            dimensions,
            atlasSource,
            // French label translations
            frNameById: Array.from(frNameById.entries()),
            frGroupByName: Array.from(frGroupByName.entries()),
            wmNamesFr: Array.from(hiddenNamesFr.entries()),
          });
          setVisibleStructures(initialStructures);
          setVisibleGroups(initialGroups);
        }
      } catch (e) {
        console.error('Failed to load atlas metadata:', e);
        const msg =
          (e as Error)?.name === 'AbortError'
            ? 'Request timed out. The WebView may not support fetching local assets on this device.'
            : e instanceof Error
              ? e.message
              : String(e);
        setLoadError(msg);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [atlasSource]);

  // Contrast volume URL (absolute path so it resolves from any nested route).
  // Fall back to the first available contrast while the active key is being reset.
  const contrastKey = atlas?.contrasts[activeContrast]
    ? activeContrast
    : atlas
      ? Object.keys(atlas.contrasts)[0]
      : '';
  const rawUrl = atlas && contrastKey ? atlas.contrasts[contrastKey]?.path ?? '' : '';
  const dataUrl = rawUrl ? assetUrl(rawUrl) : '';
  const labelUrl = atlas ? assetUrl(atlasConfig(atlas.atlasSource).labelUrl) : '';

  // Contrast switch display items (short labels suitable for buttons)
  const contrastItems = atlas
    ? Object.entries(atlas.contrasts).reduce((acc, [key]) => {
        acc[key] = resolveContrastLabel(atlasConfig(atlas.atlasSource), key);
        return acc;
      }, {} as Record<string, { label: string; color: string }>)
    : {};

  // French lookup maps (built from keyed arrays stored in atlas state)
  const frNameByIdMap = useMemo(() => {
    if (!atlas) return new Map<number, string>();
    return new Map(atlas.frNameById);
  }, [atlas]);

  const frGroupByNameMap = useMemo(() => {
    if (!atlas) return new Map<string, string>();
    return new Map(atlas.frGroupByName);
  }, [atlas]);

  const wmNamesFrMap = useMemo(() => {
    if (!atlas) return new Map<number, string>();
    return new Map(atlas.wmNamesFr);
  }, [atlas]);

  // Display labels switched by language (EN names vs FR translations)
  const displayLabels = useMemo(() => {
    if (!atlas) return [];
    if (lang === 'en') return atlas.labels;
    return atlas.labels.map(l => ({
      ...l,
      name: frNameByIdMap.get(l.id) ?? l.name,
    }));
  }, [atlas, lang, frNameByIdMap]);

  const displayGroups = useMemo(() => {
    if (!atlas) return [];
    if (lang === 'en') return atlas.groups;
    return atlas.groups.map(g => ({
      ...g,
      name: frGroupByNameMap.get(g.name) ?? g.name,
    }));
  }, [atlas, lang, frGroupByNameMap]);

  const displayWmNames = useMemo(() => {
    return lang === 'en' ? wmNames : wmNamesFrMap;
  }, [wmNames, wmNamesFrMap, lang]);

  // Reset contrast when switching atlas
  useEffect(() => {
    if (atlas && atlas.contrasts && !(activeContrast in atlas.contrasts)) {
      const firstKey = Object.keys(atlas.contrasts)[0];
      if (firstKey) setActiveContrast(firstKey);
    }
  }, [atlas, activeContrast]);

  // Handle group toggle
  const handleGroupToggle = useCallback(
    (groupName: string) => {
      if (!atlas) return;

      if (groupName === '__ALL__') {
        // If anything is hidden, show everything (except White Matter which stays off); otherwise hide everything.
        const anyHidden = Object.values(visibleStructures).some(v => v === false);
        const newStructures: Record<number, boolean> = {};
        Object.keys(visibleStructures).forEach(key => {
          const id = parseInt(key);
          const label = atlas.labels.find(l => l.id === id);
          // White Matter always stays non-colored.
          newStructures[id] = label && label.group === 'White Matter' ? false : anyHidden;
        });
        const newGroups: Record<string, boolean> = {};
        Object.keys(visibleGroups).forEach(key => {
          newGroups[key] = anyHidden;
        });
        setVisibleStructures(newStructures);
        setVisibleGroups(newGroups);
        return;
      }

      const currentState = visibleGroups[groupName] !== false;
      const newState = !currentState;

      // Update group state
      const newGroups = { ...visibleGroups, [groupName]: newState };
      setVisibleGroups(newGroups);

      // Update all structures in this group
      const newStructures = { ...visibleStructures };
      atlas.labels.forEach(label => {
        if (label.group === groupName) {
          newStructures[label.id] = newState;
        }
      });
      setVisibleStructures(newStructures);
    },
    [atlas, visibleStructures, visibleGroups]
  );

  // Handle structure toggle
  const handleStructureToggle = useCallback(
    (newStructures: Record<number, boolean>) => {
      // White Matter always stays non-colored.
      Object.keys(newStructures).forEach(key => {
        const id = parseInt(key);
        const label = atlas?.labels.find(l => l.id === id);
        if (label && label.group === 'White Matter') {
          newStructures[id] = false;
        }
      });
      setVisibleStructures(newStructures);

      // Update group tri-state
      const newGroups: Record<string, boolean> = { ...visibleGroups };
      atlas?.labels.forEach(label => {
        const groupStructures = atlas.labels.filter(l => l.group === label.group);
        const groupVisible = groupStructures.every(l => newStructures[l.id] !== false);
        const groupAnyVisible = groupStructures.some(l => newStructures[l.id] !== false);
        if (groupVisible) {
          newGroups[label.group] = true;
        } else if (!groupAnyVisible) {
          newGroups[label.group] = false;
        } else {
          // Mixed - keep as visible (true means at least some visible)
          newGroups[label.group] = groupAnyVisible;
        }
      });
      setVisibleGroups(newGroups);
    },
    [atlas, visibleGroups]
  );

  if (!atlas) {
    return (
      <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#0B0E14' }}>
        <div style={{ padding: '24px', background: '#131822', borderRadius: 10, border: '1px solid #2A3346' }}>
          {loadError ? (
            <>
              <div style={{ width: 32, height: 32, borderRadius: 50, background: '#EA580C', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
                <span style={{ color: '#fff', fontSize: 16, fontWeight: 800, lineHeight: 1 }}>!</span>
              </div>
              <h2 style={{ color: '#FCA5A5', marginBottom: 8, fontSize: 16, fontWeight: 600 }}>{t('loading', lang)}</h2>
              <p style={{ color: '#94A3B8', fontSize: 13, margin: 0, whiteSpace: 'pre-wrap', textAlign: 'center' }}>{loadError}</p>
              <button
                onClick={() => {
                  setLoadError(null);
                  window.location.reload();
                }}
                style={{
                  marginTop: 16,
                  padding: '8px 16px',
                  background: '#38BDF8',
                  border: 'none',
                  borderRadius: 6,
                  color: '#0B0E14',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                  WebkitTapHighlightColor: 'transparent',
                }}
              >
                Retry
              </button>
            </>
          ) : (
            <>
              <div style={{ width: 32, height: 32, border: '3px solid #38BDF8', borderTop: '3px solid transparent', borderRadius: '50%', animation: 'spin 1s linear infinite', marginBottom: 16 }}></div>
              <h2 style={{ color: '#E2E8F0', marginBottom: 8, fontSize: 16, fontWeight: 600 }}>{t('loading', lang)}</h2>
              <p style={{ color: '#94A3B8', fontSize: 13, margin: 0 }}>{t('preparing', lang)}</p>
            </>
          )}
        </div>
        <style>
          {`
            @keyframes spin { to { transform: rotate(360deg); } }
          `}
        </style>
      </div>
    );
  }

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: '#0B0E14' }}>
      <header
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          padding: '10px 14px 8px 14px',
          background: '#131822',
          borderBottom: '1px solid #2A3346',
          zIndex: 100,
        }}
      >
        {/* Brand row — title higher and more prominent */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <img
            src="/logo.png"
            alt="PolyAtlas"
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
              objectFit: 'contain',
            }}
          />
          <div>
            <h1
              style={{
                fontSize: 20,
                color: '#E2E8F0',
                fontWeight: 700,
                letterSpacing: '-0.5px',
                margin: 0,
                lineHeight: 1.1,
              }}
            >
              PolyAtlas
            </h1>
            <span
              style={{
                fontSize: 11,
                color: '#94A3B8',
                fontWeight: 500,
                textTransform: 'uppercase',
                letterSpacing: '0.6px',
              }}
            >
            </span>
          </div>
        </div>

        {/* Atlas picker row — full width */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}>
          <AtlasSourceSwitch active={atlasSource} onChange={(key) => {
            if (key === atlasSource) return;
            try {
              localStorage.setItem(ATLAS_STORAGE_KEY, key);
            } catch {
              /* ignore storage errors */
            }
            window.location.reload();
          }} lang={lang} />
          <button
            onClick={() => {
              const cfg = atlasConfig(atlasSource);
              const src = cfg.source;
              const msg = src.url
                ? `${src.name}\n${src.url}`
                : src.name;
              window.alert(`Atlas source — ${atlasConfig(atlasSource).label}\n\n${msg}`);
            }}
            title="Atlas source"
            style={{
              width: 34,
              height: 34,
              borderRadius: 8,
              border: '1px solid #2A3346',
              background: '#1B2230',
              color: '#94A3B8',
              fontSize: 18,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              lineHeight: 1,
              WebkitTapHighlightColor: 'transparent',
              flexShrink: 0,
            }}
          >
            ?
          </button>
          <button
            onClick={() => setLang((prev) => (prev === 'en' ? 'fr' : 'en'))}
            title="Language"
            style={{
              width: 34,
              height: 34,
              borderRadius: 8,
              border: '1px solid #2A3346',
              background: '#1B2230',
              color: '#94A3B8',
              fontSize: 11,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              lineHeight: 1,
              WebkitTapHighlightColor: 'transparent',
              flexShrink: 0,
            }}
          >
            {lang === 'en' ? 'EN' : 'FR'}
          </button>
          <div style={{ flex: 1 }} />
        </div>

        {/* Control strip — grouped by function */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', width: '100%' }}>
          {contrastItems && Object.keys(contrastItems).length > 1 && (
            <ContrastSwitch active={activeContrast} onChange={setActiveContrast} contrasts={contrastItems} />
          )}
          <SegmentedToggle
            value={viewMode}
            onChange={(v) => setViewMode(v as 'axial' | 'coronal' | 'sagittal')}
            options={[
              { value: 'axial', label: t('axial', lang) },
              { value: 'coronal', label: t('coronal', lang) },
              { value: 'sagittal', label: t('sagittal', lang) },
            ]}
            size="md"
          />
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <button
              onClick={() => handleGroupToggle('__ALL__')}
              style={{
                padding: '4px 10px',
                background: Object.values(visibleStructures).some(v => v === false) ? '#38BDF8' : '#1B2230',
                border: `1px solid ${Object.values(visibleStructures).some(v => v === false) ? '#38BDF8' : '#2A3346'}`,
                borderRadius: 6,
                color: Object.values(visibleStructures).some(v => v === false) ? '#0B0E14' : '#94A3B8',
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
                WebkitTapHighlightColor: 'transparent',
              }}
            >
              {Object.values(visibleStructures).some(v => v === false) ? t('showAll', lang) : t('hideAll', lang)}
            </button>
            <button
              onClick={randomizeColors}
              title={t('colorSubgroup', lang)}
              style={{
                padding: '4px 10px',
                background: '#EA580C',
                border: '1px solid #EA580C',
                borderRadius: 6,
                color: '#ffffff',
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
                WebkitTapHighlightColor: 'transparent',
              }}
            >
              {t('colorSubgroup', lang)}
            </button>
          </div>
          <div style={{ flex: 1 }} />
        </div>
      </header>

      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        <main
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            minWidth: 0,
          }}
        >
          <SliceCanvas
            key={atlas.atlasSource}
            dataUrl={dataUrl}
            labelUrl={labelUrl}
            labels={displayLabels}
            visible={visibleStructures}
            dimensions={atlas.dimensions}
            viewMode={viewMode}
            onViewModeChange={(v) => setViewMode(v as 'axial' | 'coronal' | 'sagittal')}
            lang={lang}
            zoom={zoom}
            pan={pan}
            overlayOpacity={0.55}
            onZoomChange={setZoom}
            onPanChange={setPan}
            wmNames={displayWmNames}
          />
        </main>
      </div>
    </div>
  );
}

export default App;
