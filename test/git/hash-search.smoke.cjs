// Exercises hash search against this repository with a real `git` process:
// proves the search term actually resolves through the object database and that
// the commit it names is merged into the (message-only) `--grep` results.
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const { build } = require('esbuild');

const repo = path.resolve(__dirname, '../..');

async function loadCommitService() {
    const output = await build({
        entryPoints: [path.resolve(repo, 'src/gitHistory/service/commitService.ts')],
        bundle: true, format: 'cjs', platform: 'node', write: false,
        external: ['iconv-lite'],
        alias: { '@/common/global': path.resolve(__dirname, 'support/global-shim.cjs') },
    });
    const context = { module: { exports: {} }, exports: {}, require, console, process, Buffer };
    vm.runInNewContext(output.outputFiles[0].text, context);
    return context.module.exports;
}

async function loadGitExecutor() {
    const output = await build({
        entryPoints: [path.resolve(repo, 'src/gitHistory/service/gitExecutor.ts')],
        bundle: true, format: 'cjs', platform: 'node', write: false,
        external: ['iconv-lite'],
        alias: { '@/common/global': path.resolve(__dirname, 'support/global-shim.cjs') },
    });
    const context = { module: { exports: {} }, exports: {}, require, console, process, Buffer };
    vm.runInNewContext(output.outputFiles[0].text, context);
    return context.module.exports;
}

const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();

const request = (over = {}) => ({
    repo,
    branches: null,
    maxCommits: 3,
    showTags: true,
    showRemoteBranches: false,
    includeCommitsMentionedByReflogs: false,
    onlyFollowFirstParent: false,
    commitOrdering: 'date',
    remotes: [],
    hideRemotes: [],
    stashes: [],
    ...over,
});

async function main() {
    const { CommitService } = await loadCommitService();
    const { GitExecutor } = await loadGitExecutor();
    const service = new CommitService(new GitExecutor({ path: 'git', version: git('--version') }));

    // An old commit, far outside the 3 commit window the request asks for.
    const hashes = git('log', '--format=%H', '--max-count=40').split('\n');
    assert.ok(hashes.length > 10, 'this smoke test needs a repository with some history');
    const target = hashes[hashes.length - 1];
    const subject = git('log', '-1', '--format=%s', target);

    const terms = [
        target,
        target.slice(0, 10), target.slice(0, 8), target.slice(0, 7),
        // short prefixes are usually ambiguous, which exercises --disambiguate
        target.slice(0, 4), target.slice(0, 3),
        target.slice(0, 7).toUpperCase(),
    ];
    for (const term of terms) {
        const data = await service.getCommits(request({ searchValue: term }));
        assert.equal(data.error, null, `search for ${term} failed: ${data.error}`);
        const found = data.commits.find((commit) => commit.hash === target);
        assert.ok(found, `search for ${term} did not find ${target}`);
        assert.equal(found.message, subject);
        const siblings = git('rev-list', '--all').split('\n').filter((h) => h.startsWith(term.toLowerCase())).length;
        console.log(`ok  ${term.padEnd(40)} -> ${target.slice(0, 8)} (${siblings} commit(s) share this prefix)`);
    }

    // The truncation flag reaches the view, and says nothing was cut here.
    const flagged = await service.getCommits(request({ searchValue: target.slice(0, 3) }));
    assert.equal(flagged.error, null);
    assert.equal(flagged.hashMatchesTruncated, false);
    console.log('ok  the truncation flag is reported and false for a small prefix match');

    // Two digits are below the floor: no hash lookup, message search only.
    const twoDigits = await service.getCommits(request({ searchValue: target.slice(0, 2) }));
    assert.equal(twoDigits.error, null);
    assert.ok(
        !twoDigits.commits.some((commit) => commit.hash === target),
        'a two digit term must not be resolved as a hash'
    );
    console.log('ok  a two digit term is left to the message search');

    // A term that cannot name an object falls back to the message search alone.
    const plain = await service.getCommits(request({ searchValue: 'zzz-no-such-commit-zzz' }));
    assert.equal(plain.error, null);
    assert.equal(plain.commits.length, 0);
    console.log('ok  a term that names nothing returns no results');

    // A hex-looking term still returns its message matches.
    const wordSubject = git('log', '--format=%s', '--max-count=200', '--grep=add').split('\n').filter(Boolean);
    if (wordSubject.length > 0) {
        const hexWord = await service.getCommits(request({ searchValue: 'add', maxCommits: 50 }));
        assert.equal(hexWord.error, null);
        assert.ok(hexWord.commits.length > 0, '"add" should still match commit messages');
        console.log(`ok  "add" keeps its ${hexWord.commits.length} message matches`);
    }

    // File history mode only accepts a hash match that touches the tracked file.
    const fileCommit = git('log', '-1', '--format=%H', '--', 'changelog.md');
    const inFile = await service.getCommits(request({ searchValue: fileCommit.slice(0, 8), relPath: 'changelog.md' }));
    assert.equal(inFile.error, null);
    assert.ok(inFile.commits.some((commit) => commit.hash === fileCommit), 'hash match should appear in its own file history');
    console.log('ok  file history keeps a hash match that touches the file');

    // ... and drops one that does not.
    const untouched = git('log', '--format=%H', '--max-count=40', '--', 'changelog.md')
        .split('\n')
        .find((hash) => git(
            'diff-tree', '--no-commit-id', '--name-only', '-r',
            '-m', '--first-parent', '--root', hash, '--', 'LICENSE'
        ) === '');
    if (untouched) {
        const outside = await service.getCommits(request({ searchValue: untouched.slice(0, 8), relPath: 'LICENSE' }));
        assert.equal(outside.error, null);
        assert.ok(
            !outside.commits.some((commit) => commit.hash === untouched),
            'a hash match that does not touch the file must stay out of its history'
        );
        console.log('ok  file history drops a hash match that does not touch the file');
    }

    console.log('\nall hash search smoke checks passed');
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
