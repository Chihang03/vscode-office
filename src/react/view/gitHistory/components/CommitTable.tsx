import { memo, useMemo, useState } from 'react';
import type { MouseEvent, ReactNode, CSSProperties } from 'react';
import { $t } from '../../../i18n/i18nConfig';
import type { GitCommit, GitCommitRemote } from '../types';
import type { GraphConfig } from '../graph/layoutEngine';
import { computeGraphLayout } from '../graph/layoutEngine';
import type { GitHistoryDensity } from '../util/viewDensity';
import { GRAPH_WIDTH_BUDGET, laneSpacingForBudget } from '../util/viewDensity';
import {
    getCheckedOutBranchLabel,
    isActiveBranchRef,
    isActiveTagRef,
} from '../util/refHighlight';
import { getBranchLabels } from '../util/branchLabels';
import { formatCommitDate } from '../util/formatCommitDate';
import { getVertexColour } from '../util/graphColours';
import GraphSvg from './GraphSvg';
import { BranchRefIcon, StashRefIcon, TagRefIcon } from './RefIcons';

const UNCOMMITTED = '*';

export type RefContextType = 'head' | 'tag' | 'remote' | 'stash';

interface CommitTableProps {
    commits: GitCommit[];
    branchHead: string | null;
    commitHead: string | null;
    selectedIndices: ReadonlySet<number>;
    focusIndex: number | null;
    findMatchIndex: number | null;
    rowHeight: number;
    graphConfig: GraphConfig;
    density?: GitHistoryDensity;
    fileHistoryMode?: boolean;
    dimOffCurrentBranch?: boolean;
    onSelect: (index: number, event?: MouseEvent) => void;
    onHoverCommit?: (index: number) => void;
    onRowContextMenu: (event: MouseEvent, commit: GitCommit, index: number) => void;
    onRefContextMenu: (
        event: MouseEvent,
        commit: GitCommit,
        refType: RefContextType,
        refName: string,
        remote?: GitCommitRemote,
    ) => void;
}

function abbrevHash(hash: string): string {
    return hash === '*' ? '*' : hash.substring(0, 7);
}

function stopContextMenu(event: MouseEvent, handler: () => void): void {
    event.preventDefault();
    event.stopPropagation();
    handler();
}

function RefLabel({
    kind,
    name,
    remoteNames,
    active,
    className,
    onContextMenu,
    onRemoteContextMenu,
}: {
    kind: 'head' | 'tag' | 'remote' | 'stash';
    name: string;
    remoteNames?: string[];
    active?: boolean;
    className: string;
    onContextMenu: (event: MouseEvent) => void;
    onRemoteContextMenu?: (event: MouseEvent, remoteName: string) => void;
}) {
    const Icon = kind === 'tag' ? TagRefIcon : kind === 'stash' ? StashRefIcon : BranchRefIcon;
    return (
        <span
            className={`git-graph-ref ${className}${active ? ' active' : ''}`}
            onContextMenu={onContextMenu}
        >
            <span className="git-graph-ref-icon" aria-hidden>
                <Icon />
            </span>
            <span className="git-graph-ref-name">{name}</span>
            {remoteNames?.map((remoteName) => (
                <span
                    key={remoteName}
                    className="git-graph-ref-remote-name"
                    onContextMenu={(event) => {
                        if (!onRemoteContextMenu) return;
                        event.preventDefault();
                        event.stopPropagation();
                        onRemoteContextMenu(event, remoteName);
                    }}
                >
                    {remoteName}
                </span>
            ))}
        </span>
    );
}

