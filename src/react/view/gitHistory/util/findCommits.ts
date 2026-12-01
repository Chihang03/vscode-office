import type { GitCommit } from '../types';

export interface FindCommitMatchesResult {
    indices: number[];
    error: string | null;
}

export function findCommitMatches(
    commits: GitCommit[],
    text: string,
    caseSensitive: boolean,
    useRegex = false,
): FindCommitMatchesResult {
    const query = text.trim();
    if (!query) {
        return { indices: [], error: null };
    }

    const flags = caseSensitive ? 'u' : 'ui';
    let pattern: RegExp;
    try {
        const source = useRegex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        pattern = new RegExp(source, flags);
    } catch (e) {
        const message = e instanceof Error ? e.message : 'Invalid regular expression';
        return { indices: [], error: message };
    }

    // Plain text that could be an abbreviated hash matches any commit whose hash
    // starts with it, whatever length was pasted: the UI shows 7, 8 and 10 digit
    // abbreviations in different places.
    const hashPrefix = !useRegex && /^[0-9a-fA-F]{1,40}$/.test(query)
        ? query.toLowerCase()
        : null;

    const indices: number[] = [];
    for (let i = 0; i < commits.length; i++) {
        const commit = commits[i];
        if (commit.hash !== '*' && (
            pattern.test(commit.message)
            || pattern.test(commit.author)
            || pattern.test(commit.hash)
            || (hashPrefix !== null && commit.hash.toLowerCase().startsWith(hashPrefix))
        )) {
            indices.push(i);
            continue;
        }
        let matched = false;
        for (const head of commit.heads) {
            if (pattern.test(head)) {
                matched = true;
                break;
            }
        }
        if (!matched) {
            for (const tag of commit.tags) {
                if (pattern.test(tag.name)) {
                    matched = true;
                    break;
                }
            }
        }
        if (!matched) {
            for (const remote of commit.remotes) {
                if (pattern.test(remote.name)) {
                    matched = true;
                    break;
                }
            }
        }
        if (matched) {
            indices.push(i);
        }
    }
    return { indices, error: null };
}
