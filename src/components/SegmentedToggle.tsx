import React from 'react';

interface SegmentedToggleProps {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  size?: 'sm' | 'md';
}

const SIZE_CONFIG: Record<'sm' | 'md', { height: number; fontSize: number; paddingX: number }> = {
  sm: { height: 30, fontSize: 11, paddingX: 8 },
  md: { height: 40, fontSize: 12, paddingX: 12 },
};

/**
 * Connected pill-style segmented toggle.
 * - Container: 1dp #2A3346 hairline border, #131822 fill, 8dp radius
 * - Active segment: clinical cyan #38BDF8 fill with dark text
 * - Inactive segments: transparent fill, muted slate text
 * No double borders between segments.
 */
const SegmentedToggle: React.FC<SegmentedToggleProps> = ({
  value,
  onChange,
  options,
  size = 'md',
}) => {
  const { height, fontSize, paddingX } = SIZE_CONFIG[size];

  return (
    <div
      style={{
        display: 'flex',
        border: '1px solid #2A3346',
        borderRadius: 8,
        background: '#131822',
        overflow: 'hidden',
        height,
        flexShrink: 0,
      }}
    >
      {options.map((opt, i) => {
        const isActive = value === opt.value;
        return (
          <button
            key={opt.value}
            onClick={() => onChange(opt.value)}
            style={{
              flex: 1,
              height: '100%',
              border: 'none',
              background: isActive ? '#38BDF8' : 'transparent',
              color: isActive ? '#0B0E14' : '#94A3B8',
              fontSize,
              fontWeight: 600,
              cursor: 'pointer',
              padding: `0 ${paddingX}px`,
              borderRight: i < options.length - 1 ? '1px solid #2A3346' : 'none',
              WebkitTapHighlightColor: 'transparent',
              // Ensure active segment text is crisp against the cyan fill
              letterSpacing: isActive ? '-0.2px' : '0',
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
};

export default SegmentedToggle;
