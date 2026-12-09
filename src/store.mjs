import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const now = () => new Date().toISOString();
export const id = randomUUID;
export const secret = () => randomBytes(32).toString('base64url');
export const digest = value => createHash('sha256').update(value).digest('hex');
export const addDays = days => new Date(Date.now() + days * 86_400_000).toISOString();

export function passwordHash(password) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}

export function passwordMatches(password, saved) {
  const [salt, hash] = saved.split(':');
  return timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(hash, 'hex'));
}

export function openStore(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.function('writing_capture_enabled',()=>db.historyCapturePaused?0:1);
  db.function('writing_snapshot_id',{deterministic:true},(item,title,body,format,saved)=>digest(JSON.stringify([item,title,body,format,saved])));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, handle TEXT UNIQUE, name TEXT NOT NULL, password TEXT, theme TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS sessions (
      hash TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id), expires TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS items (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL,
      category TEXT NOT NULL, type TEXT NOT NULL, fields TEXT NOT NULL, body TEXT NOT NULL,
      source TEXT NOT NULL, tags TEXT NOT NULL, status TEXT NOT NULL, visibility TEXT NOT NULL,
      recorded TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL,
      cover_asset TEXT NOT NULL DEFAULT '', cover_mime TEXT, cover BLOB,
      demo INTEGER NOT NULL DEFAULT 0, body_format TEXT NOT NULL DEFAULT 'plain@1', display_fields TEXT
    );
    CREATE INDEX IF NOT EXISTS items_owner_recorded ON items(owner, recorded DESC, created DESC);
    CREATE TABLE IF NOT EXISTS writing_images (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      mime TEXT NOT NULL, bytes BLOB NOT NULL, created TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS film_viewings (
      id TEXT PRIMARY KEY,
      item TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      date TEXT NOT NULL, venue TEXT NOT NULL, edition TEXT NOT NULL, note TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS film_tickets (
      viewing TEXT PRIMARY KEY REFERENCES film_viewings(id) ON DELETE CASCADE,
      fields TEXT NOT NULL, template TEXT NOT NULL,
      original BLOB, original_mime TEXT, original_name TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS ticket_templates (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id), spec TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ticket_templates_owner ON ticket_templates(owner);
    CREATE TABLE IF NOT EXISTS book_editions (
      item TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
      group_id TEXT NOT NULL, preferred INTEGER NOT NULL CHECK(preferred IN (0, 1))
    );
    CREATE INDEX IF NOT EXISTS book_editions_group ON book_editions(group_id);
    CREATE TABLE IF NOT EXISTS book_groups (
      id TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
      revision INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS book_group_members (
      group_id TEXT NOT NULL REFERENCES book_groups(id) ON DELETE CASCADE,
      item TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      PRIMARY KEY(group_id, item)
    );
    CREATE INDEX IF NOT EXISTS book_group_members_item ON book_group_members(item);
    CREATE TABLE IF NOT EXISTS plugins (
      owner TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, manifest TEXT NOT NULL,
      enabled INTEGER NOT NULL, PRIMARY KEY(owner, id)
    );
    CREATE TABLE IF NOT EXISTS editor_preferences (
      owner TEXT NOT NULL REFERENCES users(id), scope TEXT NOT NULL, editor TEXT NOT NULL,
      PRIMARY KEY(owner, scope)
    );
    CREATE TABLE IF NOT EXISTS reading_preferences (
      owner TEXT PRIMARY KEY REFERENCES users(id), settings TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS home_inscriptions (
      owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      text TEXT NOT NULL, author TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS presentation_preferences (
      owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, target TEXT NOT NULL,
      provider TEXT NOT NULL, PRIMARY KEY(owner,target)
    );
    CREATE TABLE IF NOT EXISTS category_covers (
      owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, scope TEXT NOT NULL,
      mime TEXT NOT NULL, bytes BLOB NOT NULL, revision TEXT NOT NULL,
      PRIMARY KEY(owner, scope)
    );
    CREATE TABLE IF NOT EXISTS category_picks (
      owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, scope TEXT NOT NULL,
      items TEXT NOT NULL, PRIMARY KEY(owner, scope)
    );
    CREATE TABLE IF NOT EXISTS shelf_preferences (
      owner TEXT NOT NULL REFERENCES users(id), scope TEXT NOT NULL, settings TEXT NOT NULL,
      PRIMARY KEY(owner, scope)
    );
    CREATE TABLE IF NOT EXISTS layout_preferences (
      owner TEXT NOT NULL REFERENCES users(id), scope TEXT NOT NULL, layout TEXT NOT NULL,
      PRIMARY KEY(owner, scope)
    );
    CREATE TABLE IF NOT EXISTS writing_drafts (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL, updated TEXT NOT NULL, payload TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1
    );
    CREATE INDEX IF NOT EXISTS writing_drafts_owner ON writing_drafts(owner, updated DESC);
    CREATE TABLE IF NOT EXISTS writing_history (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id), item TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      title TEXT NOT NULL, body TEXT NOT NULL, body_format TEXT NOT NULL, saved TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS writing_history_item ON writing_history(owner,item,saved DESC,id);
    CREATE TABLE IF NOT EXISTS reading_addenda (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id), item TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      body TEXT NOT NULL, created TEXT NOT NULL, anchor_title TEXT NOT NULL, anchor_body TEXT NOT NULL,
      anchor_format TEXT NOT NULL, anchor_context TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS reading_addenda_item ON reading_addenda(owner,item,created,id);
    CREATE TABLE IF NOT EXISTS export_drafts (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL, scope TEXT NOT NULL, template TEXT NOT NULL, updated TEXT NOT NULL, payload TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS export_drafts_owner_updated ON export_drafts(owner, updated DESC);
    CREATE TABLE IF NOT EXISTS friendships (
      first TEXT NOT NULL REFERENCES users(id), second TEXT NOT NULL REFERENCES users(id),
      sender TEXT NOT NULL REFERENCES users(id), accepted INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(first, second), CHECK(first < second)
    );
    CREATE TABLE IF NOT EXISTS shares (
      id TEXT PRIMARY KEY, item TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      recipient TEXT REFERENCES users(id), created TEXT NOT NULL,
      snapshot TEXT, snapshot_mime TEXT, snapshot_cover BLOB
    );
    CREATE TABLE IF NOT EXISTS item_links (
      source TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      target TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      label TEXT NOT NULL DEFAULT '',
      PRIMARY KEY(source, target), CHECK(source <> target)
    );
    CREATE INDEX IF NOT EXISTS item_links_target ON item_links(target);
    CREATE TABLE IF NOT EXISTS work_reviews (
      writing TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
      target TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      CHECK(writing <> target)
    );
    CREATE INDEX IF NOT EXISTS work_reviews_target ON work_reviews(target);
    CREATE TABLE IF NOT EXISTS writing_discussions (
      writing TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      target TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      position INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(writing,target), CHECK(writing <> target)
    );
    CREATE INDEX IF NOT EXISTS writing_discussions_target ON writing_discussions(target);
    CREATE TABLE IF NOT EXISTS question_materials (
      question TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      target TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      passage_key TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '', position INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(question,target,passage_key), CHECK(question <> target)
    );
    CREATE INDEX IF NOT EXISTS question_materials_target ON question_materials(target);
    CREATE TABLE IF NOT EXISTS item_citations (
      source TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      target TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      PRIMARY KEY(source, target), CHECK(source <> target)
    );
    CREATE INDEX IF NOT EXISTS item_citations_target ON item_citations(target);
    CREATE TABLE IF NOT EXISTS item_origins (
      owner TEXT NOT NULL REFERENCES users(id), item TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      provider TEXT NOT NULL, kind TEXT NOT NULL, external_id TEXT NOT NULL, rating REAL, book_external_id TEXT NOT NULL DEFAULT '',
      reading_context TEXT NOT NULL DEFAULT '{}',
      PRIMARY KEY(owner, provider, kind, external_id)
    );
    CREATE INDEX IF NOT EXISTS item_origins_item ON item_origins(item);
    CREATE TABLE IF NOT EXISTS book_reading_assignments (
      writing TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
      book TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS item_catalog_refs (
      item TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      provider TEXT NOT NULL, external_id TEXT NOT NULL, title TEXT NOT NULL, source_name TEXT NOT NULL, url TEXT NOT NULL, facts TEXT NOT NULL DEFAULT '{}',
      PRIMARY KEY(item, provider, external_id)
    );
    CREATE INDEX IF NOT EXISTS shares_recipient ON shares(recipient, created DESC);
    CREATE TABLE IF NOT EXISTS tokens (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id), hash TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL, private INTEGER NOT NULL, notes INTEGER NOT NULL, created TEXT NOT NULL,
      expires TEXT NOT NULL
    );
  `);
  db.exec('BEGIN IMMEDIATE');
  try {
    const columns = db.prepare('PRAGMA table_info(items)').all().map(column => column.name);
    if (!columns.includes('body_format')) db.exec("ALTER TABLE items ADD COLUMN body_format TEXT NOT NULL DEFAULT 'plain@1'");
    if (!columns.includes('display_fields')) db.exec('ALTER TABLE items ADD COLUMN display_fields TEXT');
    const shares = db.prepare('PRAGMA table_info(shares)').all().map(column => column.name);
    if (!shares.includes('snapshot')) db.exec('ALTER TABLE shares ADD COLUMN snapshot TEXT');
    if (!shares.includes('snapshot_mime')) db.exec('ALTER TABLE shares ADD COLUMN snapshot_mime TEXT');
    if (!shares.includes('snapshot_cover')) db.exec('ALTER TABLE shares ADD COLUMN snapshot_cover BLOB');
    const links = db.prepare('PRAGMA table_info(item_links)').all().map(column => column.name);
    if (!links.includes('label')) db.exec("ALTER TABLE item_links ADD COLUMN label TEXT NOT NULL DEFAULT ''");
    const references = db.prepare('PRAGMA table_info(item_catalog_refs)').all().map(column => column.name);
    if (!references.includes('facts')) db.exec("ALTER TABLE item_catalog_refs ADD COLUMN facts TEXT NOT NULL DEFAULT '{}'");
    const origins = db.prepare('PRAGMA table_info(item_origins)').all().map(column => column.name);
    if (!origins.includes('book_external_id')) db.exec("ALTER TABLE item_origins ADD COLUMN book_external_id TEXT NOT NULL DEFAULT ''");
    if (!origins.includes('reading_context')) db.exec("ALTER TABLE item_origins ADD COLUMN reading_context TEXT NOT NULL DEFAULT '{}'");
    db.exec("CREATE INDEX IF NOT EXISTS item_origins_book_writings ON item_origins(owner, provider, book_external_id) WHERE kind='book-writing'");
    db.exec('DELETE FROM items WHERE demo=1');
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  // The old uniqueness rule merged different screenings on the same day.
  // Rebuild transactionally with FKs temporarily off; child ticket IDs stay intact.
  const viewingSchema=db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='film_viewings'").get().sql;
  if (/UNIQUE\s*\(\s*item\s*,\s*date\s*,\s*venue\s*,\s*edition\s*,\s*note\s*\)/i.test(viewingSchema)) {
    db.exec('PRAGMA foreign_keys=OFF; BEGIN IMMEDIATE');
    try {
      db.exec(`CREATE TABLE film_viewings_new (
        id TEXT PRIMARY KEY,item TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
        date TEXT NOT NULL,venue TEXT NOT NULL,edition TEXT NOT NULL,note TEXT NOT NULL);
        INSERT INTO film_viewings_new SELECT id,item,date,venue,edition,note FROM film_viewings;
        DROP TABLE film_viewings;
        ALTER TABLE film_viewings_new RENAME TO film_viewings;`);
      if(db.prepare('PRAGMA foreign_key_check').all().length)throw new Error('观影记录迁移的关联校验失败');
      db.exec('COMMIT');
    }catch(error){db.exec('ROLLBACK');throw error;}
    finally{db.exec('PRAGMA foreign_keys=ON');}
  }
  db.exec('CREATE INDEX IF NOT EXISTS film_viewings_item_date ON film_viewings(item,date DESC)');
  // Content-addressed snapshots also converge when the same saved item arrives through sync.
  db.exec(`CREATE TRIGGER IF NOT EXISTS writing_history_insert AFTER INSERT ON items
    WHEN writing_capture_enabled()=1 AND EXISTS(SELECT 1 FROM plugins WHERE owner=NEW.owner AND id='liucang-writing-history' AND enabled=1)
    BEGIN
      INSERT OR IGNORE INTO writing_history VALUES(writing_snapshot_id(NEW.id,NEW.title,NEW.body,NEW.body_format,NEW.updated),NEW.owner,NEW.id,NEW.title,NEW.body,NEW.body_format,NEW.updated);
    END;
    CREATE TRIGGER IF NOT EXISTS writing_history_update AFTER UPDATE OF title,body,body_format ON items
    WHEN writing_capture_enabled()=1 AND (NEW.title<>OLD.title OR NEW.body<>OLD.body OR NEW.body_format<>OLD.body_format)
      AND EXISTS(SELECT 1 FROM plugins WHERE owner=NEW.owner AND id='liucang-writing-history' AND enabled=1)
    BEGIN
      INSERT OR IGNORE INTO writing_history SELECT writing_snapshot_id(OLD.id,OLD.title,OLD.body,OLD.body_format,OLD.updated),OLD.owner,OLD.id,OLD.title,OLD.body,OLD.body_format,OLD.updated
        WHERE NOT EXISTS(SELECT 1 FROM writing_history WHERE id=(SELECT id FROM writing_history WHERE owner=OLD.owner AND item=OLD.id ORDER BY saved DESC,rowid DESC LIMIT 1) AND title=OLD.title AND body=OLD.body AND body_format=OLD.body_format);
      INSERT OR IGNORE INTO writing_history VALUES(writing_snapshot_id(NEW.id,NEW.title,NEW.body,NEW.body_format,NEW.updated),NEW.owner,NEW.id,NEW.title,NEW.body,NEW.body_format,NEW.updated);
    END;`);
  return db;
}

export function createGuest(db) {
  const owner = id();
  db.prepare('INSERT INTO users (id, name) VALUES (?, ?)').run(owner, '我的空间');
  return { id: owner, name: '我的空间', handle: null, theme: '' };
}
