import { readFileSync } from 'node:fs';
import { manifest } from '../manifest.mjs';

// Only pristine official manifests migrate. User variants and customized copies
// retain their declarations; stable item IDs retain citations and shares.
export function migrateWritingPlugins(db, official) {
  const essay = official.find(entry => entry.spec.id === 'liucang-essays').spec;
  const articles = official.find(entry => entry.spec.id === 'liucang-articles').spec;
  const original = manifest(JSON.parse(readFileSync(new URL('../migrations/essays-v1.json',import.meta.url),'utf8')));
  const combined = manifest(JSON.parse(readFileSync(new URL('../migrations/essays-combined-v1.json',import.meta.url),'utf8')));
  const previous = manifest(JSON.parse(readFileSync(new URL('../migrations/essays-v1.2.json',import.meta.url),'utf8')));
  const oldArticles = manifest(JSON.parse(readFileSync(new URL('../migrations/articles-v1.json',import.meta.url),'utf8')));
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const row of db.prepare('SELECT owner,enabled FROM plugins WHERE id=? AND manifest=?').all(essay.id,JSON.stringify(combined))) {
      db.prepare('INSERT INTO plugins VALUES (?,?,?,?) ON CONFLICT(owner,id) DO NOTHING').run(row.owner,articles.id,JSON.stringify(articles),row.enabled);
      db.prepare('UPDATE items SET type=? WHERE owner=? AND type=?').run('liucang-articles/article',row.owner,'liucang-essays/article');
      db.prepare(`UPDATE writing_drafts SET payload=json_set(payload,'$.values.type','liucang-articles/article'),revision=revision+1
        WHERE owner=? AND json_extract(payload,'$.values.type')='liucang-essays/article'`).run(row.owner);
      for (const table of ['shelf_preferences','layout_preferences']) {
        const old = 'type:liucang-essays/article', next = 'type:liucang-articles/article';
        if (!db.prepare(`SELECT 1 FROM ${table} WHERE owner=? AND scope=?`).get(row.owner,next))
          db.prepare(`UPDATE ${table} SET scope=? WHERE owner=? AND scope=?`).run(next,row.owner,old);
      }
    }
    db.prepare('UPDATE plugins SET manifest=? WHERE id=? AND manifest IN (?,?,?)')
      .run(JSON.stringify(essay),essay.id,JSON.stringify(original),JSON.stringify(combined),JSON.stringify(previous));
    db.prepare('UPDATE plugins SET manifest=? WHERE id=? AND manifest=?')
      .run(JSON.stringify(articles), articles.id, JSON.stringify(oldArticles));
    const oldType = oldArticles.contributes.find(entry => entry.contract === 'collection.type@1');
    const newType = articles.contributes.find(entry => entry.id === oldType.id);
    db.prepare(`UPDATE items SET category=? WHERE type=? AND category=? AND owner IN
      (SELECT owner FROM plugins WHERE id=? AND manifest=?)`)
      .run(newType.name, articles.id + '/' + newType.id, oldType.name, articles.id, JSON.stringify(articles));
    db.exec('COMMIT');
  } catch(error) { db.exec('ROLLBACK'); throw error; }
}
