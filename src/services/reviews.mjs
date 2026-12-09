import { check } from '../manifest.mjs';
import { REVIEW_ESSAY, REVIEW_KINDS } from '../../public/review-links.js';

export function createReviews({ db, owned }) {
  const target = writing => db.prepare('SELECT target FROM work_reviews WHERE writing=?').get(writing)?.target || '';
  function validate(owner, body, old, type, fields) {
    const kind = type === REVIEW_ESSAY && REVIEW_KINDS[fields.kind];
    const supplied = body.reviewTarget;
    check(supplied === undefined || typeof supplied === 'string', '评价对象只能选择一个作品条目');
    if (!kind) { check(!supplied, '只有书评、影评和乐评可以设置评价对象'); return ''; }
    const key = supplied ?? (old ? target(old.id) : '');
    check(key, `请为${kind.label}选择一部${kind.work}`);
    const work = owned(owner, key);
    check(work && work.id !== old?.id && work.type === kind.type, `请选择自己收藏的一部${kind.work}`);
    return key;
  }
  function sync(owner, writing, body) {
    const row = owned(owner,writing);
    const key = validate(owner,body,row,row.type,JSON.parse(row.fields));
    if (key) db.prepare('INSERT INTO work_reviews VALUES (?,?) ON CONFLICT(writing) DO UPDATE SET target=excluded.target').run(writing,key);
    else db.prepare('DELETE FROM work_reviews WHERE writing=?').run(writing);
  }
  const brief = row => row && ({id:row.id,title:row.title,type:row.type,category:row.category});
  function links(owner,item) {
    const work = target(item);
    return { reviewedWork: work ? brief(owned(owner,work)) : null,
      reviews: db.prepare(`SELECT i.id,i.title,i.type,i.category,i.body,i.body_format,i.updated FROM work_reviews r
        JOIN items i ON i.id=r.writing JOIN items w ON w.id=r.target
        WHERE r.target=? AND i.owner=? AND w.owner=? ORDER BY i.updated DESC,i.id`).all(item,owner,owner)
        .map(row => ({...brief(row), body:row.body,bodyFormat:row.body_format,updated:row.updated})) };
  }
  return { target, validate, sync, links };
}
