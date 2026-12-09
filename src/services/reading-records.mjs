import { IMPORT_TARGETS } from '../../public/import-files.js';
import { check, string } from '../manifest.mjs';
import { WRITING_KIND } from '../imports.mjs';
import { id } from '../store.mjs';

export function createReadingRecords({ db, owned, readingCategory, itemValues, addItem }) {
  function readingContext(body, prior = {}) {
    const context = {...prior};
    for(const [key,max,label] of [['chapter',150,'章节'],['page',80,'页码或位置'],['quote',12000,'对应原文']])
      if(body[key] !== undefined)context[key]=string(body[key],max,label);
    return context;
  }
  const readingAssociations = `WITH manuscripts AS (
    SELECT w.item AS id, w.provider, w.book_external_id, w.reading_context
    FROM item_origins w WHERE w.owner=$owner AND w.kind='book-writing'
  ), editions AS (
    SELECT o.item AS book, o.provider, o.external_id FROM item_origins o JOIN items i ON i.id=o.item
      WHERE o.owner=$owner AND o.kind='book' AND i.type=$bookType
    UNION SELECT r.item, r.provider, r.external_id FROM item_catalog_refs r JOIN items i ON i.id=r.item
      WHERE i.owner=$owner AND i.type=$bookType AND r.provider='douban'
  ), assignments AS (
    SELECT w.id, a.book FROM manuscripts w JOIN book_reading_assignments a ON a.writing=w.id
      JOIN items i ON i.id=a.book WHERE i.owner=$owner AND i.type=$bookType
  ), matches AS (
    SELECT id, book FROM assignments
    UNION SELECT w.id, e.book FROM manuscripts w JOIN editions e
      ON w.provider=e.provider AND w.book_external_id=e.external_id
      WHERE NOT EXISTS (SELECT 1 FROM assignments a WHERE a.id=w.id)
  )`;
  const readingParams = owner => ({ $owner: owner, $bookType: IMPORT_TARGETS.book.type });
  const readingListFields = `i.id, i.title, i.recorded, w.provider, json_extract(w.reading_context, '$.kind') AS writingKind,
    COALESCE(NULLIF(json_extract(w.reading_context, '$.bookTitle'), ''), json_extract(i.fields, '$.series'), '') AS bookTitle`;

  function unassignedReadings(owner, count = false) {
    const query = db.prepare(`${readingAssociations}
      SELECT ${count ? 'COUNT(*) AS count' : readingListFields} FROM manuscripts w JOIN items i ON i.id=w.id
      WHERE NOT EXISTS (SELECT 1 FROM matches m WHERE m.id=w.id)
      ${count ? '' : 'ORDER BY bookTitle, i.recorded DESC, i.title, i.id'}`);
    return count ? query.get(readingParams(owner)).count : query.all(readingParams(owner));
  }

  const bookReadings = (owner, item) => db.prepare(`${readingAssociations}
    SELECT ${readingListFields}, substr(i.body, 1, 360) AS excerpt, i.body_format AS bodyFormat FROM matches m JOIN manuscripts w ON w.id=m.id JOIN items i ON i.id=m.id
    WHERE m.book=$item ORDER BY i.recorded DESC, i.title, i.id`).all({ ...readingParams(owner), $item: item });

  const readingBooks = (owner, item) => db.prepare(`${readingAssociations}
    SELECT i.id, i.title, i.category, i.recorded FROM matches m JOIN items i ON i.id=m.book
    WHERE m.id=$item ORDER BY i.title, i.id`).all({ ...readingParams(owner), $item: item });

  function assignReading(owner, writing, book) {
    check(typeof book === 'string' && owned(owner, book)?.type === IMPORT_TARGETS.book.type, '请选择自己书架中的一个版本', 404);
    db.prepare(`INSERT INTO book_reading_assignments (writing, book) VALUES (?,?)
      ON CONFLICT(writing) DO UPDATE SET book=excluded.book`).run(writing, book);
  }


  function saveBookWriting(owner, book, body) {
    check(owned(owner, book)?.type === IMPORT_TARGETS.book.type, '书籍不存在', 404);
    check(['annotation', 'thought', 'review'].includes(body.kind), '请选择阅读记录类型');
    check(typeof body.body === 'string' && body.body.trim(), '请填写正文');
    const values = itemValues({ title: body.title, body: body.body, bodyFormat: body.bodyFormat,
      category: readingCategory, visibility: 'private' }, null, owner);
    const context=readingContext(body,{kind:body.kind});
    db.exec('BEGIN IMMEDIATE');
    try {
      const item = addItem(owner, values);
      db.prepare('INSERT INTO item_origins (owner,item,provider,kind,external_id,reading_context) VALUES (?,?,?,?,?,?)')
        .run(owner, item, 'liucang', WRITING_KIND, item, JSON.stringify(context));
      assignReading(owner, item, book);
      db.exec('COMMIT');
      return { id: item };
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }


  const readingLinks = owner => db.prepare(`${readingAssociations} SELECT id AS writing, book FROM matches`).all(readingParams(owner));
  return { unassignedReadings, bookReadings, readingBooks, assignReading, saveBookWriting, readingLinks, readingContext };
}