const RefTags = memo(function RefTags({
    commit,
    branchHead,
    commitHead,
    onRefContextMenu,
}: {
    commit: GitCommit;
    branchHead: string | null;
    commitHead: string | null;
    onRefContextMenu: CommitTableProps['onRefContextMenu'];
}) {
    if (
        commit.heads.length === 0
        && commit.tags.length === 0
        && commit.remotes.length === 0
        && !commit.stash
    ) {
        return null;
    }

    const tags: ReactNode[] = [];
    const activeBranches: ReactNode[] = [];
    const inactiveBranches: ReactNode[] = [];
    const branchLabels = getBranchLabels(commit.heads, commit.remotes);

    for (const branch of branchLabels.heads) {
        const isActive = isActiveBranchRef(branch.name, branchHead);
        const ref = (
            <RefLabel
                key={`h-${branch.name}`}
                kind="head"
                name={branch.name}
                remoteNames={branch.remotes.length > 0 ? branch.remotes : undefined}
                active={isActive}
                className="git-graph-ref-head"
                onContextMenu={(e) => stopContextMenu(e, () => onRefContextMenu(e, commit, 'head', branch.name))}
                onRemoteContextMenu={(e, remoteName) => stopContextMenu(e, () => {
                    const remoteRef = commit.remotes.find((item) => item.name === `${remoteName}/${branch.name}`);
                    onRefContextMenu(
                        e,
                        commit,
                        'remote',
                        remoteRef?.name ?? `${remoteName}/${branch.name}`,
                        remoteRef,
                    );
                })}
            />
        );
        if (isActive) {
            activeBranches.push(ref);
        } else {
            inactiveBranches.push(ref);
        }
    }
    for (const ref of activeBranches) {
        tags.push(ref);
    }
    for (const ref of inactiveBranches) {
        tags.push(ref);
    }

    for (const tag of commit.tags) {
        const isActive = isActiveTagRef(tag.name, branchHead, commit.hash, commitHead);
        tags.push(
            <RefLabel
                key={`t-${tag.name}`}
                kind="tag"
                name={tag.name}
                active={isActive}
                className="git-graph-ref-tag"
                onContextMenu={(e) => stopContextMenu(e, () => onRefContextMenu(e, commit, 'tag', tag.name))}
            />
        );
    }
    for (const remote of branchLabels.remotes) {
        tags.push(
            <RefLabel
                key={`r-${remote.name}`}
                kind="remote"
                name={remote.name}
                className="git-graph-ref-remote"
                onContextMenu={(e) => stopContextMenu(e, () => onRefContextMenu(e, commit, 'remote', remote.name, remote))}
            />
        );
    }
    if (commit.stash) {
        tags.push(
            <RefLabel
                key="stash"
                kind="stash"
                name={$t('git.stashBadge')}
                className="git-graph-ref-stash"
                onContextMenu={(e) => stopContextMenu(e, () => onRefContextMenu(e, commit, 'stash', commit.stash!.selector))}
            />
        );
    }
    return <>{tags}</>;
});

function CommitHeadDot({
    branchHead,
    commitHead,
    commitHash,
}: {
    branchHead: string | null;
    commitHead: string | null;
    commitHash: string;
}) {
    if (commitHead === null || commitHash !== commitHead) {
        return null;
    }
    const checkedOutBranch = getCheckedOutBranchLabel(branchHead);
    const title = checkedOutBranch !== null
        ? $t('git.checkedOutBranchTooltip', { branch: checkedOutBranch })
        : $t('git.checkedOutCommitTooltip');
    return <span className="git-graph-commit-head-dot" title={title} />;
}

interface CommitRowProps {
    commit: GitCommit;
    index: number;
    branchHead: string | null;
    commitHead: string | null;
    isSelected: boolean;
    multiSelect: boolean;
    isSelectionFocus: boolean;
    isFindMatch: boolean;
    dimOffCurrentBranch: boolean;
    rowHeight: number;
    colorIndex: number;
    vertexColor: string;
    formattedDate: string;
    density: GitHistoryDensity;
    inlineMeta: boolean;
    onSelect: (index: number, event?: MouseEvent) => void;
    onHoverCommit?: (index: number) => void;
    onRowContextMenu: (event: MouseEvent, commit: GitCommit, index: number) => void;
    onRefContextMenu: CommitTableProps['onRefContextMenu'];
}

const CommitRow = memo(function CommitRow({
    commit,
    index,
    branchHead,
    commitHead,
    isSelected,
    multiSelect,
    isSelectionFocus,
    isFindMatch,
    dimOffCurrentBranch,
    rowHeight,
    colorIndex,
    vertexColor,
    formattedDate,
    density,
    inlineMeta,
    onSelect,
    onHoverCommit,
    onRowContextMenu,
    onRefContextMenu,
}: CommitRowProps) {
    const rowClass = [
        'git-graph-row',
        isSelected && multiSelect ? 'multi-selected' : '',
        isSelected && !multiSelect ? 'selected' : '',
        isSelectionFocus ? 'selection-focus' : '',
        isFindMatch ? 'find-match' : '',
        commitHead !== null && commit.hash === commitHead ? 'current-head' : '',
        commit.hash === UNCOMMITTED ? 'uncommitted' : '',
        commit.onCurrentBranch === false && dimOffCurrentBranch ? 'off-current-branch' : '',
    ].filter(Boolean).join(' ');

    const rowStyle = useMemo(
        () => ({
            height: rowHeight,
            '--git-graph-color': vertexColor,
        }) as CSSProperties,
        [rowHeight, vertexColor],
    );

    return (
        <div
            data-commit-index={index}
            data-color={colorIndex}
            className={rowClass}
            style={rowStyle}
            onMouseDown={(e) => {
                if (e.shiftKey || e.metaKey || e.ctrlKey) {
                    e.preventDefault();
                }
            }}
            onMouseEnter={onHoverCommit ? () => onHoverCommit(index) : undefined}
            onClick={(e) => onSelect(index, e)}
            onContextMenu={(e) => onRowContextMenu(e, commit, index)}
        >
            <span className="col-desc">
                <CommitHeadDot
                    branchHead={branchHead}
                    commitHead={commitHead}
                    commitHash={commit.hash}
                />
                <RefTags
                    commit={commit}
                    branchHead={branchHead}
                    commitHead={commitHead}
                    onRefContextMenu={onRefContextMenu}
                />
                <span
                    className={`git-graph-ellipsis git-graph-message${commit.hash === UNCOMMITTED ? ' git-graph-message-uncommitted' : ''}`}
                >
                    {commit.message}
                </span>
                {inlineMeta && commit.hash !== UNCOMMITTED && (
                    <span
                        className="git-graph-row-meta"
                        title={`${commit.author} \u00b7 ${formattedDate}`}
                    >
                        {density === 'compact'
                            ? formattedDate
                            : `${commit.author} \u00b7 ${formattedDate}`}
                    </span>
                )}
            </span>
            <span className="col-date">
                <span className="git-graph-ellipsis git-graph-muted">{formattedDate}</span>
            </span>
            <span className="col-author">
                <span className="git-graph-ellipsis git-graph-muted">{commit.author}</span>
            </span>
            <span className="col-hash">
                <code className="git-graph-hash">{abbrevHash(commit.hash)}</code>
            </span>
        </div>
    );
});

