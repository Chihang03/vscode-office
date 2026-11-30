import type { GitExecutor } from './gitExecutor';

export interface BranchPushConfig {
    /** `branch.<branch>.remote` - the branch's current upstream remote, if any. */
    readonly upstreamRemote: string | null;
    /** `branch.<branch>.pushRemote` - per-branch push target, if any. */
    readonly pushRemote: string | null;
    /** `remote.pushdefault` - repository-wide push target, if any. */
    readonly pushDefault: string | null;
}

export const EMPTY_BRANCH_PUSH_CONFIG: BranchPushConfig = {
    upstreamRemote: null,
    pushRemote: null,
    pushDefault: null,
};

async function readConfig(executor: GitExecutor, repo: string, key: string): Promise<string | null> {
    try {
        return await executor.spawn(['config', '--get', key], repo, (stdout) => stdout.trim() || null);
    } catch {
        return null;
    }
}

/** Reads the git config that decides where a branch pushes to. */
export async function readBranchPushConfig(
    executor: GitExecutor,
    repo: string,
    branch: string | null,
): Promise<BranchPushConfig> {
    const [upstreamRemote, pushRemote, pushDefault] = await Promise.all([
        branch ? readConfig(executor, repo, `branch.${branch}.remote`) : Promise.resolve(null),
        branch ? readConfig(executor, repo, `branch.${branch}.pushRemote`) : Promise.resolve(null),
        readConfig(executor, repo, 'remote.pushdefault'),
    ]);
    return { upstreamRemote, pushRemote, pushDefault };
}

/**
 * The remote that should be pre-selected when pushing.
 * Honours the user's own configuration instead of blindly taking the first remote.
 */
export function preferredPushRemote(
    remotes: ReadonlyArray<string>,
    config: BranchPushConfig,
): string | null {
    for (const candidate of [config.pushRemote, config.pushDefault, config.upstreamRemote]) {
        if (candidate && remotes.includes(candidate)) {
            return candidate;
        }
    }
    return null;
}

/**
 * The single remote that may receive `git push -u`, or null when no upstream should be written.
 *
 * A branch that already has an upstream keeps it: pushing (to a mirror remote, for example)
 * must never silently retarget the branch. Only a branch without an upstream gets one, and
 * then only for one remote - never the last one of a multi-remote push.
 */
export function upstreamPushTarget(
    selectedRemotes: ReadonlyArray<string>,
    config: BranchPushConfig,
): string | null {
    if (selectedRemotes.length === 0 || config.upstreamRemote) {
        return null;
    }
    return preferredPushRemote(selectedRemotes, config) ?? selectedRemotes[0];
}
