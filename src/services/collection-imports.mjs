import { COLLECTION_TYPE } from '../../public/plugin-platform.js';
import { IMPORT_METADATA_BATCH, IMPORT_TARGETS, IMPORT_WRITING_BATCH, doubanSubject, neteaseAlbum } from '../../public/import-files.js';
import { bookEditionDifference, bookWorkKey, catalogFill, isbn13, normalizeIsbn } from '../../public/catalog-contract.js';
import { catalogReference } from '../catalog.mjs';
import { check } from '../manifest.mjs';
import { importItem, normalizeImport, normalizeWriting, queryWereadWritings, WRITING_KIND } from '../imports.mjs';
import { doubanFacts, downloadImportCover, enrichImport, queryDoubanAnnotations, queryDoubanWritings } from '../import-sources.mjs';
import { now } from '../store.mjs';

export function createCollectionImports({
  db, registryFor, owned, readingCategory, picture, itemValues, addItem, catalogType, saveWithCatalog, insertReference, requireCapability,
}) {
  function importDefinition(owner, kind) {
    check(typeof kind === 'string' && Object.hasOwn(IMPORT_TARGETS, kind), '未知的导入类型');
    const registry = registryFor(owner);
    const definition = registry.get(COLLECTION_TYPE, IMPORT_TARGETS[kind].type);
    check(definition, `请先启用${IMPORT_TARGETS[kind].name}插件`);
    return { definition, registry };
  }

  function writingPlan(owner, records) {
    const seen = new Set(db.prepare('SELECT provider, external_id FROM item_origins WHERE owner=? AND kind=?')
      .all(owner, WRITING_KIND).map(row => `${row.provider}:${row.external_id}`));
    return records.map(row => {
      const record = normalizeWriting(row?.provider, row);
      if (!record) return { state: 'invalid' };
      const key = `${record.provider}:${record.externalId}`;
      const state = seen.has(key) ? 'duplicate' : 'ready';
      seen.add(key);
      return { record, state };
    });
  }

  async function previewWritings(owner, { apiKey, profile, savedWritings = [] }) {
    if (apiKey) requireCapability(owner, 'weread');
    if (profile) requireCapability(owner, 'douban');
    check(Array.isArray(savedWritings) && savedWritings.length <= 2000 &&
      savedWritings.every(record => record?.provider === 'douban'), '豆瓣书评或笔记文件格式有误');
    const tasks = [
      ...(apiKey ? [{ name: '微信读书', load: queryWereadWritings(apiKey) }] : []),
      ...(profile ? [{ name: '豆瓣书评', load: queryDoubanWritings(profile) }, { name: '豆瓣读书笔记', load: queryDoubanAnnotations(profile) }] : []),
    ];
    check(tasks.length || savedWritings.length, '请填写微信读书 API Key、豆瓣用户名，或添加豆瓣书评、笔记网页');
    const results = await Promise.allSettled(tasks.map(task => task.load));
    const records = [...savedWritings];
    const warnings = [];
    for (const [index, result] of results.entries()) {
      if (result.status === 'fulfilled') {
        records.push(...result.value.records);
        warnings.push(...result.value.warnings);
      } else {
        warnings.push(`${tasks[index].name} · ${result.reason?.status ? result.reason.message : '暂时无法读取阅读记录。'}`);
      }
    }
    return { writings: writingPlan(owner, records), writingWarnings: warnings };
  }

  function commitWritings(owner, records) {
    check(Array.isArray(records) && records.length > 0 && records.length <= IMPORT_WRITING_BATCH, '请选择有效的阅读记录');
    db.exec('BEGIN IMMEDIATE');
    try {
      const plan = writingPlan(owner, records);
      check(plan.every(entry => entry.state !== 'invalid'), '阅读记录的格式无效，请重新预览');
      const pending = plan.filter(entry => entry.state === 'ready');
      const origin = db.prepare('INSERT INTO item_origins (owner,item,provider,kind,external_id,book_external_id,reading_context) VALUES (?,?,?,?,?,?,?)');
      for (const { record } of pending) {
        const item = addItem(owner, itemValues({ category: readingCategory, title: record.title, body: record.body, source: record.source,
          recorded: record.date || undefined, visibility: 'private' }, null, owner));
        const context = JSON.stringify({ kind: record.writingKind, quote: record.quote, chapter: record.chapter, bookTitle: record.bookTitle });
        origin.run(owner, item, record.provider, WRITING_KIND, record.externalId, record.bookId, context);
      }
      db.exec('COMMIT');
      return { imported: pending.length, duplicates: plan.length - pending.length };
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function bookIsbn(value) {
    return isbn13(normalizeIsbn(String(value || '')) || '');
  }

  function selectedBookVersion(owner, item, { catalogRefs, catalogCover, fieldChanges }) {
    const binding = catalogType(owner, item.type);
    check(binding.kind === 'book' && Array.isArray(catalogRefs) && catalogRefs.length === 1, '请选择一个图书版本');
    const fields = JSON.parse(item.fields);
    const isbn = bookIsbn(fields[binding.fields.isbn]);
    const candidate = bookIsbn(catalogRefs[0]?.facts?.isbn);
    check(!isbn || !candidate || isbn === candidate, '所选版本与收藏中的 ISBN 不一致', 409);
    const allowed = new Set(Object.values(binding.fields));
    return { catalogRefs, catalogCover: !isbn || candidate ? catalogCover : '', fieldChanges: Object.fromEntries(
      Object.entries(fieldChanges ?? {}).filter(([key]) => allowed.has(key) && (fields[key] === undefined || fields[key] === ''))) };
  }

  function addBookLookup(index, key, item) {
    if (!key) return;
    const matches = index.get(key) || [];
    if (!matches.some(match => match.id === item.id)) index.set(key, [...matches, item]);
  }

  function bookImportLookups(owner, type, provider) {
    const books = db.prepare(`SELECT id, title, source, json_extract(fields,'$.isbn') AS isbn,
      json_extract(fields,'$.author') AS creator, json_extract(fields,'$.edition') AS edition
      FROM items WHERE owner=? AND type=? ORDER BY created, id`).all(owner, type);
    const byId = new Map(books.map(book => [book.id, book]));
    const editions = new Map();
    const works = new Map();
    const sources = new Map();
    for (const book of books) {
      addBookLookup(editions, bookIsbn(book.isbn), book);
      addBookLookup(works, bookWorkKey(book), book);
      if (provider === 'douban' && doubanSubject(book.source)?.kind === 'book') addBookLookup(sources, doubanSubject(book.source).id, book);
    }
    if (provider === 'douban') {
      const refs = db.prepare(`SELECT r.item, r.external_id, r.facts FROM item_catalog_refs r JOIN items i ON i.id=r.item
        WHERE i.owner=? AND i.type=? AND r.provider='douban'`).all(owner, type);
      for (const ref of refs) {
        const book = byId.get(ref.item);
        const { isbn, match } = JSON.parse(ref.facts);
        const code = bookIsbn(book.isbn);
        const reference = bookIsbn(isbn);
        const agrees = (code && code === reference) || ((!code || !reference || code === reference) &&
          ['作者、译者及出版信息一致', '作者及出版信息一致'].includes(match));
        if (agrees) addBookLookup(sources, ref.external_id, book);
      }
    }
    return { editions, works, sources };
  }

  function filmSourceMatches(owner) {
    const type = IMPORT_TARGETS.film.type;
    const rows = db.prepare(`SELECT i.id, i.title, r.external_id, '' AS source FROM item_catalog_refs r
      JOIN items i ON i.id=r.item WHERE i.owner=? AND i.type=? AND r.provider='douban'
      UNION SELECT i.id, i.title, o.external_id, '' FROM item_origins o
      JOIN items i ON i.id=o.item AND i.owner=o.owner WHERE o.owner=? AND i.type=? AND o.provider='douban' AND o.kind='film'
      UNION SELECT id, title, '', source FROM items WHERE owner=? AND type=? AND source<>''`).all(owner, type, owner, type, owner, type);
    const result = new Map();
    for (const { id, title, external_id, source } of rows) {
      const subject = doubanSubject(source);
      addBookLookup(result, external_id || (subject?.kind === 'film' ? subject.id : ''), { id, title });
    }
    return result;
  }

  async function addCatalogItem(owner, kind, { reference, cover, status, tags }) {
    const { definition } = importDefinition(owner, kind);
    check(reference?.provider === 'douban', '请选择一个豆瓣条目');
    const ref = catalogReference('douban', reference.id, reference.title, kind, reference.url);
    const facts = reference.facts || {};
    const code = bookIsbn(facts.isbn);
    const existingItem = () => {
      if (kind === 'film') {
        const matches = filmSourceMatches(owner).get(ref.id) ?? [];
        check(matches.length <= 1, '有多条收藏使用同一豆瓣电影条目，请先核对', 409);
        return matches[0];
      }
      const explicit = db.prepare(`SELECT i.id, json_extract(i.fields, '$.isbn') AS isbn FROM items i
        WHERE i.owner=? AND i.type=? AND (
          EXISTS (SELECT 1 FROM item_origins o WHERE o.item=i.id AND o.owner=i.owner AND o.kind='book' AND o.provider='douban' AND o.external_id=?)
          OR EXISTS (SELECT 1 FROM item_catalog_refs r WHERE r.item=i.id AND r.provider='douban' AND r.external_id=?)
        )`).all(owner, definition.key, ref.id, ref.id);
      const books = bookImportLookups(owner, definition.key, 'douban');
      const exact = new Map([...explicit, ...(books.sources.get(ref.id) ?? [])].map(book => [book.id, book]));
      const matches = exact.size ? [...exact.values()] : books.editions.get(code) ?? [];
      check(matches.length <= 1, '书架上有多本可能是同一版本的书，请先核对版本', 409);
      const book = matches[0];
      check(!book || bookEditionDifference({ isbn: code }, book) !== 'ISBN 不同', '该豆瓣来源与书架上的 ISBN 有冲突，请先核对版本', 409);
      return book;
    };
    const image = typeof cover === 'string' && cover && !existingItem() ? await downloadImportCover(cover) : null;
    let existing;
    const item = saveWithCatalog(owner, definition.key, { catalogRef: { ...ref, facts } }, () => {
      existing = existingItem();
      if (existing) return existing.id;
      const current = importDefinition(owner, kind);
      const fields = Object.fromEntries(catalogFill(current.definition, { ...ref, facts, kind }, () => '')
        .filter(field => field.name.startsWith('ext-') && (kind !== 'film' || field.name !== 'ext-cut')).map(field => [field.name.slice(4), field.value]));
      const values = itemValues({ type: current.definition.key, title: ref.title, source: ref.url, status, fields, tags }, null, owner, current.registry);
      return addItem(owner, values, image);
    });
    return { id: item, existing: Boolean(existing) };
  }

  function importPlan(owner, provider, kind, raw, metadata) {
    const { definition, registry } = importDefinition(owner, kind);
    const normalized = normalizeImport(provider, kind, raw);
    const seen = new Set(db.prepare('SELECT external_id FROM item_origins WHERE owner=? AND provider=? AND kind=?').all(owner, provider, kind).map(row => row.external_id));
    if (kind === 'music' && (provider === 'douban' || provider === 'netease')) {
      const sources = db.prepare("SELECT source FROM items WHERE owner=? AND source<>''").all(owner);
      for (const { source } of sources) {
        const subject = provider === 'douban' ? doubanSubject(source) : null;
        const id = subject?.kind === kind ? subject.id : provider === 'netease' ? neteaseAlbum(source) : '';
        if (id) seen.add(id);
      }
    }
    const books = kind === 'book' ? bookImportLookups(owner, definition.key, provider) : null;
    const films = kind === 'film' ? filmSourceMatches(owner) : null;
    const planned = new Map();
    const inBatch = new Set();
    const entries = normalized.records.map(original => {
      const record = metadata?.get(original.externalId)?.record || original;
      if (seen.has(record.externalId)) return { record, state: 'duplicate', detail: '已有相同来源的收藏' };
      if (inBatch.has(record.externalId)) return { record, state: 'duplicate', detail: '本批包含相同来源的条目' };
      const code = books && bookIsbn(record.isbn);
      const candidates = films?.get(record.externalId) || books?.sources.get(record.externalId) || books?.editions.get(code) || [];
      if (candidates.length > 1) return { record, state: 'duplicate', detail: '有多个现存同版条目，需先核对归属' };
      if (candidates.length === 1) {
        const book = candidates[0];
        const reason = films ? '豆瓣电影条目相同' : books.sources.has(record.externalId) ? '已有同版豆瓣来源' : 'ISBN 相同';
        if (books && bookEditionDifference(record, book) === 'ISBN 不同') {
          return { record, state: 'duplicate', detail: `「${book.title}」的来源与 ISBN 有冲突，需核对版本` };
        }
        if (record.externalId.startsWith('local-')) return { record, state: 'duplicate', detail: `与「${book.title}」的 ISBN 相同` };
        inBatch.add(record.externalId);
        return { record, state: 'associate', existing: book.id, detail: `${reason} · 关联到「${book.title}」` };
      }
      if (code && planned.has(code)) return { record, state: 'duplicate', detail: `与本批「${planned.get(code)}」的 ISBN 相同` };
      try {
        const values = itemValues(importItem(record, kind, definition.fields), null, owner, registry);
        inBatch.add(record.externalId);
        if (code) planned.set(code, record.title);
        const similar = books?.works.get(bookWorkKey(record))?.slice(0, 3).map(book => ({
          id: book.id, title: book.title, isbn: book.isbn, edition: book.edition,
          reason: bookEditionDifference({ ...record, edition: record.details }, book),
        }));
        return { record, state: 'ready', values, ...(similar?.length ? { similar } : {}) };
      } catch (error) {
        if (error.status !== 400) throw error;
        return { record, state: 'invalid', detail: error.message };
      }
    });
    return { entries, ignored: normalized.ignored };
  }

  function checkFill(owner, rows, kind, options) {
    if (!rows.length) return;
    for (const provider of new Set(rows.map(row => row.provider))) {
      if (options.enhance || options.lookup || (provider === 'weread' && options.apiKey)) requireCapability(owner, provider);
    }
    if (options.lookup && kind === 'book') requireCapability(owner, 'douban');
  }

  async function fillImported(owner, rows, kind, options) {
    checkFill(owner, rows, kind, options);
    const result = [];
    for (let offset = 0; offset < rows.length; offset += 3) {
      result.push(...await Promise.all(rows.slice(offset, offset + 3).map(({ record, provider, cover }) => enrichImport(record, kind, provider,
        { apiKey: options.apiKey, lookup: options.lookup === true, download: options.enhance === true && !cover,
          repair: options.repair === true, sourcePage: options.enhance === true }))));
    }
    checkFill(owner, rows, kind, options);
    return result;
  }

  async function commitCollectionImport(owner, body) {
    const { kind, provider, records } = body;
    const pending = importPlan(owner, provider, kind, records).entries.filter(entry => entry.state === 'ready');
    check(!(body.enhance || body.lookup || body.apiKey) || pending.length <= IMPORT_METADATA_BATCH, `每批最多补全 ${IMPORT_METADATA_BATCH} 条记录`);
    const metadata = await fillImported(owner, pending.map(({ record }) => ({ provider, record })), kind, body);
    const resolved = new Map(pending.map((entry, index) => [entry.record.externalId, metadata[index]]));
    db.exec('BEGIN IMMEDIATE');
    try {
      const { entries, ignored } = importPlan(owner, provider, kind, records, resolved);
      const origin = db.prepare('INSERT INTO item_origins (owner,item,provider,kind,external_id,rating,reading_context) VALUES (?, ?, ?, ?, ?, ?, ?)');
      let imported = 0;
      let associated = 0;
      for (const { record, state, values, existing } of entries) {
        const context = JSON.stringify({ shortNote: record.note, date: record.date, status: record.status });
        if (state === 'associate') {
          origin.run(owner, existing, provider, kind, record.externalId, record.rating, context);
          if (record.source) insertReference(existing, { provider, id: record.externalId,
            title: record.title, name: provider === 'douban' ? '豆瓣' : '微信读书', url: record.source,
            facts: doubanFacts(kind, record) });
          associated++;
        }
        if (state === 'ready') {
          const details = resolved.get(record.externalId);
          const item = addItem(owner, values, details?.image);
          origin.run(owner, item, provider, kind, record.externalId, record.rating, kind === 'film' ? context : '{}');
          for (const ref of details?.refs || []) insertReference(item, ref);
          imported++;
        }
      }
      const skipped = entries.length + ignored - imported - associated;
      const duplicates = entries.filter(entry => entry.state === 'duplicate').length;
      db.exec('COMMIT');
      return { imported, skipped, duplicates, ...(associated ? { associated } : {}) };
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function originsForRepair(owner, kind, ids = null) {
    return db.prepare(`WITH eligible AS (SELECT i.id, i.title, i.fields, i.source, i.status, i.recorded, i.created, i.cover_mime IS NOT NULL OR i.cover_asset<>'' AS cover,
      COALESCE((SELECT r.url FROM item_catalog_refs r WHERE r.item=i.id AND r.provider=o.provider AND r.external_id=o.external_id), i.source) AS origin_source,
      o.provider, o.external_id, (SELECT count(*) FROM item_catalog_refs r WHERE r.item=i.id) AS references_count,
      ROW_NUMBER() OVER (PARTITION BY i.id ORDER BY CASE WHEN o.reading_context='{}' THEN 0 ELSE 1 END, o.provider, o.external_id) AS preference
      FROM item_origins o JOIN items i ON i.id=o.item AND i.owner=o.owner WHERE o.owner=? AND o.kind=? AND i.type=?
      AND (? IS NULL OR i.id IN (SELECT value FROM json_each(?))))
      SELECT * FROM eligible WHERE preference=1 ORDER BY created DESC, id LIMIT 2000`)
      .all(owner, kind, IMPORT_TARGETS[kind].type, ids ? 1 : null, JSON.stringify(ids));
  }

  async function repairImportedItems(owner, body) {
    const { kind, ids } = body;
    importDefinition(owner, kind);
    check(Array.isArray(ids) && ids.length > 0 && ids.length <= IMPORT_METADATA_BATCH && ids.every(id => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id)), '请选择已导入的条目');
    const rows = originsForRepair(owner, kind, ids);
    const fills = await fillImported(owner, rows.map(row => {
      const fields = JSON.parse(row.fields);
      return { provider: row.provider, cover: row.cover, record: { title: row.title, externalId: row.external_id, source: row.origin_source,
        creator: fields[IMPORT_TARGETS[kind].people] || '', details: fields[IMPORT_TARGETS[kind].details] || '', isbn: fields.isbn || '' } };
    }), kind, { ...body, enhance: true, repair: true });
    db.exec('BEGIN IMMEDIATE');
    let updated = 0;
    let coversAdded = 0;
    let coversMissing = 0;
    try {
      const { definition, registry } = importDefinition(owner, kind);
      for (const [index, row] of rows.entries()) {
        const current = owned(owner, row.id);
        if (current?.type !== definition.key || current.source !== row.source) continue;
        const fill = fills[index];
        const prior = JSON.parse(current.fields);
        const proposed = importItem(fill.record, kind, definition.fields).fields;
        const fieldChanges = Object.fromEntries(Object.entries(proposed).filter(([key]) => prior[key] === undefined || prior[key] === ''));
        const currentIsbn = normalizeIsbn(String(prior.isbn || ''));
        const currentRefs = db.prepare('SELECT provider, external_id, facts FROM item_catalog_refs WHERE item=?').all(row.id);
        const changedRefs = fill.refs.filter(ref => {
          if (currentIsbn && ref.provider !== row.provider && ref.facts?.isbn !== isbn13(currentIsbn)) return false;
          const prior = currentRefs.find(entry => entry.provider === ref.provider && entry.external_id === ref.id);
          if (!prior) return true;
          const existing = JSON.parse(prior.facts);
          return Object.entries(ref.facts || {}).some(([key, value]) => value && (!existing[key] || (ref.refresh && existing[key] !== value)));
        });
        const image = !current.cover_asset && !current.cover_mime && fill.image;
        if (image) coversAdded++;
        else if (!current.cover_asset && !current.cover_mime) coversMissing++;
        if (!Object.keys(fieldChanges).length && !changedRefs.length && !image) continue;
        const values = itemValues({ fieldChanges }, current, owner, registry);
        if (Object.keys(fieldChanges).length) db.prepare('UPDATE items SET fields=?, display_fields=?, updated=? WHERE id=? AND owner=?').run(values[3], values.at(-1), now(), row.id, owner);
        if (image) db.prepare('UPDATE items SET cover_mime=?, cover=?, updated=? WHERE id=? AND owner=?').run(...picture(image), now(), row.id, owner);
        for (const ref of changedRefs) insertReference(row.id, ref);
        updated++;
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return { checked: rows.length, updated, coversAdded, coversMissing };
  }

  return { importDefinition, previewWritings, commitWritings, selectedBookVersion, addCatalogItem, importPlan, originsForRepair, repairImportedItems, commitCollectionImport };
}
