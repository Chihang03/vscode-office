const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const { build } = require('esbuild');

const repo = path.resolve(__dirname, '../..');
const git = (...args) => execFileSync('git', ['-c', 'i18n.logOutputEncoding=utf-8', '-c', 'core.quotepath=false', ...args], {
    cwd: repo,
    encoding: 'utf8',
}).trim();

async function loadModule(entryRelPath) {
    const output = await build({
        entryPoints: [path.resolve(repo, entryRelPath)],
        bundle: true,
        format: 'cjs',
        platform: 'node',
        write: false,
        external: ['iconv-lite'],
        alias: { '@/common/global': path.resolve(__dirname, 'support/global-shim.cjs') },
    });
    const context = { module: { exports: {} }, exports: {}, require, console, process, Buffer };
    vm.runInNewContext(output.outputFiles[0].text, context);
    return context.module.exports;
}

test('single-process getCommitDetails returns accurate metadata and files for normal, merge, rename, and root commits', async () => {
    const { CommitService } = await loadModule('src/gitHistory/service/commitService.ts');
    const { GitExecutor } = await loadModule('src/gitHistory/service/gitExecutor.ts');

    const executor = new GitExecutor({ path: 'git', version: git('--version') });
    let spawnCount = 0;
    const origSpawn = executor.spawn.bind(executor);
    executor.spawn = (...args) => {
        spawnCount++;
        return origSpawn(...args);
    };

    const service = new CommitService(executor);
    const head = git('rev-parse', 'HEAD');
    const merge = git('log', '--merges', '-n1', '--format=%H');
    const root = git('rev-list', '--max-parents=0', 'HEAD').split('\n')[0];
    const rename = git('log', '--diff-filter=R', '-n1', '--format=%H');

    for (const hash of [head, merge, root, rename].filter(Boolean)) {
        const before = spawnCount;
        const result = await service.getCommitDetails(repo, hash, hash !== root, null);
        assert.equal(result.error, null, `expected no error for ${hash}`);
        assert.ok(result.commitDetails, `expected details for ${hash}`);
        assert.equal(result.commitDetails.hash, hash);
        assert.equal(spawnCount - before, 1, `expected exactly 1 git spawn for ${hash}`);
        assert.ok(result.commitDetails.fileChanges.length > 0, `expected fileChanges for ${hash}`);
    }

    if (rename) {
        const cached = await service.getCommitDetails(repo, rename, true, null);
        const renamedChange = cached.commitDetails.fileChanges.find((c) => c.type === 'R');
        assert.ok(renamedChange, 'expected rename change in rename commit');
        assert.notEqual(renamedChange.oldFilePath, renamedChange.newFilePath);
    }
});

test('getCommitDetails serves cached immutable commits in 0 git spawns and deduplicates concurrent calls', async () => {
    const { CommitService } = await loadModule('src/gitHistory/service/commitService.ts');
    const { GitExecutor } = await loadModule('src/gitHistory/service/gitExecutor.ts');

    const executor = new GitExecutor({ path: 'git', version: git('--version') });
    let spawnCount = 0;
    const origSpawn = executor.spawn.bind(executor);
    executor.spawn = (...args) => {
        spawnCount++;
        return origSpawn(...args);
    };

    const service = new CommitService(executor);
    const head = git('rev-parse', 'HEAD');

    // Concurrent prefetch + click should share 1 git spawn.
    const [first, second] = await Promise.all([
        service.getCommitDetails(repo, head, true, null),
        service.getCommitDetails(repo, head, true, null),
    ]);
    assert.equal(spawnCount, 1);
    assert.equal(first.error, null);
    assert.equal(second.error, null);
    assert.deepEqual(first.commitDetails, second.commitDetails);

    // Subsequent click hits LRU cache with 0 git spawns and sub-millisecond latency.
    const t0 = performance.now();
    const third = await service.getCommitDetails(repo, head, true, null);
    const elapsedMs = performance.now() - t0;
    assert.equal(spawnCount, 1);
    assert.deepEqual(third.commitDetails, first.commitDetails);
    assert.ok(elapsedMs < 5, `expected cache hit <5ms, got ${elapsedMs}ms`);
});

test('parseCombinedCommitDetails handles binary files, renames, and empty diffs', async () => {
    const { parseCombinedCommitDetails } = await loadModule('src/gitHistory/service/commitService.ts');
    const sep = '---GIT_LOG_SEPARATOR---';
    const end = '\x1e---GIT_COMMIT_DETAILS_END---\x1e';
    const header = [
        'abc1234', 'parent1', 'Alice', 'alice@example.com', '1700000000',
        'Alice', 'alice@example.com', '1700000000', 'N', '', '', 'Subject\n\nBody line',
    ].join(sep);

    const empty = parseCombinedCommitDetails(`${header}${end}\n`);
    assert.equal(empty.hash, 'abc1234');
    assert.equal(empty.body, 'Subject\n\nBody line');
    assert.equal(empty.fileChanges.length, 0);

    const mixed = parseCombinedCommitDetails(
        `${header}${end}\n\n` +
        `:100644 100644 111 222 M\tsrc/app.ts\n` +
        `:000000 100644 000 333 A\tassets/logo.png\n` +
        `:100644 100644 444 444 R100\tsrc/old/a.ts\tsrc/new/a.ts\n` +
        `12\t3\tsrc/app.ts\n` +
        `-\t-\tassets/logo.png\n` +
        `0\t0\tsrc/{old => new}/a.ts\n`,
    );
    const changes = JSON.parse(JSON.stringify(mixed.fileChanges));
    assert.equal(changes.length, 3);
    assert.deepEqual(changes[0], {
        oldFilePath: 'src/app.ts', newFilePath: 'src/app.ts', type: 'M', additions: 12, deletions: 3,
    });
    assert.deepEqual(changes[1], {
        oldFilePath: 'assets/logo.png', newFilePath: 'assets/logo.png', type: 'A', additions: null, deletions: null,
    });
    assert.deepEqual(changes[2], {
        oldFilePath: 'src/old/a.ts', newFilePath: 'src/new/a.ts', type: 'R', additions: 0, deletions: 0,
    });
});
