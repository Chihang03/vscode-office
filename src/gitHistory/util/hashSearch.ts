import type { GitCommitRecord } from '../types/git';

/**
 * A trimmed, lowercased search term matching this pattern may be an abbreviated
 * commit hash, and a full SHA-1 is 40 digits long.
 *
 * The lower bound is 3 rather than the 4 digits `git rev-parse --disambiguate`
 * documents as its minimum: it resolves 3 and 2 digit prefixes just fine in
 * practice, while a single digit returns plainly wrong results (a handful of
 * objects, or none, where a sixteenth of the repository should match). 3 digits
 * keep the fan-out at roughly one object per 4096, a handful even in a large
 * repository; 2 digits would be 16 times that - thousands of commits in a big
 * repository - which is browsing rather than searching, and nobody types two
 * digits of a hash on purpose.
 *
 * The pattern is only a cheap gate deciding whether it is worth asking git to
 * resolve the term: the repository has the final say. Terms that merely look
 * like a hash (`add`, `face`, `deadbeef`, ...) keep their regular message-search
 * results either way, because hash matches are added to those results instead of
 * replacing them.
 */
const HASH_SEARCH_REGEXP = /^[0-9a-f]{3,40}$/;
const FULL_HASH_REGEXP = /^[0-9a-f]{40}$/;

/**
 * Upper bound on the commits a single hash prefix contributes to the results.
 * They are the newest matches, and the view says so when there are more.
 */
export const MAX_HASH_SEARCH_MATCHES = 20;

/**
 * Upper bound on the objects of an ambiguous prefix handed to a single
 * `git log` call, which keeps its command line well clear of the limit Windows
 * puts on it. Objects of any type are counted here, and most of a repository's
 * objects are blobs and trees rather than commits.
 */
export const MAX_HASH_SEARCH_CANDIDATES = 400;

/**
 * Upper bound on the commits whose file list is inspected in file history mode,
 * where each one costs its own git call.
 */
export const MAX_HASH_SEARCH_PATH_CHECKS = 50;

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
