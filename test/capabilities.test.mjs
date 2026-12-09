import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CAPABILITIES, SCRIPT_TOOL } from '../public/capabilities.js';
import { pluginRegistry } from '../public/plugin-platform.js';
import { manifest } from '../src/manifest.mjs';
import { bindingImpact, reviewPlugin } from '../src/plugin-review.mjs';
import { createPlugins } from '../src/services/plugins.mjs';
import { createCapabilities } from '../src/services/capabilities.mjs';
import { openStore, createGuest } from '../src/store.mjs';

const spec = (id, requires = []) => manifest({ manifestVersion: 2, id, name: id, version: '1.0.0', requires,
  contributes: [{ contract: SCRIPT_TOOL, id: 'run', name: 'Run', code: 'return input;' }] });
const active = source => ({ ...source, enabled: true });
const need = plugin => ({ contract: SCRIPT_TOOL, plugin });

test('dependency graph handles alternate providers, versions, disabled nodes and cycles without discarding declarations', () => {
  const a = active(spec('consumer', [need('middle')]));
  const b = active(spec('middle', [need('base')]));
  const c = active(spec('base'));
  assert.equal(pluginRegistry([a, b, c]).list(SCRIPT_TOOL).length, 3);
  const disabled = pluginRegistry([a, b, { ...c, enabled: false }]);
  assert.equal(disabled.list(SCRIPT_TOOL).length, 0);
  assert.equal(disabled.waitingPlugins.length, 2);
  assert.ok(disabled.get(SCRIPT_TOOL, 'consumer/run', true));
  const cycle = active(spec('base', [need('consumer')]));
  assert.equal(pluginRegistry([a, b, cycle]).waitingPlugins.length, 3);
  const interchangeable = active(spec('consumer', [{ contract: SCRIPT_TOOL }]));
  assert.equal(pluginRegistry([interchangeable, c]).list(SCRIPT_TOOL).length, 2);
  const newerContract = active(spec('consumer', [{ contract: 'utility.script@2' }]));
  assert.equal(pluginRegistry([newerContract, c]).waitingPlugins.length, 1);
});

test('compatibility detects dependency breakage and evaluates third-party reference combinations', () => {
  const base = spec('base');
  const next = { ...base, requires: [need('missing')] };
  const consumer = spec('consumer', [need('base')]);
  const broken = reviewPlugin(next, [], [active(base), active(consumer)], active(base));
  assert.ok(bindingImpact(broken.diagnostics).some(entry => entry.code === 'dependent-unavailable'));
  const without = reviewPlugin(consumer, [], []);
  assert.ok(without.diagnostics.some(entry => entry.code === 'reference-dependency-unavailable'));
  const compared = reviewPlugin(consumer, [base], []);
  assert.ok(compared.diagnostics.some(entry => entry.code === 'dependency-unavailable'));
  assert.ok(!compared.diagnostics.some(entry => entry.code === 'reference-dependency-unavailable'));
  assert.throws(() => spec('bad', [need('bad')]), /自身/);
  assert.throws(() => manifest({ ...base, contributes: [{ contract: 'host.capability@1', id: 'spoof', name: 'Spoof', capability: 'douban' }] }), /官方包/);
  assert.throws(() => manifest({ ...base, contributes: [{ ...base.contributes[0], network: ['*'] }] }), /未知属性/);
});

test('legacy capability migration is once-only, account-local and preserves disabled states and original data', () => {
  const db = openStore(':memory:');
  try {
    const owner = createGuest(db).id;
    const other = createGuest(db).id;
    const book = JSON.parse(readFileSync(new URL('../plugins/books.json', import.meta.url)));
    db.prepare('INSERT INTO plugins VALUES (?,?,?,1)').run(owner, book.id, JSON.stringify(book));
    const ocr = JSON.parse(readFileSync(new URL('../plugins/ticket-ocr.json', import.meta.url)));
    db.prepare('INSERT INTO plugins VALUES (?,?,?,0)').run(owner, ocr.id, JSON.stringify(ocr));
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name<>'plugins'").all();
    const snapshot = () => tables.map(({ name }) => JSON.stringify(db.prepare(`SELECT * FROM "${name}" ORDER BY rowid`).all()));
    const before = snapshot();
    const plugins = owner => db.prepare('SELECT manifest,enabled FROM plugins WHERE owner=?').all(owner).map(row => ({ ...JSON.parse(row.manifest), enabled: Boolean(row.enabled) }));
    const official = Object.values(CAPABILITIES).map(({ file }) => ({ spec: manifest(JSON.parse(readFileSync(new URL('../plugins/' + file, import.meta.url)))) }));
    const args = { db, plugins, official };
    const capabilities = createCapabilities(args);
    capabilities.requireCapability(owner, 'douban');
    assert.throws(() => capabilities.requireCapability(other, 'douban'), /豆瓣连接/);
    db.prepare('UPDATE plugins SET enabled=0 WHERE owner=? AND id=?').run(owner, 'liucang-douban');
    const lifecycle = createPlugins(args);
    const plan = lifecycle.companions(owner, book.id);
    lifecycle.installCompanions(owner, book.id, { revision: plan.revision });
    createCapabilities(args);
    assert.throws(() => capabilities.requireCapability(owner, 'douban'), /豆瓣连接/);
    assert.throws(() => capabilities.requireCapability(owner, 'ticket-ocr'), /票根识别/);
    assert.deepEqual(snapshot(), before);
    assert.equal(db.prepare('SELECT manifest FROM plugins WHERE owner=? AND id=?').get(owner, book.id).manifest, JSON.stringify(book));
  } finally { db.close(); }
});
