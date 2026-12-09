import { check } from '../manifest.mjs';
import { DOCUMENT_FORMATS, MAX_BODY_LENGTH } from '../../public/document-format.js';

export function createWritingDrafts({ db, owned }) {
  const select = db.prepare('SELECT * FROM writing_drafts WHERE owner=? AND id=?');
  const view = row => ({ id: row.id, title: row.title, updated: row.updated, revision: row.revision, payload: JSON.parse(row.payload) });
  function save(owner, id, input) {
    check(Number.isInteger(input.revision) && input.revision >= 0, '草稿版本无效');
    const p = input.payload;
    check(p && ['item','reading-writing','reading-addendum'].includes(p.form) && p.values && typeof p.values === 'object' && !Array.isArray(p.values), '草稿格式无效');
    check(typeof p.item === 'string' && typeof p.book === 'string', '草稿关联无效');
    check(!p.item || owned(owner, p.item), '原收藏不存在或无法访问', 404);
    check(!p.book || owned(owner, p.book), '对应书籍不存在或无法访问', 404);
    check(Object.keys(p.values).length <= 60 && Object.entries(p.values).every(([key, value]) => /^[a-z][a-zA-Z0-9-]{0,60}$/.test(key) && typeof value === 'string' && value.length <= (key === 'body' ? MAX_BODY_LENGTH : key === 'quote' && p.form === 'reading-writing' ? 12000 : 3000)), '草稿字段无效');
    check(typeof p.values.title === 'string' && p.values.title.length <= 150 && typeof p.values.body === 'string' && Object.hasOwn(DOCUMENT_FORMATS, p.values.bodyFormat), '草稿标题或正文格式无效');
    if(p.form==='reading-addendum')check(p.item&&p.values.body.length<=12000,'补记草稿需要原阅读记录且不超过 12000 字');
    const payload = JSON.stringify({ form: p.form, item: p.item, book: p.book, values: p.values, imageOmitted: p.imageOmitted === true });
    check(payload.length <= MAX_BODY_LENGTH + 100000, '草稿过大');
    const prior = select.get(owner,id);
    check(prior ? prior.revision === input.revision : input.revision === 0, '草稿已在另一处更新，请保存为副本', 409);
    const updated = new Date().toISOString(); const title = p.values.title.trim() || '未命名文稿';
    if (prior) db.prepare('UPDATE writing_drafts SET title=?,updated=?,payload=?,revision=revision+1 WHERE owner=? AND id=? AND revision=?').run(title, updated, payload, owner, id, input.revision);
    else {
      check(db.prepare('SELECT count(*) AS n FROM writing_drafts WHERE owner=?').get(owner).n < 100, '草稿已达 100 篇，请整理后继续');
      check(!db.prepare('SELECT id FROM writing_drafts WHERE id=?').get(id), '草稿标识冲突，请保存为副本', 409);
      db.prepare('INSERT INTO writing_drafts VALUES (?,?,?,?,?,1)').run(id,owner,title,updated,payload);
    }
    return view(select.get(owner,id));
  }
  return { save,
    list: owner => db.prepare("SELECT id,title,updated,revision,json_extract(payload,'$.item') AS item FROM writing_drafts WHERE owner=? ORDER BY updated DESC").all(owner),
    read: (owner,id) => { const row=select.get(owner,id); check(row,'草稿不存在',404); return view(row); },
    remove: (owner,id,revision) => {
      const row=select.get(owner,id); if (!row) return;
      check(Number(revision) === row.revision,'草稿已在另一处更新，请重新打开草稿箱',409);
      db.prepare('DELETE FROM writing_drafts WHERE owner=? AND id=? AND revision=?').run(owner,id,row.revision);
    },
  };
}
