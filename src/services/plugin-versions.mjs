import { check } from '../manifest.mjs';
import { digest } from '../store.mjs';
import { reviewPlugin } from '../plugin-review.mjs';
import { declarations } from '../../public/plugin-contracts.js';
import { isDeepStrictEqual } from 'node:util';

function contributionChanges(current, candidate) {
  const entries = plugin => new Map(declarations(plugin).map(c => [c.contract + '/' + c.id, c]));
  const before = entries(current), after = entries(candidate);
  const changes = [];
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const original = before.get(key), next = after.get(key);
    if (!isDeepStrictEqual(original, next)) changes.push({ key, name: (next || original).name,
      change: !next ? 'removed' : !original ? 'added' : 'changed' });
  }
  return changes;
}

export function pluginDataRows(db, owner, id) {
  const prefix = id + '/*';
  const rows = db.prepare('SELECT type, fields FROM items WHERE owner=? AND type GLOB ?').all(owner, prefix);
  // Project only the type and its extension fields. Draft text is never needed.
  const drafts = db.prepare(`SELECT json_extract(payload,'$.values.type') AS type,
    (SELECT json_group_object(substr(key,5),value) FROM json_each(d.payload,'$.values')
       WHERE key GLOB 'ext-*' AND value <> '') AS fields
    FROM writing_drafts d WHERE owner=? AND json_extract(payload,'$.form')='item'
    AND json_extract(payload,'$.values.type') GLOB ?`).all(owner, prefix);
  return [...rows, ...drafts.map(row => ({ ...row, draft: true }))];
}

// One account-local undo slot per plugin. Never restore content or toggle a
// plugin here. A sync which replaces the manifest invalidates its old slot.
export function createPluginVersions({ db, official, snapshot }) {
  db.exec(`CREATE TABLE IF NOT EXISTS plugin_previous_versions (
    owner TEXT NOT NULL, id TEXT NOT NULL, previous TEXT NOT NULL, current_revision TEXT NOT NULL,
    PRIMARY KEY(owner,id), FOREIGN KEY(owner,id) REFERENCES plugins(owner,id) ON DELETE CASCADE)`);
  const previous = db.prepare('SELECT previous, current_revision FROM plugin_previous_versions WHERE owner=? AND id=?');
  const currentRow = db.prepare('SELECT manifest FROM plugins WHERE owner=? AND id=?');
  const bundled = new Map(official.map(({ spec }) => [spec.id, JSON.stringify(spec)]));

  function replace(owner, id, serialized) {
    const original = currentRow.get(owner, id).manifest;
    if (original === serialized) return;
    db.prepare(`INSERT INTO plugin_previous_versions VALUES(?,?,?,?)
      ON CONFLICT(owner,id) DO UPDATE SET previous=excluded.previous, current_revision=excluded.current_revision`)
      .run(owner, id, original, digest(serialized));
    db.prepare('UPDATE plugins SET manifest=? WHERE owner=? AND id=?').run(serialized, owner, id);
  }
  function restorable(owner) {
    const revisions = new Map(snapshot(owner).plugins.map(p => [p.id, p.revision]));
    return db.prepare('SELECT id,current_revision FROM plugin_previous_versions WHERE owner=?').all(owner)
      .filter(row => revisions.get(row.id) === row.current_revision).map(row => row.id);
  }
  function prepare(owner, id, source) {
    const account = snapshot(owner);
    const current = account.plugins.find(p => p.id === id);
    check(current, '插件未安装', 404);
    check(source === 'bundled' || source === 'previous', '请选择随应用版本或上一次清单');
    let serialized;
    if (source === 'bundled') {
      serialized = bundled.get(id);
      check(serialized, '自定义插件请通过编辑清单更新', 404);
    } else {
      const saved = previous.get(owner, id);
      check(saved?.current_revision === current.revision, '当前清单没有对应的本机恢复点', 409);
      serialized = saved.previous;
    }
    check(digest(serialized) !== current.revision, '已经使用这个版本', 409);
    const candidate = JSON.parse(serialized);
    const rows = pluginDataRows(db, owner, id);
    const { compatible, diagnostics } = reviewPlugin(candidate, [], account.plugins, current, rows);
    const draftCount = rows.filter(row => row.draft).length;
    const report = { id, name: current.name, source, from: current.version, to: candidate.version,
      compatible, diagnostics, changes: contributionChanges(current, candidate),
      dependenciesChanged: !isDeepStrictEqual(current.requires || [], candidate.requires || []),
      items: rows.length - draftCount, drafts: draftCount };
    return { serialized, report: { ...report, token: digest(JSON.stringify([account.revision, digest(serialized), report])) } };
  }
  function apply(owner, id, source, token) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const { serialized, report } = prepare(owner, id, source);
      check(report.compatible, report.diagnostics.find(d => d.severity === 'error')?.message || '清单与已有数据不兼容', 409);
      check(token === report.token, '插件组合或检查结果已变化，请重新预览版本', 409);
      replace(owner, id, serialized);
      db.exec('COMMIT');
      return report;
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  return { restorable, replace, preview: (owner, id, source) => prepare(owner, id, source).report, apply };
}
