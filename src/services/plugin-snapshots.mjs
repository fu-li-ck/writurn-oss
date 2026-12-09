import { pluginRegistry } from '../../public/plugin-platform.js';
import { digest } from '../store.mjs';

// SQLite's two counters cover writes by this connection and other connections.
// Reads inside a transaction must never publish an uncommitted runtime.
export function createPluginSnapshots(db) {
  const clock = db.prepare('SELECT total_changes() AS local, data_version AS external FROM pragma_data_version');
  const select = db.prepare('SELECT manifest, enabled FROM plugins WHERE owner=? ORDER BY id');
  const cache = new Map();
  let last;
  function snapshot(owner) {
    const stamp = clock.get();
    if (last?.local !== stamp.local || last.external !== stamp.external) {
      cache.clear();
      last = stamp;
    }
    if (!db.isTransaction && cache.has(owner)) return cache.get(owner);
    const rows = select.all(owner);
    const plugins = rows.map(row => ({
      ...JSON.parse(row.manifest), enabled: Boolean(row.enabled), revision: digest(row.manifest),
    }));
    const revision = digest(JSON.stringify(plugins.map(p => [p.id, p.enabled, p.revision])));
    let registry;
    const value = { plugins, revision, get registry() { return registry ??= pluginRegistry(plugins); } };
    if (!db.isTransaction && rows.reduce((sum, row) => sum + row.manifest.length, 0) <= 500000) {
      if (cache.size >= 16) cache.delete(cache.keys().next().value);
      cache.set(owner, value);
    }
    return value;
  }
  return snapshot;
}
