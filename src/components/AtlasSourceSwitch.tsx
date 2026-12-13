import React from 'react';
import { ATLAS_SOURCE_LIST, AtlasSourceId, atlasConfig } from '../atlasConfig';
import { Lang, t } from '../utils/translations';

interface AtlasSourceSwitchProps {
  active: AtlasSourceId;
  onChange: (atlas: AtlasSourceId) => void;
  lang: Lang;
}

/**
 * Clean atlas selector field using a native <select>.
 * On Android this opens the platform's bottom-sheet picker.
 * Shows the current atlas name with a right-aligned chevron.
 */
const AtlasSourceSwitch: React.FC<AtlasSourceSwitchProps> = ({ active, onChange, lang }) => {

  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexShrink: 0 }}>
      <span
        style={{
          fontSize: 11,
          color: '#94A3B8',
          fontWeight: 600,
          textTransform: 'uppercase',
          letterSpacing: '0.5px',
          whiteSpace: 'nowrap',
        }}
      >
        {t('atlas', lang)}
      </span>
      <select
        value={active}
        onChange={(e) => onChange(e.target.value as AtlasSourceId)}
        style={{
          width: '100%',
          height: 40,
          minWidth: 130,
          padding: '0 32px 0 12px',
          background: '#131822',
          border: '1px solid #2A3346',
          borderRadius: 8,
          color: '#E2E8F0',
          fontSize: 13,
          fontWeight: 500,
          cursor: 'pointer',
          outline: 'none',
          WebkitTapHighlightColor: 'transparent',
          fontFeatureSettings: '"tnum"',
          appearance: 'auto',
        }}
      >
        {ATLAS_SOURCE_LIST.map((key) => {
          const c = atlasConfig(key);
          return (
            <option key={key} value={key} style={{ color: '#E2E8F0', background: '#131822' }}>
              {c.label}
            </option>
          );
        })}
      </select>
    </div>
  );
};

export default AtlasSourceSwitch;
