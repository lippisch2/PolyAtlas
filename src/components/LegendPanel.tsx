import React, { useState, useMemo } from 'react';
import { GroupInfo, Label } from '../types';

interface LegendPanelProps {
  groups: GroupInfo[];
  labels: Label[];
  visibleGroups: Record<string, boolean>;
  visibleStructures: Record<number, boolean>;
  onGroupToggle: (groupName: string) => void;
  onStructureToggle: (structures: Record<number, boolean>) => void;
}

const LegendPanel: React.FC<LegendPanelProps> = ({
  groups,
  labels,
  visibleGroups,
  visibleStructures,
  onGroupToggle,
  onStructureToggle,
}) => {
  const [search, setSearch] = useState('');

  // Look up a label's color by id.
  const labelById = useMemo(() => new Map(labels.map(l => [l.id, l])), [labels]);

  // Build group -> labels mapping for display
  const groupEntries = groups.map(groupInfo => {
    const groupName = groupInfo.name;
    const filteredStructures = groupInfo.structures.filter(s =>
      s.name.toLowerCase().includes(search.toLowerCase())
    );
    const visibleCount = filteredStructures.filter(s => visibleStructures[s.id] !== false).length;
    const totalCount = filteredStructures.length;
    const allHidden = totalCount > 0 && visibleCount === 0;
    const allVisible = totalCount > 0 && visibleCount === totalCount;

    return {
      groupName,
      groupInfo,
      structures: filteredStructures,
      allHidden,
      allVisible,
      totalCount,
      visibleCount,
    };
  });

  const totalStructures = groups.reduce((sum, g) => sum + g.structures.length, 0);
  const totalVisible = Object.values(visibleStructures).filter(v => v !== false).length;
  const allHidden = totalStructures > 0 && totalVisible === 0;
  const allVisible = totalStructures > 0 && totalVisible === totalStructures;

  const toggleStructure = (id: number) => {
    const newStructures = { ...visibleStructures, [id]: !visibleStructures[id] };
    onStructureToggle(newStructures);
  };

  return (
    <div style={{ padding: '12px', background: '#25253a', borderRight: '1px solid #3a3a4e', width: '100%', display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', paddingBottom: '8px', borderBottom: '1px solid #3a3a4e' }}>
        <h3 style={{ fontSize: '14px', color: '#e0e0e0', fontWeight: '600' }}>Legend</h3>
        <button
          onClick={() => onGroupToggle('__ALL__')}
          style={{
            padding: '4px 10px',
            background: allHidden ? '#4a90e2' : '#3a3a4e',
            border: '1px solid #555',
            borderRadius: '4px',
            color: allHidden ? '#ffffff' : '#b0b0b0',
            cursor: 'pointer',
            fontSize: '11px',
          }}
        >
          {allHidden ? 'Show All' : 'Hide All'}
        </button>
      </div>

      {/* Search */}
      <div style={{ marginBottom: '12px' }}>
        <input
          type="text"
          placeholder="Search structures..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{
            width: '100%',
            padding: '8px',
            borderRadius: '4px',
            border: '1px solid #555',
            fontSize: '12px',
            background: '#1a1a2e',
            color: '#e0e0e0',
          }}
        />
      </div>

      {/* Stats */}
      <div style={{ marginBottom: '12px', fontSize: '11px', color: '#888', background: '#1a1a2e', padding: '8px', borderRadius: '4px' }}>
        <div style={{ marginBottom: '4px' }}>
          <strong>{totalVisible}</strong> / {totalStructures} structures visible
        </div>
        <div>{groups.length} groups</div>
      </div>

      {/* Group List */}
      <div style={{ flex: 1, overflowY: 'auto' }}>
        {groupEntries.map(({ groupName, groupInfo, structures, allHidden, allVisible, totalCount }) => (
          <div key={groupName} style={{ marginBottom: '10px', borderRadius: '6px', overflow: 'hidden', background: '#1a1a2e', border: '1px solid #333' }}>
            {/* Group Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 10px',
                background: '#2a2a3e',
                cursor: 'pointer',
                userSelect: 'none',
                borderBottom: '1px solid #333',
              }}
              onClick={() => onGroupToggle(groupName)}
            >
              <input
                type="checkbox"
                checked={visibleGroups[groupName] ?? true}
                onChange={() => onGroupToggle(groupName)}
                style={{ width: '14px', height: '14px', accentColor: '#4a90e2' }}
              />
              <span
                style={{
                  width: '14px',
                  height: '14px',
                  borderRadius: '2px',
                  border: '1px solid #666',
                  flexShrink: 0,
                  backgroundColor: groupInfo.color,
                  display: 'inline-block',
                }}
              />
              <span style={{ fontSize: '12px', fontWeight: '600', color: '#e0e0e0', flex: 1 }}>
                {groupName}
              </span>
              <span style={{ fontSize: '10px', color: '#666', background: '#333', padding: '2px 6px', borderRadius: '10px' }}>
                {structures.length}/{totalCount}
              </span>
              <span style={{ fontSize: '10px', color: '#888' }}>
                {allHidden ? 'Hidden' : allVisible ? 'Visible' : 'Mixed'}
              </span>
            </div>

            {/* Structures */}
            <div style={{ padding: '4px 8px', maxHeight: '200px', overflowY: 'auto' }}>
              {structures.map(structure => {
                const isVisible = visibleStructures[structure.id] !== false;
                const label = labelById.get(structure.id);
                const labelColor = label?.color?.hex;
                const isWhiteMatter = label?.group === 'White Matter';
                const disabled = isWhiteMatter;
                return (
                  <label
                    key={structure.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '3px 6px',
                      fontSize: '11px',
                      color: disabled ? '#666' : isVisible ? '#b0b0b0' : '#555',
                      cursor: disabled ? 'not-allowed' : 'pointer',
                      borderRadius: '3px',
                      background: 'transparent',
                      transition: 'background 0.2s ease',
                      userSelect: 'none',
                      opacity: disabled ? 0.5 : 1,
                    }}
                    onMouseEnter={e => { if (!disabled) e.currentTarget.style.background = '#333'; }}
                    onMouseLeave={e => { if (!disabled) e.currentTarget.style.background = 'transparent'; }}
                    onClick={() => !disabled && toggleStructure(structure.id)}
                  >
                    <input
                      type="checkbox"
                      checked={false}
                      disabled
                      readOnly
                      style={{ width: '12px', height: '12px', accentColor: '#888' }}
                    />
                    <span
                      style={{
                        width: '10px',
                        height: '10px',
                        borderRadius: '2px',
                        backgroundColor: '#666',
                        border: '1px solid #333',
                        flexShrink: 0,
                        display: 'inline-block',
                      }}
                    />
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {structure.name} <span style={{ fontSize: '9px', color: '#888', marginLeft: '4px' }}>•</span>
                    </span>
                  </label>
                );
              })}
              {structures.length === 0 && (
                <div style={{ padding: '6px', fontSize: '10px', color: '#666', fontStyle: 'italic' }}>
                  No matches
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default LegendPanel;