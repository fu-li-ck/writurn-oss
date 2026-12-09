import { syncVault } from './services/sync-vault.mjs';
import { createCloudSync } from './services/cloud-sync.mjs';
import { createLongform, PROJECT as LONGFORM_PROJECT, CHAPTER as LONGFORM_CHAPTER } from './services/longform.mjs';
import { completeAgent } from './services/agent.mjs';
import { AGENT_TOOLS, RESEARCH_TOOL, scriptDefinition } from '../public/agent-tools.js';
import { createFilms } from './services/films.mjs';
import { createRooms } from './services/rooms.mjs';
import { createRoomAssets } from './services/room-assets.mjs';
import { ROOM_CONTRACT, PRESENTATION_EXTENSION } from '../public/plugin-contracts.js';
import { createLanSync } from './services/lan-sync.mjs';
import { searchResearch, articleMetadata, normalizeDoi } from './services/research.mjs';
import { migrateWritingPlugins } from './services/writing-plugins.mjs';
import { createWritingDrafts } from './services/writing-drafts.mjs';
import { createReviews } from './services/reviews.mjs';
import { createCapabilities } from './services/capabilities.mjs';
import { SCRIPT_TOOL } from '../public/capabilities.js';
import { createReadingRecords } from './services/reading-records.mjs';
import { createWritingMaterials } from './services/writing-materials.mjs';
import {createQuestions,QUESTION_TYPE} from './services/questions.mjs';
import {createWritingHistory,snapshotId} from './services/writing-history.mjs';
import { createBooks } from './services/books.mjs';
import { createCollectionImports } from './services/collection-imports.mjs';
import { createServer } from 'node:http';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, extname } from 'node:path';
import { gzipSync } from 'node:zlib';
import { COLLECTION_TYPE, DEFAULT_EDITOR_SCOPE, PAGE_LAYOUT, SHARE_CARD, THEME, editorChoices } from '../public/plugin-platform.js';
import { DOCUMENT_FORMATS, MAX_BODY_LENGTH, PLAIN_TEXT, documentLinks, projectFields, redactDocumentLinks } from '../public/document-format.js';
import { SHARE_PARTS, projectShare } from '../public/share-card.js';
import { IMPORT_TARGETS, neteaseAlbum } from '../public/import-files.js';
import { catalogForType } from '../public/catalog-contract.js';
import { ALL_SHELF, DEFAULT_READING, DEFAULT_SHELF, PALETTES, READING_OPTIONS, SHELF_LAYOUTS, SHELF_SORTS, SHELF_DESIGN, shelfControls, themeColors, themeStyle } from '../public/preferences.js';
import { LAYOUT_SOURCES, layoutDependencies, layoutTargetMatches } from '../public/page-layout.js';
import { availableCatalogSources, catalogReference, catalogSearch } from './catalog.mjs';
import { check, date, fieldValues, manifest, string, url } from './manifest.mjs';
import { queryWeread, readingStates } from './imports.mjs';
import { downloadImportCover, followDoubanImportPages, neteaseRecords, queryDoubanList, readImportCover, resolveMediaLink } from './import-sources.mjs';
import { createPlugins, OFFICIAL_ID_MESSAGE } from './services/plugins.mjs';
import { loadPluginCatalog } from './plugin-catalog.mjs';
import { PLUGIN_PROTOCOL } from '../public/plugin-contracts.js';
import { addDays, createGuest, digest, id, now, openStore, passwordHash, passwordMatches, secret } from './store.mjs';

import { doubanExtensionArchive } from './extension-download.mjs';

import { TICKET_UPLOAD_LIMIT } from '../public/film-ticket.js';
import { createInterviewGuest } from './services/interview-space.mjs';
import { createInterviewSessions, interviewExpiry } from './services/interview-sessions.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const interview = process.env.WRITURN_INTERVIEW === '1';
const database = interview ? ':memory:' : (process.env.LIUCANG_DB || resolve(root, 'data', 'collections.sqlite'));
const db = openStore(database);
if (interview) db.exec('PRAGMA max_page_count=32768');
const host = process.env.LIUCANG_HOST || '127.0.0.1';
const port = Number(process.env.LIUCANG_PORT || 4173);
const allowedHosts = (process.env.LIUCANG_ALLOWED_HOSTS || 'localhost,127.0.0.1').split(',').map(hostname => hostname.trim());
const cookieName = interview ? 'writurn_interview_session' : 'liucang_session';
const statuses = ['none', 'queued', 'active', 'done'];
const visibilities = ['private', 'friends', 'public'];
const mimeTypes = { '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.glb': 'model/gltf-binary', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json; charset=utf-8' };
const referenceFiles = ['trail-journal.json', 'shared-ranking.json', 'rankable-collections.json'];
const exampleFiles = [...referenceFiles, 'review-outline.json', 'text-cleanup.json', 'personal-film-notes.json', 'film-criticism-materials.json', 'floating-home.json', 'spring-reader.json'];
const { official, officialFiles, officialIds, catalogFor } = loadPluginCatalog(root);
migrateWritingPlugins(db, official);
const officialIdMessage = OFFICIAL_ID_MESSAGE;
const exportSpec = official.find(({ file }) => file === 'book-export.json').spec;
const legacyExportSpec = manifest({
  ...exportSpec, name: '书籍导出', version: '1.0.0',
  description: '制作年度阅读报告和从夯到拉榜单，或把书籍收藏数据交给自己的 Agent。',
  contributes: [{ contract: 'export.books@1', id: 'studio', name: '书籍导出工作室' }],
});
db.prepare('UPDATE plugins SET manifest=? WHERE id=? AND manifest=?')
  .run(JSON.stringify(exportSpec), exportSpec.id, JSON.stringify(legacyExportSpec));
const pluginService = createPlugins({db,official,references:referenceFiles.map(file=>({file,spec:JSON.parse(readFileSync(resolve(root,'examples',file),'utf8'))}))});
const {plugins,registryFor,review:pluginReview}=pluginService;
function installPlugin(owner,spec,res,withCompanions=false,revision){return json(res,pluginService.install(owner,spec,withCompanions,revision),201);}
const { requireCapability } = createCapabilities({ db, plugins, registryFor, official });
const cloudSync = createCloudSync({ db, enabled: owner => requireCapability(owner, 'cloud-sync'), official, scheduler: !interview, vault: syncVault(interview || database === ':memory:' ? null : database + '.sync-key') });
const lanSync = createLanSync({ db, enabled: owner => requireCapability(owner, 'lan-sync') });

function json(res, payload, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(payload));
}

async function input(req, limit = 3_000_000) {
  check(/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || ''), '请求需要使用 JSON', 415);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= limit) chunks.push(chunk);
  }
  check(size <= limit, '请求过大', 413);
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { check(false, 'JSON 格式不正确'); }
  check(body && typeof body === 'object' && !Array.isArray(body), '请提交 JSON 对象');
  return body;
}

function session(req) {
  const cookie = req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(`${cookieName}=`));
  return cookie ? digest(cookie.slice(cookieName.length + 1)) : '';
}

function currentUser(req) {
  const hash = session(req);
  if (!hash) return;
  const user = db.prepare('SELECT users.* FROM sessions JOIN users ON users.id=sessions.owner WHERE hash=? AND expires>?').get(hash, now());
  if (user && interview) interviewSessions.touch(hash);
  return user;
}

function setSession(req, res, user) {
  db.prepare('DELETE FROM sessions WHERE hash=? OR expires<=?').run(session(req), now());
  const key = secret();
  db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(digest(key), user.id, interview ? interviewExpiry() : addDays(180));
  const duration = interview ? '' : '; Max-Age=15552000';
  res.setHeader('Set-Cookie', `${cookieName}=${key}; Path=/; HttpOnly; SameSite=Strict${duration}${process.env.LIUCANG_SECURE_COOKIE === '1' ? '; Secure' : ''}`);
  return user;
}

const profile = user => ({ id: user.id, name: user.name, handle: user.handle, theme: user.theme });

function editorPreferences(owner) {
  return Object.fromEntries(db.prepare('SELECT scope, editor FROM editor_preferences WHERE owner=?').all(owner)
    .map(({ scope, editor }) => [scope, editor]));
}

function readingPreferences(owner) {
  const stored = db.prepare('SELECT settings FROM reading_preferences WHERE owner=?').get(owner);
  return stored ? JSON.parse(stored.settings) : DEFAULT_READING;
}

function readerPresentation(user) {
  return user ? { reader: { reading: readingPreferences(user.id), colors: themeColors(registryFor(user.id), user.theme), style: themeStyle(registryFor(user.id), user.theme) } } : {};
}

function validateTheme(owner, theme, keepCurrent = false) {
  check(typeof theme === 'string' && (Object.hasOwn(PALETTES, theme) || registryFor(owner).get(THEME, theme)
    || (keepCurrent && theme === db.prepare('SELECT theme FROM users WHERE id=?').get(owner).theme)), '主题不可用');
}

function requireCategoryScope(owner, scope) {
  check(typeof scope === 'string' && scope.length <= 86 && /^(type|category):.+/.test(scope), '分类范围无效');
  const type = scope.startsWith('type:') ? scope.slice(5) : '';
  const exists = type ? registryFor(owner).get(COLLECTION_TYPE, type, true)
    || db.prepare('SELECT 1 FROM items WHERE owner=? AND type=? LIMIT 1').get(owner, type)
    : db.prepare("SELECT 1 FROM items WHERE owner=? AND category=? AND type='' LIMIT 1").get(owner, scope.slice(9));
  check(exists, '这个分类不存在', 404);
}

function saveShelfPreferences(owner, { scope, changes, replace = false }) {
  check(typeof replace === 'boolean', '视图保存方式不正确');
  check(typeof scope === 'string' && scope.length <= 86, '收藏范围格式不正确');
  const registry = registryFor(owner);
  const type = scope.startsWith('type:') && scope.slice(5);
  const category = scope.startsWith('category:') && scope.slice(9);
  const read = db.prepare('SELECT settings FROM shelf_preferences WHERE owner=? AND scope=?');
  const stored = read.get(owner, scope);
  check(scope === ALL_SHELF || stored || (type && (registry.get(COLLECTION_TYPE, type, true)
    || db.prepare('SELECT 1 FROM items WHERE owner=? AND type=? LIMIT 1').get(owner, type)))
    || (category && db.prepare("SELECT 1 FROM items WHERE owner=? AND category=? AND type='' LIMIT 1").get(owner, category)), '这个收藏范围不存在', 404);
  if (changes === null) {
    db.prepare('DELETE FROM shelf_preferences WHERE owner=? AND scope=?').run(owner, scope);
    return null;
  }
  check(changes && typeof changes === 'object' && !Array.isArray(changes)
    && Object.keys(changes).length && Object.keys(changes).every(key => Object.hasOwn(DEFAULT_SHELF, key)), '视图设置格式不正确');
  const { layout, sort, group, fields } = changes;
  const prior = stored ? JSON.parse(stored.settings) : DEFAULT_SHELF;
  const controls = shelfControls(registry, scope);
  if (Object.hasOwn(changes, 'layout')) check(typeof layout === 'string' && Object.hasOwn(SHELF_LAYOUTS, layout), '布局不可用');
  for (const [key, values] of Object.entries(SHELF_DESIGN)) {
    if (Object.hasOwn(changes, key)) check(typeof changes[key] === 'string' && Object.hasOwn(values, changes[key]), '卡片排版选项不可用');
  }
  if (Object.hasOwn(changes, 'sort')) check(typeof sort === 'string' && Object.hasOwn(SHELF_SORTS, sort), '排序方式不可用');
  if (Object.hasOwn(changes, 'group')) check(group === prior.group || controls.groups.some(entry => entry.key === group), '分组不可用');
  if (Object.hasOwn(changes, 'fields')) {
    const allowed = new Set([...controls.fields.map(field => field.key), ...(prior.fields ?? [])]);
    check(Array.isArray(fields) && fields.length <= allowed.size && new Set(fields).size === fields.length
      && fields.every(field => allowed.has(field)), '显示字段不可用');
  }
  const row = db.prepare(`INSERT INTO shelf_preferences (owner,scope,settings) VALUES (?, ?, ?)
    ON CONFLICT(owner,scope) DO UPDATE SET settings=CASE WHEN ? THEN excluded.settings ELSE json_patch(shelf_preferences.settings, excluded.settings) END
    RETURNING settings`).get(owner, scope, JSON.stringify(changes), Number(replace));
  return JSON.parse(row.settings);
}

