/**
 * Layout policy by measured view width. The git history webview runs in a full
 * editor tab, in a narrow editor split beside a file, and as a view in the
 * source control sidebar, so every decision here is driven by the width the
 * view actually has rather than by the kind of host it runs in.
 */
export type GitHistoryDensity = 'wide' | 'medium' | 'narrow' | 'compact';

const BREAKPOINTS: ReadonlyArray<readonly [number, GitHistoryDensity]> = [
    [480, 'compact'],
    [700, 'narrow'],
    [900, 'medium'],
];

export function densityForWidth(width: number): GitHistoryDensity {
    for (const [limit, density] of BREAKPOINTS) {
        if (width < limit) return density;
    }
    return 'wide';
}

/**
 * How many pixels the graph column may take before its lanes are squeezed
 * together. Without a budget a repository with many branches pushes the commit
 * message out of a narrow view entirely.
 */
export const GRAPH_WIDTH_BUDGET: Record<GitHistoryDensity, number> = {
    wide: Number.POSITIVE_INFINITY,
    medium: 240,
    narrow: 168,
    compact: 104,
};

/** Lanes are never drawn closer together than this, or the dots merge. */
export const MIN_LANE_SPACING = 7;

/**
 * Pick the lane spacing to draw the graph with: the configured spacing when the
 * graph already fits its budget, otherwise the widest spacing that keeps every
 * lane inside the budget. Squeezing keeps all branches visible, where clipping
 * the column would hide whole lanes.
 */
export function laneSpacingForBudget(
    graphWidth: number,
    laneSpacing: number,
    offsetX: number,
    budget: number,
    minSpacing: number = MIN_LANE_SPACING,
): number {
    if (!Number.isFinite(budget) || graphWidth <= budget || laneSpacing <= minSpacing) {
        return laneSpacing;
    }
    const lanes = Math.max(1, Math.round((graphWidth - 2 * offsetX) / laneSpacing));
    const squeezed = Math.floor((budget - 2 * offsetX) / lanes);
    return Math.max(minSpacing, Math.min(laneSpacing, squeezed));
}
