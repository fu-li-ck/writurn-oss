import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { COLLECTION_TYPE, PAGE_LAYOUT, THEME, groupByField, pluginRegistry } from '../public/plugin-platform.js';
import { renderPageLayout, resolvePageLayout } from '../public/page-layout.js';
import { manifest } from '../src/manifest.mjs';
import { reviewPlugin } from '../src/plugin-review.mjs';

const example = name => JSON.parse(readFileSync(new URL(`../examples/${name}.json`, import.meta.url), 'utf8'));
const installed = (entry, enabled = true) => ({ ...manifest(entry), enabled });
const view = example('shared-ranking');
const types = example('rankable-collections');
const legacy = example('trail-journal');

test('one view binds independently to matching types and their own option order', () => {
  const ranking = installed(view);
  const exhibit = installed({ ...types, id: 'curator', contributes: [types.contributes[0]] });
  const walk = installed({ ...types, id: 'hiker', contributes: [types.contributes[1]] });
  assert.equal(pluginRegistry([ranking]).waitingViews.length, 1);
  for (const packages of [[ranking, exhibit, walk], [exhibit, walk, ranking]]) {
    const registry = pluginRegistry(packages);
    assert.deepEqual(registry.groupedViews.map(binding => [binding.type, binding.field.id, binding.field.options[0].name]),
      [['curator/exhibit', 'tier', '值得再看'], ['hiker/walk', 'rating', '夯']]);
  }
  assert.equal(pluginRegistry([ranking, { ...exhibit, enabled: false }, walk]).groupedViews.length, 1);
});

test('legacy type, theme and grouped view survive the registry upgrade', () => {
  const entry = installed(legacy);
  const active = pluginRegistry([entry]);
  assert.equal(active.groupedViews[0].key, 'trail-journal/tier-list');
  assert.equal(active.get(THEME, 'trail-journal/clay').colors.accent, '#844D38');
  const disabled = pluginRegistry([{ ...entry, enabled: false }]);
  assert.equal(disabled.get(THEME, 'trail-journal/clay'), undefined);
  assert.equal(disabled.get(COLLECTION_TYPE, 'trail-journal/walk', true).name, '户外');
  const item = { fields: { tier: 'historic' } };
  assert.deepEqual(groupByField([item], active.groupedViews[0].field).at(-1).items, [item]);
});

test('source-neutral preflight reports working bindings, role mismatches and contract pointers', () => {
  const external = { ...types, id: 'third-party' };
  const report = reviewPlugin(view, [legacy, external], []);
  assert.equal(report.compatible, true);
  assert.deepEqual(report.bindings.map(binding => [binding.type, binding.comparisonOnly]),
    [['third-party/exhibit', true], ['third-party/walk', true]]);
  assert.ok(report.diagnostics.some(issue => issue.code === 'role-mismatch' && issue.path === '/draft/contributes/0/requires/role'));
  const invalid = structuredClone(view);
  invalid.contributes[0].contract = 'collection.grouped-view@8';
  const bad = reviewPlugin(invalid, [], []);
  assert.equal(bad.compatible, false);
  assert.equal(bad.diagnostics[0].path, '/draft/contributes/0/contract');
  const conflict = reviewPlugin(view, [external, { ...external, name: '同 ID 的另一份清单' }], []);
  assert.ok(conflict.diagnostics.some(issue => issue.code === 'reference-id-conflict' && issue.path === '/references/1/id'));
});

test('in-place edits keep used values and surface changes to active view bindings', () => {
  const current = installed(types);
  const setup = [current, installed(view)];
  const rows = [{ type: `${types.id}/exhibit`, fields: '{"tier":"excellent"}' }];
  const bad = structuredClone(types);
  bad.contributes[0].fields[0].options.shift();
  assert.equal(reviewPlugin(bad, [], setup, current, rows).compatible, false);
  const good = structuredClone(types);
  good.contributes[0].fields[0].name = '分级';
  assert.equal(reviewPlugin(good, [], setup, current, rows).compatible, true);
  delete good.contributes[0].fields[0].role;
  const moved = reviewPlugin(good, [], setup, current, rows);
  assert.equal(moved.compatible, true);
  assert.equal(moved.diagnostics[0].code, 'binding-removed');
});

