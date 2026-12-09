import test from 'node:test';
import assert from 'node:assert/strict';
import { manifest } from '../src/manifest.mjs';
import { pluginRegistry } from '../public/plugin-platform.js';
import { themeColors, themeStyle, DEFAULT_THEME_STYLE, shelfSettings } from '../public/preferences.js';
import { presentationBatches, readingTab } from '../public/collection-presentation.js';

test('presentation groups retain filtered editions, overlapping memberships and ungrouped items', () => {
  const visible = [{ id: 'primary', category: '书籍' }, { id: 'unassigned', category: '书籍' }];
  const groups = [
    { id: 'a', name: '2026', members: ['other-edition', 'primary', 'filtered-out'] },
    { id: 'b', name: '重读', members: ['other-edition'] },
    { id: 'empty', name: '空组', members: ['filtered-out'] },
  ];
  const result = presentationBatches(visible, { groups, editions: [{ members: ['primary', 'other-edition'] }] });
  assert.deepEqual(result.map(group => [group.name, group.rows.map(item => item.id)]),
    [['2026', ['primary']], ['重读', ['primary']], ['未分组', ['unassigned']]]);
  const explicit = [{ name: '自定义级别', rows: visible }];
  assert.deepEqual(presentationBatches(visible, { groups, batches: explicit }), explicit);
  assert.deepEqual(presentationBatches([], { groups }), []);
});

test('third-party types and existing shelf preferences use the shared presentations', () => {
  const items = [{ id: 'walk', category: '散步' }, { id: 'show', category: '展览' }];
  assert.deepEqual(presentationBatches(items).map(group => group.name), ['散步', '展览']);
  assert.equal(shelfSettings({}, 'all').layout, 'editorial');
  assert.equal(shelfSettings({ all: { layout: 'retired-view' } }, 'all').layout, 'editorial');
  assert.equal(shelfSettings({ all: { layout: 'list' } }, 'type:custom/walk').layout, 'list');
  assert.equal(shelfSettings({ all: { layout: 'editorial' }, 'type:custom/walk': { layout: 'poster' } }, 'type:custom/walk').layout, 'poster');
  assert.deepEqual(['review', 'underline', 'thought', 'annotation', undefined].map(writingKind => readingTab({ writingKind })),
    ['info', 'underlines', 'excerpts', 'excerpts', 'excerpts']);
});

test('visual preferences inherit per property without inheriting filters or plugin-owned metadata', () => {
  const views = { all: { density: 'compact', columns: '4', frame: 'portrait', titleSize: 'large', group: 'category' },
    'type:music/album': { frame: 'square' } };
  const local = shelfSettings(views, 'type:music/album');
  assert.deepEqual([local.density, local.columns, local.frame, local.titleSize, local.group], ['compact', '4', 'square', 'large', '']);
  assert.equal(shelfSettings({ all: { frame: 'obsolete' } }, 'all').frame, 'auto');
});

test('optional theme tokens and typography round-trip without breaking legacy or disabled themes', () => {
  const theme = { contract: 'appearance.theme@1', id: 'ink', name: '墨', colors: { accent: '#223344', muted: '#667788', 'on-accent': '#ffffff' },
    style: { font: 'mono', heading: 'sans', radius: 0, controlHeight: 48 } };
  const base = { manifestVersion: 2, id: 'theme-test', name: '主题测试', version: '1.0.0', contributes: [theme] };
  const saved = manifest(base);
  const registry = pluginRegistry([{ ...saved, enabled: true }]);
  assert.equal(themeColors(registry, 'theme-test/ink').muted, '#667788');
  assert.equal(themeStyle(registry, 'theme-test/ink').radius, 0);
  assert.deepEqual(themeStyle(pluginRegistry([{ ...saved, enabled: false }]), 'theme-test/ink'), DEFAULT_THEME_STYLE);
  const invalid = style => ({ ...base, contributes: [{ ...theme, style }] });
  assert.throws(() => manifest(invalid({ font: 'url(https://example.com/font)' })));
  assert.throws(() => manifest(invalid({ radius: -1 })));
  assert.throws(() => manifest(invalid({ controlHeight: 100 })));
  assert.throws(() => manifest(invalid({ css: '* { display:none }' })));
});
