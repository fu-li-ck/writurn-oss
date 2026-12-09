import { CAPABILITIES, COMPANIONS, hasCapability } from '../../public/capabilities.js';
import { pluginRegistry } from '../../public/plugin-platform.js';

export function createCapabilities({ db, plugins, official, registryFor = owner => pluginRegistry(plugins(owner)) }) {
  const insert = db.prepare('INSERT INTO plugins VALUES (?, ?, ?, 1) ON CONFLICT(owner,id) DO NOTHING');
  function install(owner, names) {
    for (const name of new Set(names)) {
      const spec = official.find(entry => entry.spec.id === CAPABILITIES[name].id)?.spec;
      if (!spec) throw new Error(`Missing builtin capability ${name}`);
      insert.run(owner, spec.id, JSON.stringify(spec));
    }
  }
  function requireCapability(owner, name) {
    if (!hasCapability(registryFor(owner), name)) {
      const capability = CAPABILITIES[name];
      throw Object.assign(new Error(`请在插件中心安装并启用「${capability.name}」。已有内容保留，可以继续手动编辑。`), {
        status: 409, requiredPlugin: capability.id,
      });
    }
  }
  // Existing accounts retain formerly bundled functions exactly once. Disabled
  // capability rows are never re-enabled by migration or companion installs.
  db.exec('CREATE TABLE IF NOT EXISTS capability_migrations (id TEXT PRIMARY KEY)');
  if (!db.prepare('SELECT 1 FROM capability_migrations WHERE id=?').get('optional-tools-v1')) {
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const { id } of db.prepare('SELECT id FROM users').all()) {
        install(id, ['documents']);
        for (const plugin of plugins(id)) install(id, COMPANIONS[plugin.id] || []);
      }
      db.prepare('INSERT INTO capability_migrations VALUES (?)').run('optional-tools-v1');
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  return { requireCapability };
}
