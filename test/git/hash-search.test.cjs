const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const { build } = require('esbuild');

async function load(relativePath) {
    const output = await build({
        entryPoints: [path.resolve(__dirname, '../..', relativePath)],
        bundle: true, format: 'cjs', platform: 'node', write: false,
    });
    const context = { module: { exports: {} }, exports: {}, require, console };
    vm.runInNewContext(output.outputFiles[0].text, context);
    return context.module.exports;
}

const loadHashSearch = () => load('src/gitHistory/util/hashSearch.ts');
const loadFindCommits = () => load('src/react/view/gitHistory/util/findCommits.ts');

const FULL = 'a26f28acb1f8959d4d96d578d4b2f305442d47b5';

const commit = (hash, date, message = 'msg') => ({
    hash, parents: [], author: 'A', email: 'a@example.com', date, message,
});

test('a term is treated as a possible hash only when git could resolve it', async () => {
    const { normalizeHashQuery } = await loadHashSearch();
    assert.equal(normalizeHashQuery('A26F28A'), 'a26f28a');
    assert.equal(normalizeHashQuery('  a26f28a  '), 'a26f28a');
    assert.equal(normalizeHashQuery(FULL), FULL);
    assert.equal(normalizeHashQuery('face'), 'face');
    // three digits are enough: git resolves them, and the fan-out stays small
    assert.equal(normalizeHashQuery('abc'), 'abc');
    assert.equal(normalizeHashQuery('ADD'), 'add');
    // two digits match a sixteenth of the repository, one digit git gets wrong
    assert.equal(normalizeHashQuery('ab'), null);
    assert.equal(normalizeHashQuery('a'), null);
    // not hex, too long, or not a single token
    assert.equal(normalizeHashQuery('fix: add'), null);
    assert.equal(normalizeHashQuery('a26f28g'), null);
    assert.equal(normalizeHashQuery(FULL + '0'), null);
    assert.equal(normalizeHashQuery(''), null);
});

test('only a 40 digit hex string counts as a full hash', async () => {
    const { isFullHash } = await loadHashSearch();
    assert.equal(isFullHash(FULL), true);
    assert.equal(isFullHash(FULL.slice(0, 39)), false);
    assert.equal(isFullHash(FULL.toUpperCase()), false);
});

test('hash matches are merged into message matches by commit date', async () => {
    const { mergeHashSearchMatches } = await loadHashSearch();
    const grep = [commit('c3', 300), commit('c1', 100)];
    const merged = mergeHashSearchMatches(grep, [commit('c2', 200)], 10, new Set(['c2']));
    assert.deepEqual(merged.map((c) => c.hash), ['c3', 'c2', 'c1']);
});

test('a hash match already found by the message search is not duplicated', async () => {
    const { mergeHashSearchMatches } = await loadHashSearch();
    const grep = [commit('c3', 300), commit('c1', 100)];
    const merged = mergeHashSearchMatches(grep, [commit('c1', 100)], 10, new Set(['c1']));
    assert.deepEqual(merged.map((c) => c.hash), ['c3', 'c1']);
});

test('the oldest hash match survives truncation while message matches are cut', async () => {
    const { mergeHashSearchMatches } = await loadHashSearch();
    const grep = [commit('c9', 900), commit('c8', 800), commit('c7', 700)];
    const merged = mergeHashSearchMatches(grep, [commit('old', 1)], 3, new Set(['old']));
    assert.deepEqual(merged.map((c) => c.hash), ['c9', 'c8', 'old']);
});

test('without hash matches the message results pass through untouched', async () => {
    const { mergeHashSearchMatches } = await loadHashSearch();
    const grep = [commit('c2', 200), commit('c1', 100)];
    assert.deepEqual(
        mergeHashSearchMatches(grep, [], 1, new Set()).map((c) => c.hash),
        ['c2', 'c1']
    );
});

const findCommit = (hash, message = 'msg', author = 'A') => ({
    hash, message, author, heads: [], tags: [], remotes: [],
});

test('find matches a hash abbreviated to any length, in either case', async () => {
    const { findCommitMatches } = await loadFindCommits();
    const commits = [findCommit(FULL), findCommit('b'.repeat(40))];
    for (const query of [FULL.slice(0, 4), FULL.slice(0, 7), FULL.slice(0, 8), FULL.slice(0, 10), FULL]) {
        assert.deepEqual(Array.from(findCommitMatches(commits, query, false).indices), [0], query);
    }
    assert.deepEqual(Array.from(findCommitMatches(commits, FULL.slice(0, 8).toUpperCase(), false).indices), [0]);
    // a case sensitive search still matches the lowercase hash git reports
    assert.deepEqual(Array.from(findCommitMatches(commits, FULL.slice(0, 8), true).indices), [0]);
});

test('find still matches messages that happen to look like a hash', async () => {
    const { findCommitMatches } = await loadFindCommits();
    const commits = [findCommit('ace' + '0'.repeat(37)), findCommit('b'.repeat(40), 'fix: add face detection')];
    assert.deepEqual(Array.from(findCommitMatches(commits, 'ace', false).indices), [0, 1]);
});
