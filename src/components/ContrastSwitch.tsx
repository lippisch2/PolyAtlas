import React from 'react';
import SegmentedToggle from './SegmentedToggle';
import { atlasConfig } from '../atlasConfig';

interface ContrastSwitchProps {
  active: string;
  onChange: (contrast: string) => void;
  contrasts: Record<string, { label: string; color: string }>;
}

/**
 * Compact contrast selector as a true segmented toggle.
 * Shows the short labels (T1, T2, H&E, LFB, CT…) with the active segment
 * filled in its configured accent colour and the rest muted slate.
 * Falls back to a single pill when only one contrast is available.
 */
const ContrastSwitch: React.FC<ContrastSwitchProps> = ({
  active,
  onChange,
  contrasts,
}) => {
  const items = Object.entries(contrasts);

  if (items.length <= 1) {
    return null; // Nothing to toggle when there is a single contrast.
  }

  const options = items.map(([key, info]) => ({
    value: key,
    label: info.label,
  }));

  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexShrink: 0 }}>
      <SegmentedToggle value={active} onChange={onChange} options={options} size="sm" />
    </div>
  );
};

export default ContrastSwitch;