test('page layout binds to declared provider fields and preserves fallback priority', () => {
  const type = 'third-party/exhibit';
  const provider = { ...types, id: type.split('/')[0] };
  const layout = {
    contract: PAGE_LAYOUT, id: 'target', name: '测试布局', target: { surface: 'library', type },
    tree: { kind: 'repeat', source: 'items', columns: 1, item: { kind: 'text', bind: 'field:tier', fallback: '空白' } },
  };
  const layoutOnly = { manifestVersion: 2, id: 'page-test', name: '页面自定义', version: '1.0.0', contributes: [layout] };
  const report = reviewPlugin(layoutOnly, [provider], []);
  assert.equal(report.compatible, true);
  assert.equal(report.diagnostics[0].path, '/draft/contributes/0/target/type');
  assert.deepEqual(report.bindings[0], { provider: 'page-test/target', type, layout: 'library', comparisonOnly: true });
  const incompatible = structuredClone(provider);
  incompatible.contributes[0].fields[0].id = 'different-id';
  const field = reviewPlugin(layoutOnly, [incompatible], []);
  assert.equal(field.bindings.length, 0);
  assert.equal(field.diagnostics[0].path, '/draft/contributes/0/tree/item/bind');

  const generic = { ...layout, id: 'generic', target: { surface: 'library' }, tree: { kind: 'slot', source: 'items' } };
  const design = installed({ ...layoutOnly, contributes: [layout, generic] });
  const external = installed(provider);
  const active = pluginRegistry([design, external]);
  const scope = `library:${type}`;
  const prefs = { [scope]: 'page-test/target', library: 'page-test/generic' };
  assert.equal(resolvePageLayout(active, prefs, scope).layout.key, 'page-test/target');
  assert.equal(resolvePageLayout(active, { ...prefs, [scope]: '' }, scope).layout, undefined);
  assert.equal(resolvePageLayout(active, prefs, 'library:other/type').layout.key, 'page-test/generic');
  const disabled = pluginRegistry([design, { ...external, enabled: false }]);
  assert.equal(resolvePageLayout(disabled, prefs, scope).layout.key, 'page-test/generic');
  assert.equal(resolvePageLayout(disabled, prefs, scope).unavailable, 'page-test/target');
  const impact = reviewPlugin(incompatible, [], [design, external], external);
  assert.ok(impact.diagnostics.some(issue => issue.code === 'binding-removed'));
});

test('page layout validates schema, keeps essential slots and renders bound text with host control', () => {
  const layout = {
    contract: PAGE_LAYOUT, id: 'page', name: '页面', target: { surface: 'people' },
    tree: { kind: 'canvas', boxes: [
      { x: 0, y: 0, width: 40, height: 100, node: { kind: 'slot', source: 'friends' } },
      { x: 40, y: 0, width: 60, height: 100, node: { kind: 'repeat', source: 'shares', item: { kind: 'text', bind: 'title' } } },
    ] },
  };
  const plugin = { manifestVersion: 2, id: 'layout-test', name: '布局测试', version: '1.0.0', contributes: [layout] };
  const missing = structuredClone(plugin);
  missing.contributes[0].tree.boxes.pop();
  const absent = reviewPlugin(missing, [], []);
  assert.equal(absent.compatible, false);
  assert.equal(absent.diagnostics[0].path, '/draft/contributes/0/tree');
  const bad = structuredClone(plugin);
  bad.contributes[0].tree.boxes[1].node.item.style = { position: 'fixed' };
  assert.equal(reviewPlugin(bad, [], []).diagnostics[0].path, '/draft/contributes/0/tree/boxes/1/node/item/style/position');
  bad.contributes[0].assets = { image: 'https://example.org/image' };
  assert.equal(reviewPlugin(bad, [], []).diagnostics[0].path, '/draft/contributes/0/assets/image');
  const rendered = renderPageLayout(pluginRegistry([installed(plugin)]).get(PAGE_LAYOUT, 'layout-test/page'), {
    friends: { slot: () => '<p>好友占位</p>' },
    shares: { empty: '<p>空白</p>', batches: [{ name: '第一组', rows: [{ title: '<b>原文</b>' }] }],
      values: row => row, wrap: (_, html) => `<article>${html}<button>宿主操作</button></article>` },
  });
  assert.match(rendered, /布局|layout-canvas/);
  assert.match(rendered, /第一组/);
  assert.match(rendered, /&lt;b&gt;原文&lt;\/b&gt;/);
  assert.match(rendered, /<button>宿主操作<\/button>/);
  assert.doesNotMatch(rendered, /<b>原文/);
});
