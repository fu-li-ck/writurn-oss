// Demo data lives only in SQLite memory. Explicit exit removes the entire
// account. A lease handles browser closes and crashes, including missed requests.
export const INTERVIEW_IDLE_MS = 5 * 60 * 1_000;
export const interviewExpiry = () => new Date(Date.now() + INTERVIEW_IDLE_MS).toISOString();

export function createInterviewSessions(db) {
  const columns = db.prepare(`
    SELECT m.name AS table_name, f."from" AS column_name
    FROM sqlite_schema m JOIN pragma_foreign_key_list(m.name) f
    WHERE m.type='table' AND f."table"='users' AND f.on_delete<>'CASCADE'
  `).all();
  const quote = value => '"' + value.replaceAll('"', '""') + '"';
  const removeDependencies = columns.map(({table_name, column_name}) =>
    db.prepare(`DELETE FROM ${quote(table_name)} WHERE ${quote(column_name)}=?`));
  const remove = db.prepare('DELETE FROM users WHERE id=?');
  const abandoned = db.prepare('SELECT id FROM users WHERE NOT EXISTS (SELECT 1 FROM sessions WHERE owner=users.id AND expires>?)');
  const renew = db.prepare('UPDATE sessions SET expires=? WHERE hash=? AND expires>? AND expires<=?');
  const count = db.prepare('SELECT count(*) AS total FROM users');
  function clear(owners) {
    if (!owners.length) return;
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const owner of owners) {
        for (const dependent of removeDependencies) dependent.run(owner);
        remove.run(owner);
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  function sweep() {
    clear(abandoned.all(new Date().toISOString()).map(row => row.id));
  }
  const interval = setInterval(sweep, 30_000);
  interval.unref();
  return {
    sweep,
    leave: owner => clear([owner]),
    active: () => count.get().total,
    touch(hash) {
      const now = Date.now();
      renew.run(interviewExpiry(), hash, new Date(now).toISOString(), new Date(now + INTERVIEW_IDLE_MS - 30_000).toISOString());
    },
  };
}
