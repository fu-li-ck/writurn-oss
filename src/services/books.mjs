import { IMPORT_TARGETS } from '../../public/import-files.js';
import { check, string } from '../manifest.mjs';
import { id, now } from '../store.mjs';

export function createBooks({ db, owned, isBookGroup, syncCitations, itemValues, addItem, importDefinition }) {
  function bookGroups(owner) {
    const groups = db.prepare(`SELECT g.id, g.revision FROM book_groups g JOIN items i ON i.id=g.id
      WHERE i.owner=? ORDER BY i.title, i.id`).all(owner);
    const memberships = db.prepare(`SELECT m.group_id, m.item FROM book_group_members m JOIN items g ON g.id=m.group_id
      JOIN items i ON i.id=m.item WHERE g.owner=? AND i.owner=? AND i.type=? ORDER BY m.position`).all(owner, owner, IMPORT_TARGETS.book.type);
    const byGroup = Object.groupBy(memberships, row => row.group_id);
    return groups.map(group => ({ ...group, members: (byGroup[group.id] || []).map(row => row.item) }));
  }

  function groupBooks(owner, group) {
    return db.prepare(`SELECT i.id, i.title, i.fields FROM book_group_members m JOIN items i ON i.id=m.item
      WHERE m.group_id=? AND i.owner=? AND i.type=? ORDER BY m.position`).all(group, owner, IMPORT_TARGETS.book.type)
      .map(({ fields, ...book }) => ({ ...book, fields: JSON.parse(fields) }));
  }

  function saveBookGroup(owner, target, body) {
    importDefinition(owner, 'book');
    const { members, revision } = body;
    const title = string(body.title, 150, '分组名称', true);
    const description = string(body.description, 3000, '分组说明');
    check(Array.isArray(members) && members.length <= 2000 && new Set(members).size === members.length &&
      members.every(item => typeof item === 'string' && /^[a-f0-9-]{36}$/.test(item)), '请选择有效的组内书籍');
    db.exec('BEGIN IMMEDIATE');
    try {
      const available = db.prepare(`SELECT COUNT(*) AS count FROM items WHERE owner=? AND type=?
        AND id IN (SELECT value FROM json_each(?))`).get(owner, IMPORT_TARGETS.book.type, JSON.stringify(members));
      check(available.count === members.length, '只能将自己的书籍加入分组', 404);
      let group = target;
      if (group) {
        check(owned(owner, group) && isBookGroup(group), '分组不存在', 404);
        const changed = db.prepare('UPDATE book_groups SET revision=revision+1 WHERE id=? AND revision=?')
          .run(group, Number.isSafeInteger(revision) ? revision : 0);
        check(changed.changes, '分组已更新，请重新打开后再编辑', 409);
        db.prepare('UPDATE items SET title=?, body=?, updated=? WHERE id=? AND owner=?').run(title, description, now(), group, owner);
        db.prepare('DELETE FROM book_group_members WHERE group_id=?').run(group);
        syncCitations(owner, group);
      } else {
        group = addItem(owner, itemValues({ title, body: description, category: '书籍分组', visibility: 'private' }, null, owner));
        db.prepare('INSERT INTO book_groups (id) VALUES (?)').run(group);
      }
      const insert = db.prepare('INSERT INTO book_group_members (group_id,item,position) VALUES (?,?,?)');
      for (const [position, member] of members.entries()) insert.run(group, member, position);
      db.exec('COMMIT');
      return group;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function editionGroups(owner) {
    const rows = db.prepare(`SELECT e.group_id, e.item, e.preferred FROM book_editions e JOIN items i ON i.id=e.item
      WHERE i.owner=? ORDER BY e.group_id, e.preferred DESC, i.created, e.item`).all(owner);
    return Object.values(Object.groupBy(rows, row => row.group_id)).filter(rows => rows.length > 1)
      .map(rows => ({ primary: rows[0].item, members: rows.map(row => row.item) }));
  }

  function saveEditionGroup(owner, anchor, { primary, members, expected }) {
    check(Array.isArray(members) && members.length > 0 && members.length <= 100 && members.includes(anchor) && members.includes(primary) &&
      members.every(item => typeof item === 'string' && /^[a-f0-9-]{36}$/.test(item)) && new Set(members).size === members.length &&
      Array.isArray(expected) && expected.length <= 100, '请选择这些收藏中的一本作为主版本');
    db.exec('BEGIN IMMEDIATE');
    try {
      const available = db.prepare(`SELECT id FROM items WHERE owner=? AND type=? AND id IN (SELECT value FROM json_each(?))`)
        .all(owner, IMPORT_TARGETS.book.type, JSON.stringify(members));
      check(available.length === members.length, '只能选择自己的书籍', 404);
      const groups = editionGroups(owner);
      const previous = groups.find(group => group.members.includes(anchor));
      check(JSON.stringify(previous?.members || [anchor]) === JSON.stringify(expected), '版本组已更新，请重新打开后再编辑', 409);
      check(groups.every(group => group === previous || !group.members.some(item => members.includes(item))), '所选书籍属于另一个版本组，请先在原组拆分', 409);
      const clear = db.prepare('DELETE FROM book_editions WHERE item=?');
      for (const item of previous?.members || [anchor]) clear.run(item);
      if (members.length > 1) {
        const group = id();
        const insert = db.prepare('INSERT INTO book_editions VALUES (?, ?, ?) ON CONFLICT(item) DO UPDATE SET group_id=excluded.group_id, preferred=excluded.preferred');
        for (const item of members) insert.run(item, group, item === primary ? 1 : 0);
      }
      db.exec('COMMIT');
      return editionGroups(owner);
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }


  return { bookGroups, groupBooks, saveBookGroup, editionGroups, saveEditionGroup };
}