export default memo(function CommitTable({
    commits, branchHead, commitHead, selectedIndices, focusIndex, findMatchIndex, rowHeight, graphConfig,
    density = 'wide', fileHistoryMode = false, dimOffCurrentBranch = false,
    onSelect, onHoverCommit, onRowContextMenu, onRefContextMenu,
}: CommitTableProps) {
    const multiSelect = selectedIndices.size > 1;
    const [renderTime] = useState(() => Date.now());
    const formattedDates = useMemo(() => {
        const dates: string[] = [];
        for (let i = 0; i < commits.length; i++) {
            dates.push(formatCommitDate(commits[i].date, renderTime));
        }
        return dates;
    }, [commits, renderTime]);
    // Lay the graph out once with the configured lane spacing, then, if it would
    // crowd out the commit messages, again with the lanes squeezed to fit the
    // budget for this width. Squeezing keeps every lane visible, where clipping
    // the column would hide whole branches.
    const { layout, laneSpacing } = useMemo(
        () => {
            const build = (laneX: number) => computeGraphLayout(
                commits,
                commitHead,
                rowHeight,
                laneX === graphConfig.grid.x
                    ? graphConfig
                    : { ...graphConfig, grid: { ...graphConfig.grid, x: laneX } },
                false,
                fileHistoryMode,
                false,
            );

            const { offsetX, x } = graphConfig.grid;
            const base = build(x);
            const laneX = laneSpacingForBudget(base.width, x, offsetX, GRAPH_WIDTH_BUDGET[density]);
            if (laneX >= x) {
                return { layout: base, laneSpacing: x };
            }
            return { layout: build(laneX), laneSpacing: laneX };
        },
        [commits, commitHead, rowHeight, graphConfig, fileHistoryMode, density],
    );
    // Below these widths the date and author columns are dropped, so their
    // content rides along on the message row instead.
    const inlineMeta = density === 'narrow' || density === 'compact';

    return (
        <div className="git-graph-table-wrapper">
            <div className="git-graph-graph-col">
                <div className="git-graph-graph-header">{$t('git.graph')}</div>
                <GraphSvg
                    layout={layout}
                    laneSpacing={laneSpacing}
                    selectedIndices={selectedIndices}
                    focusIndex={focusIndex}
                    onSelect={onSelect}
                />
            </div>
            <div className="git-graph-commits-col">
                <div className="git-graph-table-header">
                    <span className="col-desc">{$t('git.message')}</span>
                    <span className="col-date">{$t('git.date')}</span>
                    <span className="col-author">{$t('git.author')}</span>
                    <span className="col-hash">{$t('git.hash')}</span>
                </div>
                <div className="git-graph-table-body">
                    {commits.map((commit, index) => {
                        const isSelected = selectedIndices.has(index);
                        return (
                            <CommitRow
                                key={commit.hash + index}
                                commit={commit}
                                index={index}
                                branchHead={branchHead}
                                commitHead={commitHead}
                                isSelected={isSelected}
                                multiSelect={multiSelect}
                                isSelectionFocus={isSelected && multiSelect && focusIndex === index}
                                isFindMatch={findMatchIndex === index}
                                dimOffCurrentBranch={dimOffCurrentBranch}
                                rowHeight={rowHeight}
                                colorIndex={layout.vertexColors[index] ?? 0}
                                vertexColor={getVertexColour(layout.vertexColors, graphConfig.colours, index)}
                                formattedDate={formattedDates[index]}
                                density={density}
                                inlineMeta={inlineMeta}
                                onSelect={onSelect}
                                onHoverCommit={onHoverCommit}
                                onRowContextMenu={onRowContextMenu}
                                onRefContextMenu={onRefContextMenu}
                            />
                        );
                    })}
                </div>
            </div>
        </div>
    );
});