function serialize(row, coverPath = `/api/items/${row.id}/cover`, registry) {
  const fields = JSON.parse(row.fields);
  const displayFields = row.display_fields ? JSON.parse(row.display_fields) : Object.keys(fields).length
    ? projectFields(fields, (registry ?? registryFor(row.owner)).get(COLLECTION_TYPE, row.type, true)?.fields) : [];
  return {
    id: row.id, title: row.title, category: row.category, type: row.type, fields, displayFields, reviewTarget: reviews.target(row.id), discussionTargets:questions.targets(row.id),
    body: row.body, bodyFormat: row.body_format, contentVersion:snapshotId(row), source: row.source, tags: JSON.parse(row.tags), status: row.status, visibility: row.visibility,
    recorded: row.recorded, created: row.created, updated: row.updated, demo: Boolean(row.demo),
    cover: row.cover_asset || (row.cover_mime ? coverPath : ''),
  };
}

const itemColumns = 'id, owner, title, category, type, fields, body, body_format, display_fields, source, tags, status, visibility, recorded, created, updated, cover_asset, cover_mime, demo';
const owned = (owner, item) => db.prepare(`SELECT ${itemColumns} FROM items WHERE id=? AND owner=?`).get(item, owner);
const writingDrafts = createWritingDrafts({ db, owned });
const roomAssetStore = createRoomAssets({db,picture,enabled:owner=>check(registryFor(owner).list(ROOM_CONTRACT).length,'请先启用房间插件',409)});
const rooms = createRooms({ db, owned, assets:roomAssetStore, enabled: owner => check(registryFor(owner).list(ROOM_CONTRACT).length, '请先启用房间插件', 409) });
const reviews = createReviews({ db, owned });
const isBookGroup = item => Boolean(db.prepare('SELECT id FROM book_groups WHERE id=?').get(item));
const readingOrigin = item => db.prepare("SELECT * FROM item_origins WHERE item=? AND kind='book-writing'").get(item);
const readingCategory = '阅读记录';
const isCollection = "NOT EXISTS (SELECT 1 FROM item_origins w WHERE w.item=items.id AND w.kind='book-writing')";

const {
  importDefinition, previewWritings, commitWritings, selectedBookVersion, addCatalogItem,
  importPlan, originsForRepair, repairImportedItems, commitCollectionImport,
} = createCollectionImports({
  db, registryFor, owned, readingCategory, picture, itemValues, addItem, catalogType, saveWithCatalog, insertReference, requireCapability,
});
const { bookGroups, groupBooks, saveBookGroup, editionGroups, saveEditionGroup } = createBooks({
  db, owned, isBookGroup, syncCitations, itemValues, addItem, importDefinition,
});
const {
  unassignedReadings, bookReadings, readingBooks, assignReading, saveBookWriting, readingLinks: allReadingLinks, readingContext: normalizeReadingContext,
} = createReadingRecords({ db, owned, readingCategory, itemValues, addItem });
const writingMaterials = createWritingMaterials({db,readingLinks:allReadingLinks});
const questions=createQuestions({db,owned,requireCapability,materials:writingMaterials});
const writingHistory=createWritingHistory({db,owned,requireCapability});
const { filmViewings, ticketTemplate, saveFilmViewing } = createFilms({ db, owned, picture });

function relationship(a, b) {
  return db.prepare('SELECT * FROM friendships WHERE first=? AND second=?').get(...[a, b].sort());
}

function canRead(row, viewer) {
  return viewer === row.owner || (row.type!==QUESTION_TYPE && !readingOrigin(row.id) && (row.visibility === 'public' ||
    (viewer && row.visibility === 'friends' && relationship(viewer, row.owner)?.accepted)));
}

