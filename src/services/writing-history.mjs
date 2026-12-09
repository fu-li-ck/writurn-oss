import {check,string} from '../manifest.mjs';
import {digest,now} from '../store.mjs';

export const snapshotId=row=>digest(JSON.stringify([row.id,row.title,row.body,row.body_format,row.updated]));
const anchorOf=(row,context)=>digest(JSON.stringify([row.title,row.body,row.body_format,context]));
export function createWritingHistory({db,owned,requireCapability}) {
  function own(owner,item){const row=owned(owner,item);check(row,'文稿不存在或无法访问',404);return row;}
  function history(owner,item,params) {
    requireCapability(owner,'writing-history');const row=own(owner,item);
    const offset=Number(params.get('offset')||0);check(Number.isSafeInteger(offset)&&offset>=0,'分页参数无效');
    const latest=db.prepare('SELECT * FROM writing_history WHERE owner=? AND item=? ORDER BY saved DESC,rowid DESC LIMIT 1').get(owner,item);
    const key=latest&&latest.title===row.title&&latest.body===row.body&&latest.body_format===row.body_format?latest.id:snapshotId(row);
    if(key!==latest?.id)db.prepare('INSERT OR IGNORE INTO writing_history VALUES(?,?,?,?,?,?,?)').run(key,owner,item,row.title,row.body,row.body_format,row.updated);
    return {current:key,total:db.prepare('SELECT count(*) AS n FROM writing_history WHERE owner=? AND item=?').get(owner,item).n,
      versions:db.prepare(`SELECT id,title,saved,body_format AS bodyFormat,length(body) AS characters FROM writing_history WHERE owner=? AND item=? ORDER BY saved DESC,rowid DESC LIMIT 20 OFFSET ?`).all(owner,item,offset)};
  }
  function read(owner,item,version) {
    requireCapability(owner,'writing-history');own(owner,item);
    const row=db.prepare('SELECT id,title,body,body_format AS bodyFormat,saved FROM writing_history WHERE id=? AND item=? AND owner=?').get(version,item,owner);
    check(row,'历史版本不存在或无法访问',404);return row;
  }
  function reading(owner,item) {
    const row=own(owner,item),origin=db.prepare("SELECT reading_context FROM item_origins WHERE owner=? AND item=? AND kind='book-writing' ORDER BY provider,external_id LIMIT 1").get(owner,item);
    check(origin,'这不是书籍阅读记录',404);return {row,context:origin.reading_context};
  }
  function addenda(owner,item) {
    const {row,context}=reading(owner,item);
    return {anchorVersion:anchorOf(row,context),addenda:db.prepare(`SELECT id,body,created,anchor_title AS anchorTitle,anchor_body AS anchorBody,anchor_format AS anchorFormat,anchor_context AS anchorContext
      FROM reading_addenda WHERE owner=? AND item=? ORDER BY created,id`).all(owner,item).map(entry=>({...entry,anchorContext:JSON.parse(entry.anchorContext)}))};
  }
  function append(owner,item,body) {
    requireCapability(owner,'reading-addenda');
    check(body&&typeof body==='object'&&!Array.isArray(body),'请填写补记内容');
    check(typeof body.id==='string'&&/^[a-f0-9-]{36}$/.test(body.id),'补记标识无效');
    const content=string(body.body,12000,'补记正文',true);
    db.exec('BEGIN IMMEDIATE');
    try {
      const {row,context}=reading(owner,item);
      const existing=db.prepare('SELECT owner,item,body FROM reading_addenda WHERE id=?').get(body.id);
      if(existing){check(existing.owner===owner&&existing.item===item&&existing.body===content,'补记标识已用于其他内容，请重新起稿',409);db.exec('COMMIT');return {id:body.id};}
      check(body.anchorVersion===anchorOf(row,context),'原批注已变化。补记文字已保留，请重读最新批注后再保存。',409);
      db.prepare('INSERT INTO reading_addenda VALUES(?,?,?,?,?,?,?,?,?)').run(body.id,owner,item,content,now(),row.title,row.body,row.body_format,context);
      db.exec('COMMIT');return {id:body.id};
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  function archive(owner,item){requireCapability(owner,'writing-history');own(owner,item);return {version:1,kind:'huiwrite-writing-history',versions:db.prepare('SELECT id,title,body,body_format AS bodyFormat,saved FROM writing_history WHERE owner=? AND item=? ORDER BY saved,rowid').all(owner,item)};}
  return {history,read,archive,addenda,append};
}
