const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const { build } = require('esbuild');

async function loadViewDensity() {
    const output = await build({
        entryPoints: [path.resolve(__dirname, '../../src/react/view/gitHistory/util/viewDensity.ts')],
        bundle: true, format: 'cjs', platform: 'node', write: false,
    });
    const context = { module: { exports: {} }, exports: {}, require, console };
    vm.runInNewContext(output.outputFiles[0].text, context);
    return context.module.exports;
}

test('density follows the measured width of the view, not the host', async () => {
    const { densityForWidth } = await loadViewDensity();
    assert.equal(densityForWidth(1400), 'wide');
    assert.equal(densityForWidth(900), 'wide');
    assert.equal(densityForWidth(899), 'medium');
    assert.equal(densityForWidth(700), 'medium');
    assert.equal(densityForWidth(699), 'narrow');
    assert.equal(densityForWidth(480), 'narrow');
    // a 300px source control sidebar
    assert.equal(densityForWidth(300), 'compact');
    assert.equal(densityForWidth(0), 'compact');
});

test('a graph that fits its budget keeps the configured lane spacing', async () => {
    const { laneSpacingForBudget, GRAPH_WIDTH_BUDGET } = await loadViewDensity();
    // 3 lanes at 16px: 2*8 + 2*16 = 48px, well inside every budget
    assert.equal(laneSpacingForBudget(48, 16, 8, GRAPH_WIDTH_BUDGET.compact), 16);
    assert.equal(laneSpacingForBudget(4000, 16, 8, GRAPH_WIDTH_BUDGET.wide), 16);
});

test('a wide graph is squeezed to fit the budget instead of being clipped', async () => {
    const { laneSpacingForBudget } = await loadViewDensity();
    // 12 lanes at 16px = 208px, budgeted down to 104px for a sidebar
    const spacing = laneSpacingForBudget(16 + 12 * 16, 16, 8, 104);
    assert.ok(spacing < 16, `expected squeezed spacing, got ${spacing}`);
    const lanes = 12;
    assert.ok(2 * 8 + lanes * spacing <= 104, 'squeezed graph must fit the budget');
});

test('lanes are never squeezed past the minimum spacing', async () => {
    const { laneSpacingForBudget, MIN_LANE_SPACING } = await loadViewDensity();
    // 40 lanes cannot fit 104px at any readable spacing
    const spacing = laneSpacingForBudget(16 + 40 * 16, 16, 8, 104);
    assert.equal(spacing, MIN_LANE_SPACING);
});

test('an already minimal spacing is left alone', async () => {
    const { laneSpacingForBudget, MIN_LANE_SPACING } = await loadViewDensity();
    assert.equal(laneSpacingForBudget(2000, MIN_LANE_SPACING, 8, 104), MIN_LANE_SPACING);
});
