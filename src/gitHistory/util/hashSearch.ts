import type { GitCommitRecord } from '../types/git';

/**
 * A trimmed, lowercased search term matching this pattern may be an abbreviated
 * commit hash. Git itself requires at least 4 hexadecimal digits to resolve an
 * object name, and a full SHA-1 is 40 digits long.
 *
 * The pattern is only a cheap gate deciding whether it is worth asking git to
 * resolve the term: the repository has the final say. Terms that merely look
 * like a hash (`add`, `face`, `deadbeef`, ...) keep their regular message-search
 * results either way, because hash matches are added to those results instead of
 * replacing them.
 */
const HASH_SEARCH_REGEXP = /^[0-9a-f]{4,40}$/;
const FULL_HASH_REGEXP = /^[0-9a-f]{40}$/;

/** Upper bound on ambiguous short-prefix candidates resolved per search. */
export const MAX_HASH_SEARCH_MATCHES = 20;

/**
 * Normalize a search term for hash lookup, or return null when it cannot name a
 * commit object and only a message search makes sense.
 */
export function normalizeHashQuery(searchValue: string): string | null {
    const query = searchValue.trim().toLowerCase();
    return HASH_SEARCH_REGEXP.test(query) ? query : null;
}

export function isFullHash(value: string): boolean {
    return FULL_HASH_REGEXP.test(value);
}

/**
 * Merge commits found by hash into the message-search results, keeping the
 * existing order and inserting each hash match at its position by commit date.
 *
 * Hash matches always survive truncation: they are the exact hit the user asked
 * for, while message matches beyond the limit can still be reached by loading
 * more commits.
 */
export function mergeHashSearchMatches(
    commits: ReadonlyArray<GitCommitRecord>,
    hashCommits: ReadonlyArray<GitCommitRecord>,
    limit: number,
    hashes: ReadonlySet<string>,
): GitCommitRecord[] {
    const merged = commits.slice();
    if (hashCommits.length === 0) return merged;

    const seen = new Set(merged.map((commit) => commit.hash));
    for (const commit of hashCommits) {
        if (seen.has(commit.hash)) continue;
        seen.add(commit.hash);
        let index = merged.findIndex((existing) => existing.date < commit.date);
        if (index < 0) index = merged.length;
        merged.splice(index, 0, commit);
    }
    if (merged.length <= limit) return merged;

    const matchCount = merged.filter((commit) => hashes.has(commit.hash)).length;
    const remaining = Math.max(0, limit - matchCount);
    const kept = new Set(
        merged.filter((commit) => !hashes.has(commit.hash))
            .slice(0, remaining)
            .map((commit) => commit.hash)
    );
    return merged.filter((commit) => hashes.has(commit.hash) || kept.has(commit.hash));
}
