import { memo, type MouseEvent } from 'react';
import type { GraphLayout, GraphPath, GraphVertex } from '../graph/layoutEngine';

interface GraphSvgProps {
    layout: GraphLayout;
    /** Horizontal distance between lanes, which the dots are scaled against. */
    laneSpacing?: number;
    selectedIndices: ReadonlySet<number>;
    focusIndex: number | null;
    onSelect: (index: number, event?: MouseEvent) => void;
}

const DEFAULT_LANE_SPACING = 16;

const GraphPaths = memo(function GraphPaths({
    paths,
    strokeWidth,
}: {
    paths: ReadonlyArray<GraphPath>;
    strokeWidth: number;
}) {
    return (
        <>
            {paths.map((path, i) => (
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
        </>
    );
});

const GraphVertexDot = memo(function GraphVertexDot({
    vertex,
    dotRadius,
    headRadius,
    stashRadius,
    isSelected,
    multiSelect,
    isSelectionFocus,
    onSelect,
}: {
    vertex: GraphVertex;
    dotRadius: number;
    headRadius: number;
    stashRadius: number;
    isSelected: boolean;
    multiSelect: boolean;
    isSelectionFocus: boolean;
    onSelect: (index: number, event?: MouseEvent) => void;
}) {
    const dotClass = [
        'git-graph-vertex-dot',
        vertex.isCurrent ? 'current' : '',
        vertex.onCurrentBranch ? '' : 'dimmed',
        isSelected && !multiSelect ? 'active' : '',
        isSelected && multiSelect ? 'multi-active' : '',
        isSelectionFocus ? 'selection-focus' : '',
    ].filter(Boolean).join(' ');

    return (
        <g onClick={(e) => onSelect(vertex.id, e)} className="git-graph-vertex">
            {vertex.isStash && !vertex.isCurrent && (
                <circle
                    className={`git-graph-vertex-stash-ring${vertex.onCurrentBranch ? '' : ' dimmed'}`}
                    cx={vertex.cx}
                    cy={vertex.cy}
                    r={stashRadius}
                    fill="none"
                    stroke={vertex.color}
                    strokeWidth={1.5}
                />
            )}
            <circle
                className={dotClass}
                cx={vertex.cx}
                cy={vertex.cy}
                r={vertex.isCurrent ? headRadius : dotRadius}
                fill={vertex.isCurrent ? 'var(--git-graph-bg)' : vertex.color}
                stroke={vertex.isCurrent ? vertex.color : undefined}
                strokeWidth={vertex.isCurrent ? Math.min(2.5, dotRadius) : 0}
            />
        </g>
    );
});

export default memo(function GraphSvg({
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
            <GraphPaths paths={layout.paths} strokeWidth={strokeWidth} />
            {layout.vertices.map((v) => {
                const isSelected = selectedIndices.has(v.id);
                return (
                    <GraphVertexDot
                        key={v.id}
                        vertex={v}
                        dotRadius={dotRadius}
                        headRadius={headRadius}
                        stashRadius={stashRadius}
                        isSelected={isSelected}
                        multiSelect={multiSelect}
                        isSelectionFocus={isSelected && multiSelect && focusIndex === v.id}
                        onSelect={onSelect}
                    />
                );
            })}
        </svg>
    );
});
