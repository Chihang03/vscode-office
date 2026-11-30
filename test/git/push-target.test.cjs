const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const { build } = require('esbuild');

async function load() {
    const output = await build({
        entryPoints: [path.resolve(__dirname, '../../src/gitHistory/service/pushTarget.ts')],
        bundle: true, format: 'cjs', platform: 'node', write: false,
    });
    const context = { module: { exports: {} }, exports: {}, require, console };
    vm.runInNewContext(output.outputFiles[0].text, context);
    return context.module.exports;
}

const config = (over = {}) => ({ upstreamRemote: null, pushRemote: null, pushDefault: null, ...over });

test('a branch that already has an upstream never gets -u again', async () => {
    const { upstreamPushTarget } = await load();
    assert.equal(upstreamPushTarget(['department', 'origin'], config({ upstreamRemote: 'origin' })), null);
    assert.equal(upstreamPushTarget(['origin'], config({ upstreamRemote: 'department' })), null);
});

test('a branch without upstream gets it on the configured push target, not the last remote', async () => {
    const { upstreamPushTarget } = await load();
    assert.equal(upstreamPushTarget(['department', 'origin'], config({ pushDefault: 'department' })), 'department');
    assert.equal(upstreamPushTarget(['department', 'origin'], config({ pushRemote: 'origin' })), 'origin');
    assert.equal(upstreamPushTarget(['department', 'origin'], config()), 'department');
    assert.equal(upstreamPushTarget([], config()), null);
});

test('push target falls back to the first selected remote when the configured one is not pushed', async () => {
    const { upstreamPushTarget } = await load();
    assert.equal(upstreamPushTarget(['origin'], config({ pushDefault: 'department' })), 'origin');
});

test('preferred remote prefers pushRemote, then pushdefault, then the upstream', async () => {
    const { preferredPushRemote } = await load();
    const remotes = ['department', 'origin'];
    assert.equal(preferredPushRemote(remotes, config({ pushRemote: 'origin', pushDefault: 'department', upstreamRemote: 'department' })), 'origin');
    assert.equal(preferredPushRemote(remotes, config({ pushDefault: 'department', upstreamRemote: 'origin' })), 'department');
    assert.equal(preferredPushRemote(remotes, config({ upstreamRemote: 'origin' })), 'origin');
    assert.equal(preferredPushRemote(remotes, config()), null);
    assert.equal(preferredPushRemote(remotes, config({ pushDefault: 'gone' })), null);
});

test('config reader maps git config keys and tolerates unset values', async () => {
    const { readBranchPushConfig } = await load();
    const asked = [];
    const executor = {
        spawn: async (args, repo, map) => {
            asked.push(args.join(' '));
            if (args[2] === 'branch.main.remote') return map('department\n');
            if (args[2] === 'remote.pushdefault') return map('department\n');
            throw new Error('exit code 1');
        },
    };
    assert.deepEqual({ ...await readBranchPushConfig(executor, '/repo', 'main') }, {
        upstreamRemote: 'department', pushRemote: null, pushDefault: 'department',
    });
    assert.ok(asked.includes('config --get branch.main.pushRemote'));

    const detached = await readBranchPushConfig(executor, '/repo', null);
    assert.deepEqual({ ...detached }, { upstreamRemote: null, pushRemote: null, pushDefault: 'department' });
});
