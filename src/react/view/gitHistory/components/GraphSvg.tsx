import type { MouseEvent } from 'react';
import type { GraphLayout } from '../graph/layoutEngine';

interface GraphSvgProps {
    layout: GraphLayout;
    /** Horizontal distance between lanes, which the dots are scaled against. */
    laneSpacing?: number;
    selectedIndices: ReadonlySet<number>;
    focusIndex: number | null;
    onSelect: (index: number, event?: MouseEvent) => void;
}

const DEFAULT_LANE_SPACING = 16;

export default function GraphSvg({
    layout, laneSpacing = DEFAULT_LANE_SPACING, selectedIndices, focusIndex, onSelect,
}: GraphSvgProps) {
    const multiSelect = selectedIndices.size > 1;
    // Narrow views squeeze the lanes together; shrink the dots with them so
    // neighbouring branches stay apart.
    const dotRadius = Math.max(2.5, Math.min(4, laneSpacing / 4));
    const headRadius = dotRadius + 2;
    const stashRadius = dotRadius + 1;
    const strokeWidth = laneSpacing < DEFAULT_LANE_SPACING ? 1.5 : 2;

    if (layout.vertices.length === 0 && layout.paths.length === 0) {
        return null;
    }

    return (
        <svg
            className="git-graph-svg"
            width={layout.width}
            height={layout.height}
            style={{ minWidth: layout.width }}
        >
            {layout.paths.map((path, i) => (
                <path
                    key={`path-${i}`}
                    className={`git-graph-line${path.dimmed ? ' git-graph-line-dimmed' : ''}`}
                    d={path.d}
                    fill="none"
                    stroke={path.color}
                    strokeWidth={strokeWidth}
                    strokeDasharray={path.dashed ? '4 2' : undefined}
                />
            ))}
            {layout.vertices.map((v) => {
                const isSelected = selectedIndices.has(v.id);
                const dotClass = [
                    'git-graph-vertex-dot',
                    v.isCurrent ? 'current' : '',
                    v.onCurrentBranch ? '' : 'dimmed',
                    isSelected && !multiSelect ? 'active' : '',
                    isSelected && multiSelect ? 'multi-active' : '',
                    isSelected && multiSelect && focusIndex === v.id ? 'selection-focus' : '',
                ].filter(Boolean).join(' ');
                return (
                <g key={v.id} onClick={(e) => onSelect(v.id, e)} className="git-graph-vertex">
                    {v.isStash && !v.isCurrent && (
                        <circle
                            className={`git-graph-vertex-stash-ring${v.onCurrentBranch ? '' : ' dimmed'}`}
                            cx={v.cx}
                            cy={v.cy}
                            r={stashRadius}
                            fill="none"
                            stroke={v.color}
                            strokeWidth={1.5}
                        />
                    )}
                    <circle
                        className={dotClass}
                        cx={v.cx}
                        cy={v.cy}
                        r={v.isCurrent ? headRadius : dotRadius}
                        fill={v.isCurrent ? 'var(--git-graph-bg)' : v.color}
                        stroke={v.isCurrent ? v.color : undefined}
                        strokeWidth={v.isCurrent ? Math.min(2.5, dotRadius) : 0}
                    />
                </g>
                );
            })}
        </svg>
    );
}