function forReader(item, viewer) {
  if(!(viewer&&owned(viewer,item.id)))item={...item,discussionTargets:[]};
  item = { ...item, body: item.body.replace(/\/api\/writing-images\/([0-9a-f-]{36})/g, `/api/items/${item.id}/images/$1`) };
  if (item.reviewTarget && !(viewer && owned(viewer,item.id))) item = { ...item, reviewTarget: '' };
  const ids = [...new Set(documentLinks(item.body, item.bodyFormat).map(link => link.id).filter(Boolean))];
  if (!ids.length) return item;
  const rows = db.prepare('SELECT id, owner, visibility FROM items WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify(ids));
  const allowed = new Set(rows.filter(row => canRead(row, viewer)).map(row => row.id));
  return { ...item, body: redactDocumentLinks(item.body, item.bodyFormat, allowed) };
}

function syncCitations(owner, item) {
  const { body, body_format } = db.prepare('SELECT body, body_format FROM items WHERE id=?').get(item);
  const distinct = new Map();
  for (const link of documentLinks(body, body_format)) if (link.id && link.id !== item && !distinct.has(link.id)) distinct.set(link.id, link.label);
  db.prepare('DELETE FROM item_citations WHERE source=?').run(item);
  if (!distinct.size) return;
  const targets = db.prepare('SELECT id FROM items WHERE owner=? AND id IN (SELECT value FROM json_each(?))').all(owner, JSON.stringify([...distinct.keys()]));
  const add = db.prepare('INSERT INTO item_citations VALUES (?, ?, ?)');
  for (const target of targets) add.run(item, target.id, distinct.get(target.id));
}

function cover(row, res) {
  const media = db.prepare('SELECT cover, cover_mime FROM items WHERE id=?').get(row.id);
  check(media?.cover, '封面不存在', 404);
  res.writeHead(200, { 'Content-Type': media.cover_mime, 'Cache-Control': 'private, no-store' });
  res.end(media.cover);
}

function picture(data, sizeLimit = 2_000_000, limitMessage = '封面需小于 2 MB') {
  if (data === null) return [null, null];
  const match = typeof data === 'string' && /^data:(image\/(?:png|webp|jpeg));base64,([a-z0-9+/=]+)$/i.exec(data);
  check(match, '请上传 JPG、PNG 或 WebP 图片');
  const bytes = Buffer.from(match[2], 'base64');
  check(bytes.length > 12 && bytes.length <= sizeLimit, limitMessage);
  const mime = match[1].toLowerCase();
  const valid = {
    'image/png': bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a',
    'image/jpeg': bytes.subarray(0, 3).toString('hex') === 'ffd8ff',
    'image/webp': bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP',
  };
  check(valid[mime], '图片格式与内容不匹配');
  return [mime, bytes];
}

const longform = createLongform({db,owned});

function itemValues(body, old, owner, registry) {
  const title = string(body.title ?? old?.title, 150, '标题', true);
  const type = string(body.type ?? old?.type, 81, '类型');
  let category = string(body.category ?? old?.category, 48, '分类') || '随记';
  let fields = {};
  let displayFields = [];
  if (type) {
    const definition = (registry ?? registryFor(owner)).get(COLLECTION_TYPE, type, true);
    check(type === old?.type || definition?.enabled, '请选择已启用的收藏类型');
    if (definition?.enabled) {
      category = definition.name;
      const prior = old?.type === type ? JSON.parse(old.fields) : {};
      let inputs = body.fields ?? prior;
      if (body.fieldChanges !== undefined) {
        const changes = body.fieldChanges;
        check(old?.type === type && body.fields === undefined && changes && typeof changes === 'object' && !Array.isArray(changes) &&
          Object.keys(changes).every(id => definition.fields.some(field => field.id === id)), '收藏字段已变化，请重新打开编辑');
        inputs = { ...prior, ...changes };
      }
      if (type === 'liucang-essays/essay' && inputs.kind === undefined) inputs = { ...inputs, kind: 'article' };
      fields = fieldValues(inputs, definition.fields);
      displayFields = projectFields(fields, definition.fields);
    } else if (old?.type === type) {
      check(body.fieldChanges === undefined, '收藏类型已停用，请重新打开编辑');
      category = old.category;
      fields = JSON.parse(old.fields);
      displayFields = old.display_fields ? JSON.parse(old.display_fields) : projectFields(fields, definition?.fields);
    }
  }
  if (old?.type===QUESTION_TYPE)check(type===QUESTION_TYPE,'问题页保留独立类型，请另建文稿');
  if (old?.type && old.type !== type) {
    check(!db.prepare('SELECT 1 FROM work_reviews WHERE target=?').get(old.id), '这部作品已有评论关联，请先调整评论的评价对象再更改收藏类型', 409);
    check(old.type !== IMPORT_TARGETS.book.type, '已有官方书籍保留其类型，以保留阅读记录、分组与版本关系', 409);
    check(old.type !== IMPORT_TARGETS.film.type, '已有官方电影保留其类型，以保留观影记录', 409);
    check(Object.entries(JSON.parse(old.fields)).every(([key, value]) => fields[key] === value),
      '切换收藏类型会丢失已有字段，请保留原类型或另建收藏', 409);
  }
  longform.validate(owner,type,fields,old,body);
  reviews.validate(owner,body,old,type,fields);
  questions.validate(owner,body,old,type);
  const tags = body.tags ?? (old ? JSON.parse(old.tags) : []);
  check(Array.isArray(tags) && tags.length <= 12, '最多添加 12 个标签');
  const status = body.status ?? old?.status ?? 'none';
  const visibility = body.visibility ?? old?.visibility ?? 'private';
  if(type===QUESTION_TYPE){check(visibility==='private','问题页仅自己可见');requireCapability(owner,'questions');}
  const recorded = body.recorded ?? old?.recorded ?? now().slice(0, 10);
  check(statuses.includes(status) && visibilities.includes(visibility) && date(recorded), '请检查日期、状态和可见范围');
  const content = body.body ?? old?.body ?? '';
  const format = body.bodyFormat ?? old?.body_format ?? PLAIN_TEXT;
  check(typeof content === 'string' && content.length <= MAX_BODY_LENGTH, `正文必须是 ${MAX_BODY_LENGTH.toLocaleString('zh-CN')} 字以内的文本`);
  check(typeof format === 'string' && (Object.hasOwn(DOCUMENT_FORMATS, format) || (format === old?.body_format && content === old.body)), '当前宿主无法保存该正文格式');
  return [title, category, type, JSON.stringify(fields), content, url(body.source ?? old?.source),
    JSON.stringify([...new Set(tags.map(tag => string(tag, 24, '标签', true)))]), status, visibility, recorded, format, JSON.stringify(displayFields)];
}

function addItem(owner, values, image = null) {
  const item = id();
  const timestamp = now();
  db.prepare(`INSERT INTO items
    (id, owner, title, category, type, fields, body, source, tags, status, visibility, recorded, body_format, display_fields, created, updated, cover_mime, cover)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(item, owner, ...values, timestamp, timestamp, ...picture(image));
  syncCitations(owner, item);
  return item;
}

function catalogType(owner, key) {
  const type = registryFor(owner).get(COLLECTION_TYPE, key);
  const binding = catalogForType(type);
  check(binding, '请先选择支持资料库检索的收藏类型');
  return binding;
}

function saveWithCatalog(owner, type, body, write) {
  const selected = body.catalogRefs ?? (body.catalogRef === undefined ? [] : [body.catalogRef]);
  check(Array.isArray(selected) && selected.length <= 12, '一次最多保存 12 条资料库来源');
  const binding = selected.length ? catalogType(owner, type) : null;
  const refs = selected.map(ref => ({ ...catalogReference(ref?.provider, ref?.id, ref?.title, binding.kind, ref?.url), facts: ref.facts }));
  db.exec('BEGIN IMMEDIATE');
  try {
    const item = write();
    for (const ref of refs) insertReference(item, ref);
    db.exec('COMMIT');
    return item;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function insertReference(item, ref) {
  const facts = Object.fromEntries(['creator', 'edition', 'isbn', 'year', 'summary', 'match', 'region', 'genres', 'runtime', 'alternate', 'synopsisLine'].flatMap(key => {
    const value = ref.facts?.[key];
    if (typeof value === 'string' && value.trim()) return [[key, value.trim().slice(0, key === 'summary' ? 160 : 2000)]];
    if (Number.isInteger(value) && key === 'year' && value >= 0 && value <= 9999) return [[key, value]];
    return [];
  }));
  db.prepare(`INSERT INTO item_catalog_refs (item, provider, external_id, title, source_name, url, facts) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(item, provider, external_id) DO UPDATE SET facts=CASE WHEN ? THEN json_patch(item_catalog_refs.facts,excluded.facts)
      ELSE json_patch(excluded.facts,item_catalog_refs.facts) END,
    source_name=CASE WHEN excluded.provider='douban' AND json_extract(excluded.facts,'$.isbn') IS NOT NULL THEN excluded.source_name ELSE item_catalog_refs.source_name END`)
    .run(item, ref.provider, ref.id, ref.title, ref.name, ref.url, JSON.stringify(facts), ref.refresh ? 1 : 0);
}

function people(owner) {
  return db.prepare(`SELECT u.id, u.handle, u.name, f.sender, f.accepted FROM friendships f
    JOIN users u ON u.id=CASE WHEN f.first=? THEN f.second ELSE f.first END
    WHERE f.first=? OR f.second=? ORDER BY u.name`).all(owner, owner, owner)
    .map(row => ({ id: row.id, handle: row.handle, name: row.name, state: row.accepted ? 'friend' : row.sender === owner ? 'sent' : 'received' }));
}

function inbox(owner) {
  return db.prepare(`SELECT s.id, s.created, COALESCE(json_extract(s.snapshot, '$.item.title'), i.title) AS title,
    json_extract(s.snapshot, '$.message') AS message, u.name FROM shares s
    JOIN items i ON i.id=s.item JOIN users u ON u.id=i.owner
    JOIN friendships f ON f.first=min(i.owner,s.recipient) AND f.second=max(i.owner,s.recipient) AND f.accepted=1
    WHERE s.recipient=? AND NOT EXISTS (SELECT 1 FROM item_origins w WHERE w.item=i.id AND w.kind='book-writing')
    ORDER BY s.created DESC`).all(owner);
}

function shareById(key, viewer) {
  const share = db.prepare('SELECT id, item, recipient, snapshot, snapshot_mime FROM shares WHERE id=?').get(key);
  const row = share && db.prepare(`SELECT ${itemColumns}, (SELECT name FROM users WHERE users.id=items.owner) AS author FROM items WHERE id=?`).get(share.item);
  check(row && !readingOrigin(row.id) && (!share.recipient || row.owner === viewer || (share.recipient === viewer && relationship(row.owner, viewer)?.accepted)), '分享不存在或无法访问', 404);
  return { row, share };
}

function createShare(owner, row, body) {
  check(row.type!==QUESTION_TYPE,'问题页仅供自己使用，不能分享',409);
  const recipient = body.recipient ?? null;
  check(recipient === null || (typeof recipient === 'string' && relationship(owner, recipient)?.accepted), '请选择已添加的好友');
  const share = id();
  let snapshot = null;
  let media;
  if (body.card !== undefined) {
    check(registryFor(owner).list(SHARE_CARD).length, '请先启用好友分享插件');
    const { parts, message } = body.card ?? {};
    check(Array.isArray(parts) && parts.length <= Object.keys(SHARE_PARTS).length && parts.every(part => typeof part === 'string' && Object.hasOwn(SHARE_PARTS, part)), '请选择有效的展示内容');
    const item = projectShare(serialize(row), parts);
    if (item.cover && row.cover_mime) {
      media = db.prepare('SELECT cover, cover_mime FROM items WHERE id=?').get(row.id);
      item.cover = `/api/shared/${share}/cover`;
    }
    snapshot = JSON.stringify({ item, message: string(message, 220, '附言') });
  }
  db.prepare('INSERT INTO shares (id, item, recipient, created, snapshot, snapshot_mime, snapshot_cover) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(share, row.id, recipient, now(), snapshot, media?.cover_mime ?? null, media?.cover ?? null);
  return { id: share, path: `/s/${share}` };
}

// Match a specific source edition. A manual assignment takes precedence over source matching.
export function linkLists(owner, item) {
  const outgoing = db.prepare(`SELECT i.id, i.title, i.category, i.recorded, l.label, l.kind FROM (${allLinks}) l
    JOIN items i ON i.id=l.target WHERE l.source=? AND i.owner=? ORDER BY l.kind, i.title, i.id`).all(item, owner);
  const incoming = db.prepare(`SELECT i.id, i.title, i.category, i.recorded, l.label, l.kind FROM (${allLinks}) l
    JOIN items i ON i.id=l.source WHERE l.target=? AND i.owner=? ORDER BY l.kind, i.title, i.id`).all(item, owner);
  const { body, body_format } = db.prepare('SELECT body, body_format FROM items WHERE id=?').get(item);
  const urls = new Map();
  for (const link of documentLinks(body, body_format)) if (!link.id && !urls.has(link.url)) urls.set(link.url, link.label);
  const origins = db.prepare('SELECT provider, rating, reading_context FROM item_origins WHERE owner=? AND item=?').all(owner, item)
    .map(({ reading_context, ...origin }) => ({ ...origin, readingContext: JSON.parse(reading_context) }));
  const catalogRefs = db.prepare(`SELECT provider, external_id AS id, title, source_name AS name, url, facts FROM item_catalog_refs WHERE item=?
    ORDER BY CASE WHEN provider=? THEN 0 WHEN provider='douban' THEN 1 ELSE 2 END, provider, title`).all(item, origins[0]?.provider ?? '')
    .map(ref => ({ ...ref, facts: JSON.parse(ref.facts) }));
  const writings = owned(owner, item)?.type === IMPORT_TARGETS.book.type ? bookReadings(owner, item) : [];
  const writtenFor = readingOrigin(item) ? readingBooks(owner, item) : [];
  const viewings = owned(owner, item)?.type === IMPORT_TARGETS.film.type ? filmViewings(owner, item) : [];
  return { outgoing, incoming, external: [...urls].map(([url, label]) => ({ url, label })), origins, catalogRefs, writings, writtenFor, viewings, ...reviews.links(owner,item),...questions.links(owner,item) };
}

const allLinks = `SELECT source, target, label, 'body' AS kind FROM item_citations
  UNION ALL SELECT l.source, l.target, l.label, 'legacy' AS kind FROM item_links l
  WHERE NOT EXISTS (SELECT 1 FROM item_citations c WHERE c.source=l.source AND c.target=l.target)`;

async function api(req, res, address) {
  const path = address.pathname;
  const method = req.method;
  if (path === '/api/v1/items' && method === 'GET') {
    const auth = /^Bearer ([a-zA-Z0-9_-]{43})$/.exec(req.headers.authorization ?? '');
    const token = auth && db.prepare('SELECT * FROM tokens WHERE hash=? AND expires>?').get(digest(auth[1]), now());
    check(token, '访问密钥无效或已过期', 401);
    const params = address.searchParams;
    const from = params.get('from') ?? '0000-01-01';
    const to = params.get('to') ?? '9999-12-31';
    const offset = Number(params.get('offset') ?? 0);
    const limit = Number(params.get('limit') ?? 100);
    check(date(from) && date(to) && from <= to, '请使用有效的日期范围');
    check(Number.isSafeInteger(offset) && offset >= 0 && Number.isInteger(limit) && limit >= 1 && limit <= 200, '分页参数无效');
    const category = string(params.get('category') ?? undefined, 48, '分类');
    const rows = db.prepare(`SELECT ${itemColumns} FROM items WHERE owner=? AND recorded BETWEEN ? AND ?
      AND (visibility='public' OR ?=1) AND (type<>'liucang-questions/question' OR ?=1) AND (?='' OR category=?) AND demo=0 AND ${isCollection}
      ORDER BY recorded DESC, created DESC, id LIMIT ? OFFSET ?`).all(token.owner, from, to, token.private, token.private, category, category, limit + 1, offset);
    const registry = token.notes ? registryFor(token.owner) : null;
    const items = rows.slice(0, limit).map(row => {
      const { id, title, category, type, source, status, visibility, recorded, created, updated } = row;
      const notes = token.notes ? forReader(serialize(row, undefined, registry), token.private ? token.owner : undefined) : null;
      return { id, title, category, type, source, tags: JSON.parse(row.tags), status, visibility, recorded, created, updated,
        ...(notes ? { body: notes.body, bodyFormat: notes.bodyFormat, fields: notes.fields, displayFields: notes.displayFields } : {}) };
    });
    return json(res, { items, nextOffset: rows.length > limit ? offset + limit : null });
  }

  let user = currentUser(req);
  if (path === '/api/session' && method === 'POST') {
    const body = await input(req);
    user = currentUser(req);
    if (body.action === 'guest') {
      check(!user, '请先退出当前账户');
      if (interview) {
        interviewSessions.sweep();
        check(interviewSessions.active() < 32, '体验空间暂满，请稍后重试', 429);
      }
      const guest = interview ? createInterviewGuest({db, official, itemValues, addItem, reviews, questions, assignReading, rooms, root}) : createGuest(db);
      return json(res, { user: profile(setSession(req, res, guest)) }, 201);
    }
    const handle = string(body.handle, 24, '用户名', true).toLowerCase();
    const password = string(body.password, 128, '密码', true);
    check(/^[a-z0-9_-]{3,24}$/.test(handle) && password.length >= 8, '用户名需为 3–24 位字母、数字、下划线或连字符，密码至少 8 位');
    const byHandle = db.prepare('SELECT * FROM users WHERE handle=?').get(handle);
    if (body.action === 'register') {
      if (interview) check(user, '请先进入临时体验空间', 401);
      check(!user?.handle, '请先退出当前账户');
      check(!byHandle, '这个用户名已被使用', 409);
      const name = string(body.name, 32, '昵称') || handle;
      const hash = passwordHash(password);
      if (user) db.prepare('UPDATE users SET handle=?, name=?, password=? WHERE id=?').run(handle, name, hash, user.id);
      else {
        user = { id: id(), theme: '' };
        db.prepare('INSERT INTO users (id, handle, name, password) VALUES (?, ?, ?, ?)').run(user.id, handle, name, hash);
      }
      return json(res, { user: profile(setSession(req, res, { ...user, handle, name })) }, 201);
    }
    check(body.action === 'login', '未知的账户操作');
    check(!interview, '面试体验空间会在退出后清空，请重新进入体验', 403);
    check(byHandle && passwordMatches(password, byHandle.password), '用户名或密码不正确', 401);
    return json(res, { user: profile(setSession(req, res, byHandle)) });
  }
  if (path === '/api/session' && method === 'DELETE') {
    if (interview && user) interviewSessions.leave(user.id);
    else db.prepare('DELETE FROM sessions WHERE hash=?').run(session(req));
    if (interview) res.setHeader('Clear-Site-Data', '"storage"');
    res.setHeader('Set-Cookie', `${cookieName}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${process.env.LIUCANG_SECURE_COOKIE === '1' ? '; Secure' : ''}`);
    return json(res, {});
  }
  if (path === '/api/bootstrap' && method === 'GET') return json(res, { user: user ? profile(user) : null, ...(interview ? {interview:true} : {}) });

  const writingImage = /^\/api\/writing-images\/([0-9a-f-]{36})$/.exec(path);
  const attachedImage = /^\/api\/(items|shared)\/([0-9a-f-]{36})\/images\/([0-9a-f-]{36})$/.exec(path);
  if (method === 'GET' && (writingImage || attachedImage)) {
    const imageId=writingImage?.[1] || attachedImage[3];
    const media=db.prepare('SELECT * FROM writing_images WHERE id=?').get(imageId);
    check(media,'图片不存在',404);
    if (writingImage) check(user?.id === media.owner,'图片不存在',404);
    else {
      let source, owner;
      if (attachedImage[1] === 'shared') {
        const {row,share}=shareById(attachedImage[2],user?.id);
        source=share.snapshot ? JSON.parse(share.snapshot).item.body : row.body; owner=row.owner;
      } else {
        const row=db.prepare('SELECT * FROM items WHERE id=?').get(attachedImage[2]);
        check(row && canRead(row,user?.id),'图片不存在',404); source=row.body; owner=row.owner;
      }
      check(owner === media.owner && source?.includes(`/api/writing-images/${imageId}`),'图片不存在',404);
    }
    res.writeHead(200,{'Content-Type':media.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}); return res.end(media.bytes);
  }

  const shared = /^\/api\/shared\/([a-z0-9-]+)(\/cover)?$/.exec(path);
  if (shared && method === 'GET') {
    const { row, share } = shareById(shared[1], user?.id);
    if (shared[2]) {
      if (!share.snapshot) return cover(row, res);
      const media = share.snapshot_mime && db.prepare('SELECT snapshot_cover FROM shares WHERE id=?').get(share.id);
      check(media?.snapshot_cover, '封面不存在', 404);
      res.writeHead(200, { 'Content-Type': share.snapshot_mime, 'Cache-Control': 'private, no-store' });
      return res.end(media.snapshot_cover);
    }
    const payload = share.snapshot ? JSON.parse(share.snapshot) : { item: serialize(row, `${path}/cover`) };
    payload.item = { ...payload.item, body: payload.item.body.replace(/\/api\/writing-images\/([0-9a-f-]{36})/g, `/api/shared/${share.id}/images/$1`) };
    return json(res, { author: row.author, ...payload, item: forReader(payload.item, user?.id), ...readerPresentation(user) });
  }
  const reading = /^\/api\/items\/([a-z0-9-]+)\/read$/.exec(path);
  if (reading && method === 'GET') {
    const row = db.prepare(`SELECT ${itemColumns} FROM items WHERE id=?`).get(reading[1]);
    check(row && canRead(row, user?.id), '该收藏不存在或当前不可访问', 404);
    const personal = user?.id === row.owner;
    const origin = personal && readingOrigin(row.id);
    const item = serialize(origin ? { ...row, category: readingCategory, visibility: 'private' } : row);
    return json(res, { item: forReader(item, user?.id), ...readerPresentation(user),
      ...(origin ? { readingContext: JSON.parse(origin.reading_context), writtenFor: readingBooks(row.owner, row.id),addenda:writingHistory.addenda(row.owner,row.id).addenda } : {}),
      ...(personal && row.type === IMPORT_TARGETS.book.type ? { writings: bookReadings(row.owner, row.id) } : {}),
      ...(isBookGroup(row.id) ? { groupBooks: groupBooks(row.owner, row.id) } : {}) });
  }
  const photo = /^\/api\/items\/([a-z0-9-]+)\/cover$/.exec(path);
  if (photo && method === 'GET') {
    const row = db.prepare('SELECT id, owner, visibility FROM items WHERE id=?').get(photo[1]);
    check(row && canRead(row, user?.id), '封面不存在', 404);
    return cover(row, res);
  }
  check(user, '请先登录', 401);
  const owner = user.id;
  if (path === '/api/longform/reorder' && method === 'POST') {
    const body = await input(req);
    const definition = registryFor(owner).get(COLLECTION_TYPE,LONGFORM_CHAPTER);
    check(definition,'请先启用长篇著作插件',409);
    longform.reorder(owner,body,definition);
    return json(res,{});
  }
  if (path === '/api/agent/complete' && method === 'POST') {
    requireCapability(owner, 'agent');
    const body = await input(req, 250000);
    check(Array.isArray(body.scripts) && body.scripts.length <= 12 && new Set(body.scripts).size === body.scripts.length, '子工具列表无效');
    const registry = registryFor(owner);
    const scripts = body.scripts.map(key => {
      const tool = registry.get(SCRIPT_TOOL, key);
      check(tool, '子工具已停用、缺少依赖或不存在', 409);
      return tool;
    });
    if (body.research) requireCapability(owner, 'research');
    const tools = [...AGENT_TOOLS, ...(body.research ? [RESEARCH_TOOL] : []), ...scripts.map(scriptDefinition)];
    const controller = new AbortController();
    const cancel = () => controller.abort();
    res.on('close', cancel);
    try {
      const result = await completeAgent(body, tools, { signal: controller.signal });
      requireCapability(owner, 'agent');
      return json(res, result);
    } finally { res.off('close', cancel); }
  }

  if (path === '/api/writing-images' && method === 'GET') return json(res,{images:db.prepare('SELECT id,created FROM writing_images WHERE owner=? ORDER BY created DESC LIMIT 60').all(owner).map(row=>({...row,url:`/api/writing-images/${row.id}`}))});
  if (writingImage && method === 'DELETE') {
    const media=db.prepare('SELECT id FROM writing_images WHERE id=? AND owner=?').get(writingImage[1],owner);
    check(media,'图片不存在',404);
    const token=`%/api/writing-images/${media.id}%`;
    const used=db.prepare('SELECT 1 FROM items WHERE body LIKE ? UNION ALL SELECT 1 FROM writing_drafts WHERE payload LIKE ? UNION ALL SELECT 1 FROM shares WHERE snapshot LIKE ? UNION ALL SELECT 1 FROM writing_history WHERE body LIKE ? UNION ALL SELECT 1 FROM reading_addenda WHERE anchor_body LIKE ? LIMIT 1').get(token,token,token,token,token);
    check(!used,'图片仍被文稿、草稿、历史版本、补记原稿或分享引用，请先移除引用',409);
    db.prepare('DELETE FROM writing_images WHERE id=? AND owner=?').run(media.id,owner); return json(res,{});
  }
  if (path === '/api/writing-images' && method === 'POST') {
    const body=await input(req,7_000_000);
    const [mime,bytes]=picture(body.image,5_000_000,'图片需小于 5 MB');
    check(bytes,'请选择图片');
    const total=db.prepare('SELECT coalesce(sum(length(bytes)),0) AS size FROM writing_images WHERE owner=?').get(owner).size;
    check(total+bytes.length <= 200_000_000,'文稿图片空间已达 200 MB 上限');
    const key=id(); db.prepare('INSERT INTO writing_images VALUES (?,?,?,?,?)').run(key,owner,mime,bytes,now());
    return json(res,{url:`/api/writing-images/${key}`},201);
  }
  if(path==='/api/room-assets' && method==='GET')return json(res,{assets:roomAssetStore.list(owner)});
  if(path==='/api/room-assets' && method==='POST')return json(res,roomAssetStore.upload(owner,await input(req,17_000_000)),201);
  const roomAsset=/^\/api\/room-assets\/([a-f0-9-]{36})$/.exec(path);
  if(roomAsset && method==='GET'){const a=roomAssetStore.get(owner,roomAsset[1]);res.writeHead(200,{'Content-Type':a.mime,'Content-Length':a.bytes.length,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});return res.end(a.bytes);}
  if(roomAsset && method==='DELETE'){roomAssetStore.remove(owner,roomAsset[1]);return json(res,{});}
  if (path === '/api/room' && method === 'GET') return json(res, rooms.read(owner));
  if (path === '/api/room' && method === 'PUT') return json(res, rooms.save(owner, await input(req, 100000)));
  if (path === '/api/cloud-sync/native' && method === 'GET') return json(res,{connections:cloudSync.nativeStatus(owner)});
  if (path === '/api/cloud-sync/native' && method === 'POST') {
    const result=cloudSync.nativeBegin(owner,await input(req,20000),`${process.env.LIUCANG_SECURE_COOKIE==='1'?'https':'http'}://${req.headers.host}`);
    res.setHeader('Set-Cookie',`liucang_sync_oauth_state=${new URL(result.url).searchParams.get('state')}; Path=/cloud-sync/oauth/callback; HttpOnly; SameSite=Lax; Max-Age=600${process.env.LIUCANG_SECURE_COOKIE==='1'?'; Secure':''}`);
    return json(res,result);
  }
  if (path === '/api/cloud-sync/native' && method === 'DELETE') return json(res,cloudSync.nativeDisconnect(owner,(await input(req)).provider));
  if (path === '/api/cloud-sync/auto' && method === 'GET') return json(res, cloudSync.autoStatus(owner));
  if (path === '/api/cloud-sync/auto' && method === 'PUT') return json(res, await cloudSync.configureAuto(owner,await input(req,20000)));
  if (path === '/api/cloud-sync/now' && method === 'POST') return json(res, await cloudSync.syncNow(owner));
  if (path === '/api/cloud-sync/resolve' && method === 'POST') return json(res, cloudSync.resolve(owner,await input(req,20000)));
  if (path === '/api/cloud-sync/settings' && method === 'GET') return json(res, cloudSync.settings(owner));
  if (path === '/api/cloud-sync/settings' && method === 'PUT') return json(res, cloudSync.save(owner,await input(req)));
  const cloudOperation = /^\/api\/cloud-sync\/(list|upload|preview|commit)$/.exec(path);
  if (cloudOperation && method === 'POST') return json(res, await cloudSync[cloudOperation[1]](owner,await input(req,20000)));
  if (path === '/api/lan-sync/offer' && method === 'POST') return json(res, await lanSync.offer(owner));
  if (path === '/api/lan-sync/offer' && method === 'DELETE') { await lanSync.stop(owner); return json(res, {}); }
  if (path === '/api/lan-sync/preview' && method === 'POST') return json(res, await lanSync.preview(owner, await input(req)));
  if (path === '/api/lan-sync/commit' && method === 'POST') return json(res, lanSync.commit(owner, await input(req)));
  const exportDraft = /^\/api\/export-drafts(?:\/([0-9a-f-]{36}))?$/.exec(path);
  if (exportDraft) {
    const key = exportDraft[1];
    const columns = 'id, title, scope, template, updated';
    if (method === 'GET' && !key) {
      return json(res, { drafts: db.prepare(`SELECT ${columns} FROM export_drafts WHERE owner=? ORDER BY updated DESC, id`).all(owner) });
    }
    if (method === 'GET') {
      const row = db.prepare(`SELECT ${columns}, payload FROM export_drafts WHERE owner=? AND id=?`).get(owner, key);
      check(row, '草稿不存在', 404);
      return json(res, { draft: { ...row, payload: JSON.parse(row.payload) } });
    }
    if ((method === 'POST' && !key) || (method === 'PUT' && key)) {
      const body = await input(req, 48 * 1024 * 1024);
      const title = string(body.title, 100, '草稿标题', true);
      const scope = string(body.scope, 240, '收藏类型', true);
      const template = body.template;
      check(['annual', 'ranking'].includes(template) && body.payload?.version === 1 &&
        Array.isArray(body.payload.selected), '草稿格式不正确');
      const payload = JSON.stringify(body.payload);
      const updated = now();
      const draft = { id: key || id(), title, scope, template, updated };
      if (key) {
        const change = db.prepare('UPDATE export_drafts SET title=?, scope=?, template=?, updated=?, payload=? WHERE owner=? AND id=?')
          .run(title, scope, template, updated, payload, owner, key);
        check(change.changes, '草稿不存在', 404);
      } else {
        db.prepare('INSERT INTO export_drafts (id, owner, title, scope, template, updated, payload) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(draft.id, owner, title, scope, template, updated, payload);
      }
      return json(res, { draft }, key ? 200 : 201);
    }
    if (method === 'DELETE' && key) {
      check(db.prepare('DELETE FROM export_drafts WHERE owner=? AND id=?').run(owner, key).changes, '草稿不存在', 404);
      return json(res, {});
    }
  }

  if (path === '/api/documents/preview' && method === 'POST') {
    if (['pdf', 'docx'].includes(address.searchParams.get('kind'))) requireCapability(owner, 'documents');
    const { previewDocument } = await import('./document-import.mjs');
    return json(res, await previewDocument(req, address.searchParams.get('kind')));
  }
  if (path === '/api/tickets/ocr' && method === 'POST') {
    requireCapability(owner, 'ticket-ocr');
    const { recognizeTicket } = await import('./ticket-ocr.mjs');
    return json(res, await recognizeTicket(req));
  }
  const ticketTemplates = /^\/api\/ticket-templates(?:\/([a-f0-9-]{36}))?$/.exec(path);
  if (ticketTemplates) {
    const existing = ticketTemplates[1];
    if (!existing && method === 'GET') {
      const rows = db.prepare('SELECT id,spec FROM ticket_templates WHERE owner=? ORDER BY rowid').all(owner);
      return json(res, { templates: rows.map(row => ({ id: row.id, ...JSON.parse(row.spec) })) });
    }
    if ((!existing && method === 'POST') || (existing && method === 'PATCH')) {
      const spec = ticketTemplate(await input(req));
      const key = existing || id();
      if (existing) check(db.prepare('UPDATE ticket_templates SET spec=? WHERE id=? AND owner=?')
        .run(JSON.stringify(spec), key, owner).changes, '票根模板不存在', 404);
      else db.prepare('INSERT INTO ticket_templates VALUES (?,?,?)').run(key, owner, JSON.stringify(spec));
      return json(res, { template: { id: key, ...spec } }, existing ? 200 : 201);
    }
    if (existing && method === 'DELETE') {
      check(db.prepare('DELETE FROM ticket_templates WHERE id=? AND owner=?').run(existing, owner).changes, '票根模板不存在', 404);
      return json(res, {});
    }
  }

  if (path === '/api/preferences' && method === 'GET') {
    const shelfPreferences = Object.fromEntries(db.prepare('SELECT scope, settings FROM shelf_preferences WHERE owner=?').all(owner)
      .map(({ scope, settings }) => [scope, JSON.parse(settings)]));
    const layoutPreferences = Object.fromEntries(db.prepare('SELECT scope, layout FROM layout_preferences WHERE owner=?').all(owner)
      .map(({ scope, layout }) => [scope, layout]));
    const homeQuote = db.prepare('SELECT text, author, source FROM home_inscriptions WHERE owner=?').get(owner) || null;
    const categoryCovers = Object.fromEntries(db.prepare('SELECT scope, revision FROM category_covers WHERE owner=?').all(owner)
      .map(({ scope, revision }) => [scope, `/api/category-cover?scope=${encodeURIComponent(scope)}&v=${revision}`]));
    const categoryPicks = Object.fromEntries(db.prepare('SELECT scope, items FROM category_picks WHERE owner=?').all(owner)
      .map(({ scope, items }) => [scope, JSON.parse(items)]));
    return json(res, { reading: readingPreferences(owner), shelfPreferences, layoutPreferences, homeQuote, categoryCovers, categoryPicks, presentationPreferences: Object.fromEntries(db.prepare('SELECT target,provider FROM presentation_preferences WHERE owner=?').all(owner).map(row=>[row.target,row.provider])) });
  }
  if (path === '/api/category-cover' && method === 'GET') {
    const scope = new URL(req.url, 'http://localhost').searchParams.get('scope');
    const media = db.prepare('SELECT mime, bytes FROM category_covers WHERE owner=? AND scope=?').get(owner, scope || '');
    check(media, '分类封面不存在', 404);
    res.writeHead(200, { 'Content-Type': media.mime, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    return res.end(media.bytes);
  }
  if (path === '/api/category-cover' && method === 'PUT') {
    const body = await input(req);
    const scope = body?.scope;
    requireCategoryScope(owner, scope);
    if (body.image === null) {
      db.prepare('DELETE FROM category_covers WHERE owner=? AND scope=?').run(owner, scope);
      return json(res, { scope, cover: null });
    }
    const [mime, bytes] = picture(body.image);
    const revision = id();
    db.prepare(`INSERT INTO category_covers (owner,scope,mime,bytes,revision) VALUES (?,?,?,?,?)
      ON CONFLICT(owner,scope) DO UPDATE SET mime=excluded.mime,bytes=excluded.bytes,revision=excluded.revision`).run(owner, scope, mime, bytes, revision);
    return json(res, { scope, cover: `/api/category-cover?scope=${encodeURIComponent(scope)}&v=${revision}` });
  }
  if (path === '/api/category-picks' && method === 'PUT') {
    const body = await input(req);
    const scope = body?.scope, picks = body?.items;
    requireCategoryScope(owner, scope);
    check(Array.isArray(picks) && picks.length <= 6 && picks.every(value => typeof value === 'string') && new Set(picks).size === picks.length, '每类最多选择 6 件不同的作品');
    for (const item of picks) {
      const row = db.prepare('SELECT id,type,category FROM items WHERE owner=? AND id=?').get(owner, item);
      check(row && !readingOrigin(row.id) && (row.type ? `type:${row.type}` : `category:${row.category}`) === scope, '请选择此分类中已有的收藏');
    }
    db.prepare(`INSERT INTO category_picks (owner,scope,items) VALUES (?,?,?)
      ON CONFLICT(owner,scope) DO UPDATE SET items=excluded.items`).run(owner, scope, JSON.stringify(picks));
    return json(res, { scope, items: picks });
  }
  if (path === '/api/presentation-preferences' && method === 'PUT') {
    const body = await input(req);
    check(['home','reader'].includes(body?.target) && typeof body?.provider === 'string', '展示设置无效');
    if (body.provider) {
      const entry = registryFor(owner).get(PRESENTATION_EXTENSION, body.provider);
      check(entry && entry.target === body.target && entry.apiVersion === 1, '扩展未启用、依赖未就绪或目标不兼容', 409);
    }
    db.prepare(`INSERT INTO presentation_preferences (owner,target,provider) VALUES (?,?,?)
      ON CONFLICT(owner,target) DO UPDATE SET provider=excluded.provider`).run(owner, body.target, body.provider);
    return json(res, {target:body.target,provider:body.provider});
  }
  if (path === '/api/presentation/prepare' && method === 'GET') {
    const params=new URL(req.url,'http://localhost').searchParams;
    const target=params.get('target');
    check(['home','reader'].includes(target),'展示目标无效');
    const selected=db.prepare('SELECT provider FROM presentation_preferences WHERE owner=? AND target=?').get(owner,target);
    const entry=registryFor(owner).get(PRESENTATION_EXTENSION,selected?.provider);
    check(entry && entry.target===target && entry.apiVersion===1,'扩展已停用、已撤回选择或依赖不可用',409);
    return json(res,{key:entry.key,stamp:digest(JSON.stringify(entry)),...(params.get('check')==='1'?{}:{entry})});
  }
  if (path === '/api/home-inscription' && method === 'PUT') {
    const body = await input(req);
    check(body && typeof body === 'object' && !Array.isArray(body), '题句内容无效');
    const values = {};
    for (const [key, limit] of Object.entries({ text: 1200, author: 100, source: 200 })) {
      const value = body[key] ?? '';
      check(typeof value === 'string' && value.length <= limit, '题句、署名或出处过长或格式无效');
      values[key] = value.trim();
    }
    if (values.text) db.prepare(`INSERT INTO home_inscriptions (owner,text,author,source) VALUES (?,?,?,?)
      ON CONFLICT(owner) DO UPDATE SET text=excluded.text,author=excluded.author,source=excluded.source`).run(owner, values.text, values.author, values.source);
    else db.prepare('DELETE FROM home_inscriptions WHERE owner=?').run(owner);
    return json(res, { homeQuote: values.text ? values : null });
  }
  if (path === '/api/layout-preferences' && method === 'PATCH') {
    const { scope, layout } = await input(req);
    const registry = registryFor(owner);
    const isSurface = typeof scope === 'string' && Object.hasOwn(LAYOUT_SOURCES, scope);
    const type = typeof scope === 'string' && /^library:([a-z][a-z0-9-]{0,39}\/[a-z][a-z0-9-]{0,39})$/.exec(scope)?.[1];
    const current = db.prepare('SELECT layout FROM layout_preferences WHERE owner=? AND scope=?');
    check(isSurface || (type && (registry.get(COLLECTION_TYPE, type, true) || current.get(owner, scope))), '这个页面范围不存在', 404);
    if (layout === null) {
      db.prepare('DELETE FROM layout_preferences WHERE owner=? AND scope=?').run(owner, scope);
    } else {
      const selected = typeof layout === 'string' && registry.get(PAGE_LAYOUT, layout);
      check(layout === '' || (selected && layoutTargetMatches(selected, scope) && !layoutDependencies(registry, selected).length), '此布局不能用于当前页面');
      db.prepare(`INSERT INTO layout_preferences VALUES (?, ?, ?) ON CONFLICT(owner,scope) DO UPDATE SET layout=excluded.layout`).run(owner, scope, layout);
    }
    return json(res, { scope, layout });
  }
  if (path === '/api/appearance' && method === 'PATCH') {
    const { theme, reading } = await input(req);
    validateTheme(owner, theme, true);
    check(reading && typeof reading === 'object' && !Array.isArray(reading)
      && Object.keys(reading).length === Object.keys(READING_OPTIONS).length
      && Object.entries(READING_OPTIONS).every(([key, options]) => typeof reading[key] === 'string' && Object.hasOwn(options, reading[key])), '阅读设置格式不正确');
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('UPDATE users SET theme=? WHERE id=?').run(theme, owner);
      db.prepare(`INSERT INTO reading_preferences VALUES (?, ?) ON CONFLICT(owner) DO UPDATE SET settings=excluded.settings`).run(owner, JSON.stringify(reading));
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return json(res, { theme, reading });
  }
  if (path === '/api/shelf-preferences' && method === 'PATCH') {
    const body = await input(req);
    return json(res, { settings: saveShelfPreferences(owner, body) });
  }

  if (path === '/api/catalog/search' && method === 'POST') {
    const body = await input(req);
    const binding = catalogType(owner, body.type);
    requireCapability(owner, binding.kind === 'music' ? 'music-catalog' : 'douban');
    return json(res, await catalogSearch(binding.kind, body));
  }
  if (path === '/api/catalog/resolve-link' && method === 'POST') {
    const body = await input(req);
    requireCapability(owner, neteaseAlbum(body.url) ? 'netease' : 'douban');
    const binding = catalogType(owner, body.type);
    return json(res, await resolveMediaLink(binding.kind, string(body.url, 2048, '来源链接', true)));
  }
  if (path === '/api/catalog/cover' && method === 'GET') {
    const source = string(address.searchParams.get('url') ?? undefined, 2048, '封面地址', true);
    const image = await readImportCover(source);
    check(image, '暂时无法取得封面', 404);
    res.writeHead(200, { 'Content-Type': image.mime, 'Content-Length': image.bytes.length, 'Cache-Control': 'private, max-age=300' });
    return res.end(image.bytes);
  }

  if (path === '/api/library/relations' && method === 'GET') {
    const links = db.prepare(`SELECT l.source, l.target, l.label, l.kind FROM (${allLinks}) l JOIN items i ON i.id=l.source
      JOIN items t ON t.id=l.target WHERE i.owner=? AND t.owner=?`).all(owner, owner);
    const origins = db.prepare("SELECT item, provider, kind, external_id AS externalId, rating, NULLIF(book_external_id,'') AS bookExternalId, reading_context FROM item_origins WHERE owner=?").all(owner)
      .map(({ reading_context, ...origin }) => ({ ...origin, ...(reading_context !== '{}' ? { readingContext: JSON.parse(reading_context) } : {}) }));
    const catalogRefs = db.prepare(`SELECT ref.item, ref.provider, ref.external_id AS id, ref.title, ref.source_name AS name, ref.url, ref.facts FROM item_catalog_refs ref
      JOIN items i ON i.id=ref.item WHERE i.owner=?`).all(owner).map(ref => ({ ...ref, facts: JSON.parse(ref.facts) }));
    if (address.searchParams.get('reading') !== '1') return json(res, { links, origins, catalogRefs });
    const registry = registryFor(owner);
    const readingWritings = db.prepare(`SELECT ${itemColumns} FROM items WHERE owner=? AND NOT (${isCollection})`).all(owner)
      .map(row => serialize({ ...row, category: readingCategory, visibility: 'private' }, undefined, registry));
    const readingLinks = allReadingLinks(owner);
    return json(res, { links, origins, catalogRefs, readingWritings, readingLinks, filmViewings: filmViewings(owner),writingHistory:db.prepare('SELECT * FROM writing_history WHERE owner=?').all(owner),readingAddenda:db.prepare('SELECT * FROM reading_addenda WHERE owner=?').all(owner),questionMaterials:db.prepare('SELECT q.* FROM question_materials q JOIN items i ON i.id=q.question WHERE i.owner=?').all(owner),writingDiscussions:db.prepare('SELECT d.* FROM writing_discussions d JOIN items i ON i.id=d.writing WHERE i.owner=?').all(owner) });
  }

  const catalogRoute = /^\/api\/items\/([a-z0-9-]+)\/catalog-reference$/.exec(path);
  if (catalogRoute && method === 'POST') {
    const body = await input(req);
    const item = catalogRoute[1];
    check(owned(owner, item), '收藏不存在', 404);
    const source = url(body.url);
    check(source, '请填写来源网址');
    const address = new URL(source);
    insertReference(item, { provider: 'link', id: digest(address.href), title: string(body.title, 150, '来源标题') || address.hostname,
      name: address.hostname, url: address.href });
    return json(res, linkLists(owner, item), 201);
  }
  if (catalogRoute && method === 'DELETE') {
    const body = await input(req);
    const item = catalogRoute[1];
    check(owned(owner, item), '收藏不存在', 404);
    check(typeof body.provider === 'string' && typeof body.id === 'string', '来源标识无效');
    db.prepare('DELETE FROM item_catalog_refs WHERE item=? AND provider=? AND external_id=?').run(item, body.provider, body.id);
    return json(res, {});
  }

  if (path === '/api/imports/preview' && method === 'POST') {
    const body = await input(req);
    let { kind, provider, records } = body;
    let warnings = [];
    let sections;
    let online;
    let writing = {};
    if (kind === 'book' && provider === 'reading') {
      return json(res, { entries: [], ignored: 0, ...await previewWritings(owner, body) });
    }
    importDefinition(owner, kind);
    const includeWritings = kind === 'book' && body.includeWritings === true && (provider === 'weread' || (provider === 'douban' && body.profile !== undefined));
    if (provider === 'weread') {
      requireCapability(owner, 'weread');
      check(kind === 'book', '微信读书只能导入书籍');
      if (includeWritings) {
        const [shelf, preview] = await Promise.allSettled([queryWeread(body.apiKey, body.statuses ?? body.finishedOnly), previewWritings(owner, { apiKey: body.apiKey })]);
        records = shelf.status === 'fulfilled' ? shelf.value : [];
        if (shelf.status !== 'fulfilled') warnings.push(shelf.reason?.status ? shelf.reason.message : '暂时无法读取微信读书书架。');
        writing = preview.status === 'fulfilled' ? preview.value : { writings: [], writingWarnings: [preview.reason.message] };
      } else records = await queryWeread(body.apiKey, body.statuses ?? body.finishedOnly);
    }
    if (provider === 'douban' && body.profile !== undefined) {
      requireCapability(owner, 'douban');
      const [shelf, preview] = await Promise.all([
        queryDoubanList(body.profile, kind, readingStates(body.statuses, ['done', 'active', 'queued'])),
        includeWritings ? previewWritings(owner, { profile: body.profile }) : null,
      ]);
      ({ records, warnings, sections } = shelf);
      if (preview) writing = preview;
    }
    if (['book', 'film'].includes(kind) && provider === 'douban' && body.profile === undefined && body.followPages !== undefined) {
      requireCapability(owner, 'douban');
      const controller = new AbortController();
      res.once('close', () => controller.abort());
      ({ records, online } = await followDoubanImportPages(body.followPages, records, { kind, signal: controller.signal }));
      if (controller.signal.aborted) return;
    }
    if (provider === 'netease') {
      requireCapability(owner, 'netease');
      check(kind === 'music', '网易云音乐只能导入音乐专辑');
      ({ records, warnings } = await neteaseRecords(body.albumInput));
    }
    const { entries, ignored } = importPlan(owner, provider, kind, records);
    return json(res, { entries: entries.map(({ values, ...entry }) => entry), ignored, warnings,
      ...(sections ? { sections } : {}), ...(online ? { online } : {}), ...writing });
  }
  if (path === '/api/imports/writings/commit' && method === 'POST') {
    const { records } = await input(req);
    return json(res, commitWritings(owner, records), 201);
  }
  if (path === '/api/imports/commit' && method === 'POST') {
    return json(res, await commitCollectionImport(owner, await input(req)), 201);
  }

  if (path === '/api/imports/enrich' && method === 'GET') {
    const kind = address.searchParams.get('kind');
    importDefinition(owner, kind);
    return json(res, { entries: originsForRepair(owner, kind).map(({ id, title, provider, cover, references_count, fields }) => {
      const original = JSON.parse(fields);
      return { id, title, provider, cover: Boolean(cover), sources: references_count, creator: original[IMPORT_TARGETS[kind].people] || '',
        edition: original[kind === 'film' ? 'release-year' : IMPORT_TARGETS[kind].details] || '', isbn: original.isbn || '' };
    }) });
  }
  if (path === '/api/imports/enrich' && method === 'POST') {
    const body = await input(req);
    return json(res, await repairImportedItems(owner, body));
  }

  if(path === '/api/writing-materials' && method === 'GET') return json(res,writingMaterials.search(owner,address.searchParams));
  const historyRoute=/^\/api\/items\/([a-f0-9-]{36})\/history(?:\/([a-f0-9]{64}))?$/.exec(path);
  const questionRoute=/^\/api\/questions\/([a-f0-9-]{36})$/.exec(path);
  if(questionRoute&&method==='GET')return json(res,{question:questions.read(owner,questionRoute[1])});
  if(questionRoute&&method==='PUT')return json(res,{question:questions.save(owner,questionRoute[1],await input(req))});
  const historyArchive=/^\/api\/items\/([a-f0-9-]{36})\/history\/archive$/.exec(path);
  if(historyArchive&&method==='GET')return json(res,writingHistory.archive(owner,historyArchive[1]));
  if(historyRoute&&method==='GET')return json(res,historyRoute[2]?{version:writingHistory.read(owner,historyRoute[1],historyRoute[2])}:writingHistory.history(owner,historyRoute[1],address.searchParams));
  const addendaRoute=/^\/api\/reading-writings\/([a-f0-9-]{36})\/addenda$/.exec(path);
  if(addendaRoute&&method==='GET')return json(res,writingHistory.addenda(owner,addendaRoute[1]));
  if(addendaRoute&&method==='POST')return json(res,writingHistory.append(owner,addendaRoute[1],await input(req)),201);
  const materialSourceRoute = /^\/api\/writing-materials\/([a-f0-9-]{36})\/source$/.exec(path);
  if(materialSourceRoute && method === 'PATCH') return json(res,{source:writingMaterials.saveSource(owner,materialSourceRoute[1],await input(req))});
  const materialRoute = /^\/api\/writing-materials\/([a-f0-9-]{36})$/.exec(path);
  if(materialRoute && method === 'GET') return json(res,{material:writingMaterials.read(owner,materialRoute[1],address.searchParams.get('exclude')||'')});

  const linkRoute = /^\/api\/items\/([a-z0-9-]+)\/links(?:\/([a-z0-9-]+))?$/.exec(path);
  if (linkRoute) {
    const [, item, target] = linkRoute;
    if (method === 'POST' && !target) {
      const body = await input(req);
      check(typeof body.target === 'string' && body.target !== item, '请选择另一条收藏');
      check(owned(owner, item) && owned(owner, body.target), '收藏不存在', 404);
      const label = string(body.label, 80, '关联说明');
      db.prepare(`INSERT INTO item_links (source, target, label) VALUES (?, ?, ?)
        ON CONFLICT(source, target) DO UPDATE SET label=excluded.label WHERE ?=1`).run(item, body.target, label, Number(body.label !== undefined));
      return json(res, linkLists(owner, item), 201);
    }
    check(owned(owner, item), '收藏不存在', 404);
    if (method === 'GET' && !target) return json(res, linkLists(owner, item));
    if (method === 'DELETE' && target) {
      db.prepare('DELETE FROM item_links WHERE source=? AND target=?').run(item, target);
      return json(res, linkLists(owner, item));
    }
  }

  if (path === '/api/writing-drafts' && method === 'GET') return json(res, { drafts: writingDrafts.list(owner) });
  const writingDraft = /^\/api\/writing-drafts\/([a-f0-9-]{36})$/.exec(path);
  if (writingDraft) {
    if (method === 'GET') return json(res, { draft: writingDrafts.read(owner, writingDraft[1]) });
    if (method === 'PUT') return json(res, { draft: writingDrafts.save(owner, writingDraft[1], await input(req, 1000000)) });
    if (method === 'DELETE') { writingDrafts.remove(owner, writingDraft[1], address.searchParams.get('revision')); return json(res, {}); }
  }
  if (path === '/api/research/search' && method === 'GET') {
    requireCapability(owner, 'research');
    return json(res, await searchResearch(Object.fromEntries(address.searchParams)));
  }
  if (path === '/api/research/metadata' && method === 'POST') {
    requireCapability(owner, 'research');
    try { return json(res, { record: await articleMetadata((await input(req)).url) }); }
    catch (error) { if (!error.status) error.status = 422; throw error; }
  }
  if (path === '/api/research/collect' && method === 'POST') {
    const body = await input(req);
    const type = 'liucang-articles/article';
    const values = itemValues({ ...body, type, visibility: 'private' }, null, owner);
    const doi = normalizeDoi(body.fields?.doi);
    const prior = db.prepare('SELECT id,source,fields FROM items WHERE owner=? AND type=?').all(owner,type)
      .find(row => (doi && normalizeDoi(JSON.parse(row.fields).doi) === doi) || (body.source && row.source === body.source));
    if (prior) return json(res, { item: serialize(owned(owner,prior.id)), existing: true });
    const item = addItem(owner, values);
    return json(res, { item: serialize(owned(owner,item)), existing: false }, 201);
  }
  if (path === '/api/items' && method === 'GET') {
    const rows = db.prepare(`SELECT ${itemColumns} FROM items WHERE owner=? AND ${isCollection} ORDER BY created DESC, id`).all(owner);
    const registry = registryFor(owner);
    return json(res, { items: rows.map(row => serialize(row, undefined, registry)), editionGroups: editionGroups(owner), bookGroups: bookGroups(owner),
      unassignedReadingCount: unassignedReadings(owner, true) });
  }
  if (['/api/books/from-catalog', '/api/films/from-catalog'].includes(path) && method === 'POST') {
    const result = await addCatalogItem(owner, path.startsWith('/api/books/') ? 'book' : 'film', await input(req));
    return json(res, result, result.existing ? 200 : 201);
  }
  const ticketOriginal = /^\/api\/films\/([a-f0-9-]{36})\/viewings\/([a-f0-9-]{36})\/ticket\/original$/.exec(path);
  if (ticketOriginal && ['GET', 'HEAD'].includes(method)) {
    const [, item, viewing] = ticketOriginal;
    const original = db.prepare(`SELECT t.original, t.original_mime, t.original_name FROM film_tickets t JOIN film_viewings v ON v.id=t.viewing
      JOIN items i ON i.id=v.item WHERE v.id=? AND i.id=? AND i.owner=?`).get(viewing, item, owner);
    check(original?.original, '票根原图不存在', 404);
    const download = address.searchParams.has('download') ? {
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(original.original_name).replaceAll("'", '%27')}`,
    } : {};
    res.writeHead(200, { 'Content-Type': original.original_mime, 'Content-Length': original.original.length, 'Cache-Control': 'private, no-store', ...download });
    return res.end(method === 'HEAD' ? undefined : original.original);
  }
  const filmViewing = /^\/api\/films\/([a-f0-9-]{36})\/viewings(?:\/([a-f0-9-]{36}))?$/.exec(path);
  if (path === '/api/films/overview' && method === 'GET') {
    const rows=db.prepare(`SELECT i.id,COUNT(v.id) AS viewings,COUNT(t.viewing) AS tickets,MAX(v.date) AS latest
      FROM items i LEFT JOIN film_viewings v ON v.item=i.id LEFT JOIN film_tickets t ON t.viewing=v.id
      WHERE i.owner=? AND i.type=? GROUP BY i.id`).all(owner,IMPORT_TARGETS.film.type);
    return json(res,{films:rows});
  }
  if (filmViewing) {
    const [, item, entry] = filmViewing;
    if ((!entry && method === 'POST') || (entry && method === 'PATCH')) {
      const body = await input(req, Math.ceil(TICKET_UPLOAD_LIMIT * 4 / 3) + 16_000);
      return json(res, saveFilmViewing(owner, item, entry, body), entry ? 200 : 201);
    }
    if (entry && method === 'DELETE') {
      check(owned(owner, item)?.type === IMPORT_TARGETS.film.type, '电影不存在', 404);
      check(db.prepare('DELETE FROM film_viewings WHERE item=? AND id=?').run(item, entry).changes, '观影记录不存在', 404);
      return json(res, {});
    }
  }
  if (path === '/api/reading-writings' && method === 'GET') return json(res, { writings: unassignedReadings(owner) });
  const bookWriting = /^\/api\/books\/([a-f0-9-]{36})\/reading-writings$/.exec(path);
  if (bookWriting && method === 'POST') return json(res, saveBookWriting(owner, bookWriting[1], await input(req)), 201);
  const readingWriting = /^\/api\/reading-writings\/([a-f0-9-]{36})$/.exec(path);
  if (readingWriting && ['PATCH', 'PUT'].includes(method)) {
    const item = readingWriting[1];
    const body = await input(req);
    const old = owned(owner, item);
    check(old && readingOrigin(item), '阅读记录不存在', 404);
    if(body.expectedContentVersion!==undefined)check(body.expectedContentVersion===snapshotId(old),'原稿已在别处更新，请保留草稿并重新打开后核对',409);
    if (method === 'PUT') assignReading(owner, item, body.book);
    else {
      const content = body.body ?? old.body;
      const format = body.bodyFormat ?? old.body_format;
      const title = string(body.title ?? old.title, 150, '标题', true);
      check(typeof content === 'string' && content.trim() && content.length <= MAX_BODY_LENGTH, `请填写 ${MAX_BODY_LENGTH.toLocaleString('zh-CN')} 字以内的正文`);
      check(Object.hasOwn(DOCUMENT_FORMATS, format) || (format === old.body_format && content === old.body), '当前宿主无法保存该正文格式');
      const origin=readingOrigin(item),context=normalizeReadingContext(body,JSON.parse(origin.reading_context));
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare('UPDATE items SET title=?, body=?, body_format=?, updated=? WHERE id=?').run(title, content, format, new Date(Math.max(Date.now(),Date.parse(old.updated)+1)).toISOString(), item);
        db.prepare("UPDATE item_origins SET reading_context=? WHERE item=? AND owner=? AND kind='book-writing'").run(JSON.stringify(context),item,owner);
        syncCitations(owner, item);db.exec('COMMIT');
      } catch(error){db.exec('ROLLBACK');throw error;}
    }
    return json(res, { id: item });
  }
  const groupRoute = /^\/api\/book-groups(?:\/([a-f0-9-]{36}))?$/.exec(path);
  if (groupRoute && ((!groupRoute[1] && method === 'POST') || (groupRoute[1] && method === 'PUT'))) {
    const group = saveBookGroup(owner, groupRoute[1], await input(req));
    return json(res, { id: group }, groupRoute[1] ? 200 : 201);
  }
  const editionRoute = /^\/api\/items\/([a-f0-9-]{36})\/editions$/.exec(path);
  if (editionRoute && method === 'PUT') return json(res, { editionGroups: saveEditionGroup(owner, editionRoute[1], await input(req)) });
  if (path === '/api/items' && method === 'POST') {
    const body = await input(req);
    const remote = !Object.hasOwn(body, 'image') && body.catalogRefs?.length && body.catalogCover ? await downloadImportCover(body.catalogCover) : null;
    const item = saveWithCatalog(owner, body.type, body, () => {
      const item = addItem(owner, itemValues(body, null, owner), body.image ?? remote);
      reviews.sync(owner,item,body);
      questions.sync(owner,item,body);
      return item;
    });
    return json(res, { item: serialize(owned(owner, item)) }, 201);
  }
  if (path === '/api/demo' && method === 'DELETE') {
    db.prepare('DELETE FROM items WHERE owner=? AND demo=1').run(owner);
    return json(res, {});
  }
  const itemRoute = /^\/api\/items\/([a-z0-9-]+)(\/shares)?$/.exec(path);
  if (itemRoute) {
    const item = itemRoute[1];
    if (itemRoute[2] && method === 'POST') {
      const body = await input(req);
      const row = owned(owner, item);
      check(row, '收藏不存在', 404);
      check(!isBookGroup(item), '书籍分组目前仅供自己使用', 409);
      check(!readingOrigin(item), '阅读记录仅供自己使用', 409);
      return json(res, createShare(owner, row, body), 201);
    }
    if (itemRoute[2] && method === 'GET') {
      check(owned(owner, item), '收藏不存在', 404);
      return json(res, { shares: db.prepare(`SELECT s.id, s.recipient, u.name, s.created, s.snapshot IS NOT NULL AS card FROM shares s LEFT JOIN users u ON u.id=s.recipient
        WHERE s.item=? ORDER BY s.created DESC`).all(item) });
    }
    if (!itemRoute[2] && method === 'PATCH') {
      const requested = await input(req);
      let old = owned(owner, item);
      check(old, '收藏不存在', 404);
      if(requested.expectedContentVersion!==undefined)check(requested.expectedContentVersion===snapshotId(old),'原稿已在别处更新，请保留草稿并重新打开后核对',409);
      check(!isBookGroup(item), '请从书籍分组页面编辑', 409);
      check(!readingOrigin(item), '请从阅读记录页面编辑', 409);
      const fillOnly = requested.catalogBlankOnly === true;
      let body = fillOnly ? selectedBookVersion(owner, old, requested) : requested;
      if (!Object.hasOwn(body, 'image') && body.catalogRefs?.length && body.catalogCover && !old.cover_asset && !old.cover_mime) {
        const remote = await downloadImportCover(body.catalogCover);
        old = owned(owner, item);
        check(old, '收藏不存在', 404);
        if (fillOnly) body = selectedBookVersion(owner, old, requested);
        if (remote && body.catalogCover && !old.cover_asset && !old.cover_mime) body.image = remote;
      }
      const hasImage = Object.hasOwn(body, 'image');
      saveWithCatalog(owner, body.type ?? old.type, body, () => {
        if(requested.expectedContentVersion!==undefined)check(requested.expectedContentVersion===snapshotId(owned(owner,item)),'原稿已在别处更新，请保留草稿并重新打开后核对',409);
        db.prepare(`UPDATE items SET title=?, category=?, type=?, fields=?, body=?, source=?, tags=?, status=?, visibility=?, recorded=?, body_format=?, display_fields=?, updated=?, demo=0
          ${hasImage ? ", cover_asset='', cover_mime=?, cover=?" : ''} WHERE id=? AND owner=?`)
          .run(...itemValues(body, old, owner), new Date(Math.max(Date.now(),Date.parse(old.updated)+1)).toISOString(), ...(hasImage ? picture(body.image) : []), item, owner);
        reviews.sync(owner,item,body);
      questions.sync(owner,item,body);
        if (body.body !== undefined || body.bodyFormat !== undefined) syncCitations(owner, item);
        if (body.type !== undefined && body.type !== IMPORT_TARGETS.book.type) {
          db.prepare('DELETE FROM book_editions WHERE item=?').run(item);
          db.prepare('DELETE FROM book_group_members WHERE item=?').run(item);
          db.prepare('DELETE FROM book_reading_assignments WHERE book=?').run(item);
        }
        return item;
      });
      return json(res, { item: serialize(owned(owner, item)) });
    }
    if (!itemRoute[2] && method === 'DELETE') {
      longform.protectDelete(owner,item);
      const result = db.prepare('DELETE FROM items WHERE id=? AND owner=?').run(item, owner);
      check(result.changes, '收藏不存在', 404);
      return json(res, {});
    }
  }
  const revoke = /^\/api\/shares\/([a-z0-9-]+)$/.exec(path);
  if (revoke && method === 'DELETE') {
    db.prepare('DELETE FROM shares WHERE id=? AND item IN (SELECT id FROM items WHERE owner=?)').run(revoke[1], owner);
    return json(res, {});
  }

  if (path === '/api/plugins' && method === 'GET') {
    const installed = plugins(owner);
    return json(res, { plugins: installed, catalog: catalogFor(installed), officialIds: [...officialIds],
      restorablePlugins: pluginService.versions.restorable(owner), catalogProviders: availableCatalogSources, editorPreferences: editorPreferences(owner) });
  }
  if(path==='/api/plugins/runtime'&&method==='GET')return json(res,pluginService.inspect(owner));
  if(path==='/api/plugins/contracts'&&method==='GET')return json(res,PLUGIN_PROTOCOL);
  if(path==='/api/plugins/plan'&&method==='POST'){const body=await input(req);return json(res,pluginService.plan(owner,body.pluginId,body.enabled));}
  const versionRoute = /^\/api\/plugins\/([a-z0-9-]+)\/versions\/(bundled|previous)$/.exec(path);
  if (versionRoute && method === 'GET') return json(res, pluginService.versions.preview(owner, versionRoute[1], versionRoute[2]));
  if (versionRoute && method === 'POST') {
    const { token } = await input(req);
    return json(res, pluginService.versions.apply(owner, versionRoute[1], versionRoute[2], token));
  }
  const companionRoute=/^\/api\/plugins\/([a-z0-9-]+)\/companions$/.exec(path);
  if(companionRoute&&method==='GET')return json(res,pluginService.companions(owner,companionRoute[1]));
  if(companionRoute&&method==='POST')return json(res,pluginService.installCompanions(owner,companionRoute[1],await input(req)));
  if (path === '/api/editor-preferences' && method === 'PATCH') {
    const { scope, editor } = await input(req);
    const registry = registryFor(owner);
    check(scope === DEFAULT_EDITOR_SCOPE || registry.get(COLLECTION_TYPE, scope, true), '请选择已安装的收藏类型');
    check(editor === '' || editorChoices(registry).some(entry => entry.key === editor), '请先启用要使用的编辑器');
    if (editor) db.prepare('INSERT INTO editor_preferences VALUES (?, ?, ?) ON CONFLICT(owner,scope) DO UPDATE SET editor=excluded.editor').run(owner, scope, editor);
    else db.prepare('DELETE FROM editor_preferences WHERE owner=? AND scope=?').run(owner, scope);
    return json(res, { editorPreferences: editorPreferences(owner) });
  }
  const bundledRoute = /^\/api\/plugins\/catalog\/([a-z0-9-]+)$/.exec(path);
  if (bundledRoute && method === 'POST') {
    const entry = official.find(({ spec }) => spec.id === bundledRoute[1]);
    check(entry, '找不到此官方插件', 404);
    const body = req.headers['content-type'] ? await input(req) : {};
    check(body.withCompanions === undefined || typeof body.withCompanions === 'boolean', '配套工具选项无效');
    return installPlugin(owner, entry.spec, res, body.withCompanions === true, body.revision);
  }
  if (path === '/api/tools/prepare' && method === 'POST') {
    const body = await input(req);
    const tool = registryFor(owner).get(SCRIPT_TOOL, body.key);
    check(tool, '工具已停用、缺少依赖或不存在', 409);
    return json(res, { tool });
  }
  if (path === '/api/plugins/validate' && method === 'POST') {
    const body = await input(req);
    if (body.pluginId !== undefined) check(typeof body.pluginId === 'string' && /^[a-z][a-z0-9-]{0,39}$/.test(body.pluginId), '插件 ID 无效');
    return json(res, pluginReview(owner, body, body.pluginId));
  }
  if (path === '/api/plugins' && method === 'POST') {
    const body = await input(req);
    check(!officialIds.has(body?.id), officialIdMessage, 409);
    return installPlugin(owner, manifest(body), res);
  }
  const pluginRoute = /^\/api\/plugins\/([a-z0-9-]+)$/.exec(path);
  if (pluginRoute && method === 'PUT') {
    const body = await input(req);
    const pluginId = pluginRoute[1];
    const result=pluginService.update(owner,pluginId,body);
    return json(res, result, result.compatible ? 200 : 409);
  }
  if (pluginRoute && method === 'PATCH') {
    const body=await input(req);
    const {enabled}=body;
    pluginService.setEnabled(owner,pluginRoute[1],body);
    if (pluginRoute[1] === 'liucang-lan-sync' && !enabled) await lanSync.stop(owner);
    return json(res, {});
  }
  if (path === '/api/theme' && method === 'PATCH') {
    const { theme } = await input(req);
    validateTheme(owner, theme);
    db.prepare('UPDATE users SET theme=? WHERE id=?').run(theme, owner);
    return json(res, { theme });
  }

  if (path === '/api/people' && method === 'GET') return json(res, { people: people(owner), inbox: inbox(owner) });
  if (path === '/api/people' && method === 'POST') {
    const body = await input(req);
    check(user.handle, '请先为体验空间创建账户');
    const handle = string(body.handle, 24, '用户名', true).toLowerCase();
    const friend = db.prepare('SELECT id FROM users WHERE handle=?').get(handle);
    check(friend && friend.id !== owner, '找不到可添加的账户', 404);
    const pair = [owner, friend.id].sort();
    check(!relationship(...pair), '已经有好友关系或待处理的请求', 409);
    db.prepare('INSERT INTO friendships (first, second, sender) VALUES (?, ?, ?)').run(...pair, owner);
    return json(res, {}, 201);
  }
  const friendRoute = /^\/api\/people\/([a-z0-9-]+)(\/items)?$/.exec(path);
  if (friendRoute) {
    const friend = friendRoute[1];
    const pair = [owner, friend].sort();
    const relation = relationship(...pair);
    if (friendRoute[2] && method === 'GET') {
      check(relation?.accepted, '请先添加为好友', 403);
      const person = db.prepare('SELECT id, name, handle FROM users WHERE id=?').get(friend);
      const rows = db.prepare(`SELECT ${itemColumns} FROM items WHERE owner=? AND visibility IN ('friends','public') AND ${isCollection} ORDER BY recorded DESC, created DESC`).all(friend);
      const registry = registryFor(friend);
      return json(res, { person, items: rows.filter(row=>canRead(row,owner)).map(row => forReader(serialize(row, undefined, registry), owner)) });
    }
    if (!friendRoute[2] && method === 'PATCH') {
      check(relation && !relation.accepted && relation.sender !== owner, '没有待接受的好友请求', 404);
      db.prepare('UPDATE friendships SET accepted=1 WHERE first=? AND second=?').run(...pair);
      return json(res, {});
    }
    if (!friendRoute[2] && method === 'DELETE') {
      db.exec('BEGIN');
      try {
        db.prepare('DELETE FROM friendships WHERE first=? AND second=?').run(...pair);
        db.prepare(`DELETE FROM shares WHERE (recipient=? AND item IN (SELECT id FROM items WHERE owner=?))
          OR (recipient=? AND item IN (SELECT id FROM items WHERE owner=?))`).run(friend, owner, owner, friend);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      return json(res, {});
    }
  }

  if (path === '/api/tokens' && method === 'GET') return json(res, { tokens: db.prepare('SELECT id, name, private, notes, created, expires FROM tokens WHERE owner=? ORDER BY created DESC').all(owner) });
  if (path === '/api/tokens' && method === 'POST') {
    const body = await input(req);
    const key = secret();
    const name = string(body.name, 48, '密钥名称', true);
    const days = body.days ?? 7;
    check([1, 7, 30].includes(days), '请选择 1、7 或 30 天的有效期');
    db.prepare('INSERT INTO tokens VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id(), owner, digest(key), name, Number(body.private === true), Number(body.notes === true), now(), addDays(days));
    return json(res, { key }, 201);
  }
  const tokenRoute = /^\/api\/tokens\/([a-z0-9-]+)$/.exec(path);
  if (tokenRoute && method === 'DELETE') {
    db.prepare('DELETE FROM tokens WHERE owner=? AND id=?').run(owner, tokenRoute[1]);
    return json(res, {});
  }
  check(false, '接口不存在', 404);
}

const interviewSessions = interview ? createInterviewSessions(db) : null;
const directInterview = interview && process.env.WRITURN_INTERVIEW_PUBLIC_FILE;
const previewDir = resolve(root,'build','interview-preview','site','preview');
const interviewPreloads = directInterview && [...new Set([
  'app.js','brand.js','writing-layout.js',
  ...Array.from(readFileSync(resolve(root,'public','app.js'),'utf8')
    .matchAll(/^import .* from '\.\/([\w-]+\.js)';$/gm), match=>match[1]),
])].map(file=>`<link rel="modulepreload" href="/${file}">`).join('\n');
const interviewWorkspace = directInterview && readFileSync(resolve(root,'public','index.html'),'utf8')
  .replace('<html lang="zh-CN">','<html lang="zh-CN" data-workspace-home="/try/">')
  .replace('</head>',interviewPreloads+'\n</head>');
const interviewPortfolio = directInterview && readFileSync(resolve(root,'public','about.html'),'utf8')
  .replace('href="/?page=library"','href="/try/"')
  .replace(/(\bsrc="\/assets\/(?:showcase\/)?([\w-]+\.(?:webp|png|jpg)))"/g,
    (original,attribute,filename)=>statSync(resolve(previewDir,filename+'.webp'),{throwIfNoEntry:false}) ? attribute+'?display=1"' : original);
function directOrigin() {
  if (!directInterview) return null;
  try { return new URL(readFileSync(directInterview,'utf8').trim()); }
  catch { return null; }
}
const interviewCompressed = new Map();

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https: http:; media-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; frame-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  try {
    const address = new URL(req.url, `http://${req.headers.host}`);
    const path = address.pathname;
    if (path === '/about-sample.html') {
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    }
    check(address.host === req.headers.host, '无效请求');
    const publicOrigin = !allowedHosts.includes(address.hostname) && directOrigin();
    check(allowedHosts.includes(address.hostname) || address.host === publicOrigin?.host, '站点地址无效', 403);
    if (publicOrigin) {
      const protocol = String(req.headers['x-forwarded-proto'] || '').split(',').at(-1).trim();
      if (protocol === 'http') return res.writeHead(308,{Location:publicOrigin.origin+path+address.search}).end();
      res.setHeader('Strict-Transport-Security','max-age=86400');
    }
    if (interview) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      const syncRoute = /^\/(?:api\/(?:lan-sync|cloud-sync)|cloud-sync)(?:\/|$)/.test(path);
      const syncView = req.method === 'GET' && ['/api/cloud-sync/settings','/api/cloud-sync/native','/api/cloud-sync/auto'].includes(path);
      check(!syncRoute || syncView, '连接设备和网盘需要在自己的回写中操作', 403);
    }
    if (!['GET', 'HEAD'].includes(req.method)) {
      const origin = req.headers.origin;
      check(!origin || (origin === `http://${address.host}` || origin === `https://${address.host}`), '请求来源无效', 403);
      check(req.headers['sec-fetch-site'] !== 'cross-site', '请求来源无效', 403);
    }
    if(path==='/cloud-sync/oauth/callback' && req.method==='GET') {
      check((req.headers.cookie||'').split(';').some(part=>part.trim()==='liucang_sync_oauth_state='+address.searchParams.get('state')),'请在发起授权的浏览器中完成回调',403);
      await cloudSync.nativeCallback(Object.fromEntries(address.searchParams));
      res.setHeader('Set-Cookie','liucang_sync_oauth_state=; Path=/cloud-sync/oauth/callback; HttpOnly; SameSite=Lax; Max-Age=0');
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});return res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>网盘授权完成</title><p>网盘授权完成，可以关闭此页，返回留藏开启自动同步。</p></html>');
    }
    if (path.startsWith('/api/')) return await api(req, res, address);
    check(['GET', 'HEAD'].includes(req.method), '不支持此请求方法', 405);
    if (directInterview) {
      if (path === '/try' || path === '/try/index.html') return res.writeHead(302,{Location:'/try/'}).end();
      const homepage = path === '/' && !address.searchParams.has('page');
      const html = homepage || path === '/about' || path === '/about.html' ? interviewPortfolio
        : ['/try/','/writing','/room','/export','/agent','/questions','/longform','/articles','/docs','/book-export','/'].includes(path) ||
          /^\/(s|items)\/[a-z0-9-]+$/.test(path) ? interviewWorkspace : '';
      if (html) {
        res.writeHead(200,{'Content-Type':mimeTypes['.html'],'Cache-Control':'no-store'});
        return res.end(req.method === 'HEAD' ? undefined : html);
      }
    }
    if (path === '/downloads/liucang-douban-extension.zip') {
      const archive = doubanExtensionArchive();
      res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': archive.length,
        'Content-Disposition': 'attachment; filename="liucang-douban-extension.zip"' });
      return res.end(req.method === 'HEAD' ? undefined : archive);
    }
    if (['/tool-sandbox.html','/presentation-sandbox.html'].includes(path)) {
      res.setHeader('Content-Security-Policy', "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:; connect-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'");
      res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), usb=(), serial=(), bluetooth=(), clipboard-read=(), clipboard-write=()');
      res.setHeader('Referrer-Policy', 'no-referrer');
    }
    const appPath = path === '/about' ? '/about.html' : ['/', '/agent', '/docs', '/export', '/book-export', '/writing', '/questions', '/longform', '/articles', '/room'].includes(path) || /^\/(?:s|items)\/[a-z0-9-]+$/.test(path) ? '/index.html' : path;
    const example = appPath.startsWith('/examples/') && exampleFiles.includes(appPath.slice('/examples/'.length));
    const catalogFile = appPath.startsWith('/plugins/') && officialFiles.has(appPath.slice('/plugins/'.length));
    const sharedDouban = appPath === '/extensions/douban-export/douban-lists.js';
    check(example || catalogFile || sharedDouban || /^\/(?:brand\.js|assets\/huiwrite-(?:mark\.svg|icon\.svg|icon-(?:32|180|192|512|maskable)\.png)|assets\/showcase\/(?:reading-0[1-6]\.png|notes-0[1-5]\.png|annual-0[1-4]\.png|film-0[1-3]\.png|writing-0[12]\.png|ranking\.png|annual-notes\.jpg|brothers\.jpg|kundera\.jpg|room-day\.jpg|desk-(?:book|film|proof)\.png)|about(?:-sample)?\.html|about\.(?:css|js)|index\.html|cloud-sync\.js|agent-studio\.js|agent-tools\.js|agent-harness\.js|room-three\.js|room-placement\.js|room-models\.js|room-customization\.js|room-surfaces\.js|room-materials\.js|room-camera\.js|assets\/room\/(?:forest\.png|wood-(?:diff|nor_gl|rough)\.jpg|(?:lounge-chair|reading-table)\.glb|SOURCES\.txt)|vendor\/katex\/(?:katex\.js|katex\.min\.css|LICENSE\.txt|VERSION\.txt|fonts\/KaTeX_[A-Za-z0-9-]+\.woff2)|document-math\.js|vendor\/three\/(?:three\.module\.js|three\.core\.js|OrbitControls\.js|RoomEnvironment\.js|GLTFLoader\.js|BufferGeometryUtils\.js|LICENSE\.txt|VERSION\.txt)|room-art\.js|room-ui\.js|home-inscription\.js|room-collection\.js|room-scene\.js|room-studio\.js|room\.css|longform\.js|writing-workspace\.(?:js|css)|writing-drafts\.js|writing-history\.js|questions\.js|comparative-writing\.js|writing-layout\.js|writing-materials\.js|writing-material-panel\.js|document-word\.js|document-codecs\.js|document-export\.(?:js|css)|review-links\.js|tool-sandbox\.html|presentation-sandbox\.html|presentation-runtime\.js|presentation-scene\.js|presentation-ui\.js|tool-runtime\.js|capabilities\.js|app\.js|export-entry\.js|film-ticket\.(?:js|css)|film-ticket-ui\.js|film-library\.js|book-export\.(?:js|css)|book-export-studio\.(?:js|css)|annual-report\.(?:js|css)|annual-report-studio\.js|annual-pptx\.js|vendor\/pptxgenjs\/pptxgen\.bundle\.js|ranking-image\.js|developer-docs\.js|document-format\.js|writing-tools\.js|plugin-platform\.js|plugin-guide\.js|plugin-(?:contracts|dependencies|matching|companions|variants|inspector)\.js|preferences\.js|page-layout\.js|share-card\.js|import-files\.js|catalog-contract\.js|catalog-ui\.js|styles\.css|presentation\.css|collection-presentation\.js|manifest\.webmanifest|assets\/(?:[a-z]+\.webp|folio\.woff2|cormorant-italic\.woff2|cormorant-license\.txt|folio-font-license\.txt|icon-(?:192|512)\.png))$/.test(appPath), '页面不存在', 404);
    let file = resolve(root, example || catalogFile || sharedDouban ? '' : 'public', appPath.slice(1));
    if (directInterview && address.searchParams.get('display') === '1' && /^\/assets\/.*\.(?:webp|png|jpg)$/.test(appPath)) {
      const preview = resolve(previewDir,appPath.split('/').at(-1)+'.webp');
      if (statSync(preview,{throwIfNoEntry:false})?.isFile()) file=preview;
    }
    const info = statSync(file, { throwIfNoEntry: false });
    check(info?.isFile(), '文件不存在', 404);
    if (directInterview && !appPath.startsWith('/about-sample')) {
      const isText = /\.(?:js|css|json|svg)$/.test(file);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      if (isText) res.setHeader('Vary','Accept-Encoding');
      if (isText && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
        let cached = interviewCompressed.get(file);
        if (cached?.mtime !== info.mtimeMs) {
          cached = {mtime:info.mtimeMs, bytes:gzipSync(readFileSync(file))};
          interviewCompressed.set(file,cached);
        }
        res.writeHead(200,{'Content-Type':mimeTypes[extname(file)],'Content-Encoding':'gzip','Content-Length':cached.bytes.length});
        return res.end(req.method === 'HEAD' ? undefined : cached.bytes);
      }
    }
    res.writeHead(200, { 'Content-Type': mimeTypes[extname(file)], 'Content-Length': info.size });
    if (req.method === 'HEAD') return res.end();
    const stream = createReadStream(file);
    res.on('close', () => stream.destroy());
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  } catch (error) {
    if (!error.status) console.error(error);
    if (!res.headersSent) json(res, { error: error.status ? error.message : '服务暂时不可用', ...(error.requiredPlugin ? { requiredPlugin: error.requiredPlugin } : {}) }, error.status || 500);
    else res.end();
  }
});

if (import.meta.main) server.listen(port, host, () => console.log(`留藏运行于 http://${host}:${server.address().port}`));

export { server,commitWritings, importPlan, commitCollectionImport, repairImportedItems };
