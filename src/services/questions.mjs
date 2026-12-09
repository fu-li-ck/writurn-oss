import {check,string} from '../manifest.mjs';
import {snapshotId} from './writing-history.mjs';

export const QUESTION_TYPE='liucang-questions/question';
const ESSAY='liucang-essays/essay';
export function createQuestions({db,owned,requireCapability,materials}) {
  const brief=row=>({id:row.id,title:row.title,type:row.type,category:row.category});
  const targets=id=>db.prepare('SELECT target FROM writing_discussions WHERE writing=? ORDER BY position,target').all(id).map(r=>r.target);
  function validate(owner,body,old,type) {
    if(body.discussionTargets===undefined)return;
    requireCapability(owner,'comparative-writing');
    check(type===ESSAY,'只有随笔文稿可以关联多个讨论对象');
    const ids=body.discussionTargets;
    check(Array.isArray(ids)&&ids.length<=20&&new Set(ids).size===ids.length,'最多选择 20 个不重复的讨论对象');
    for(const id of ids) {
      const row=typeof id==='string'&&owned(owner,id);
      check(row&&id!==old?.id&&row.type!==QUESTION_TYPE&&!db.prepare('SELECT 1 FROM item_origins WHERE item=? AND kind=\'book-writing\'').get(id),'请选择自己收藏的作品或资料；阅读片段请放入问题页');
    }
  }
  function sync(owner,id,body) {
    const row=owned(owner,id);
    if(row.type!==ESSAY){db.prepare('DELETE FROM writing_discussions WHERE writing=?').run(id);return;}
    if(body.discussionTargets===undefined)return;
    validate(owner,body,row,row.type);
    db.prepare('DELETE FROM writing_discussions WHERE writing=?').run(id);
    const add=db.prepare('INSERT INTO writing_discussions VALUES (?,?,?)');
    body.discussionTargets.forEach((target,index)=>add.run(id,target,index));
  }
  function links(owner,id) {
    const query=(sql)=>db.prepare(sql).all(id,owner,owner).map(brief);
    return {
      discussionWorks:query('SELECT t.* FROM writing_discussions d JOIN items t ON t.id=d.target JOIN items w ON w.id=d.writing WHERE d.writing=? AND t.owner=? AND w.owner=? ORDER BY d.position,t.id'),
      discussedBy:query('SELECT w.* FROM writing_discussions d JOIN items t ON t.id=d.target JOIN items w ON w.id=d.writing WHERE d.target=? AND t.owner=? AND w.owner=? ORDER BY w.updated DESC,w.id'),
      questionPages:query('SELECT DISTINCT q.* FROM question_materials m JOIN items q ON q.id=m.question JOIN items t ON t.id=m.target WHERE m.target=? AND q.owner=? AND t.owner=? ORDER BY q.updated DESC,q.id')
    };
  }
  function question(owner,id) {const row=owned(owner,id);check(row?.type===QUESTION_TYPE,'问题页不存在',404);return row;}
  function read(owner,id) {
    const row=question(owner,id),refs=db.prepare('SELECT target,passage_key AS passageKey,note,position FROM question_materials WHERE question=? ORDER BY position,target,passage_key').all(id);
    const sources=materials.readMany(owner,refs.map(r=>r.target));
    return {id,title:row.title,body:row.body,bodyFormat:row.body_format,updated:row.updated,contentVersion:snapshotId(row),materials:refs.map(ref=>{
      const source=sources.get(ref.target),passage=ref.passageKey&&source?.passages.find(p=>p.key===ref.passageKey);
      return {...ref,title:source?.title||'材料已不可用',category:source?.category||'',metadata:source?.metadata||'',passage:passage||null,missing:Boolean(ref.passageKey&&!passage)};
    })};
  }
  function save(owner,id,body) {
    requireCapability(owner,'questions');
    const row=question(owner,id);check(body.expectedContentVersion===snapshotId(row),'问题页已在别处更新，请刷新核对后再保存；本次输入仍保留',409);
    check(Array.isArray(body.materials)&&body.materials.length<=80,'每个问题页最多保留 80 条材料');
    const sources=materials.readMany(owner,body.materials.map(r=>r?.target)),seen=new Set();
    const refs=body.materials.map(ref=>{
      check(ref&&typeof ref==='object','材料格式无效');
      const target=string(ref.target,36,'材料标识',true),passageKey=string(ref.passageKey??'',200,'片段标识'),note=string(ref.note??'',1000,'关联理由');
      check(target!==id&&owned(owner,target)&&sources.has(target),'请选择自己收藏的材料');
      const key=JSON.stringify([target,passageKey]);check(!seen.has(key),'同一材料片段不必重复添加');seen.add(key);
      // Retain a previous reference when its passage disappears; never silently substitute another passage.
      check(!passageKey||sources.get(target).passages.some(p=>p.key===passageKey)||db.prepare('SELECT 1 FROM question_materials WHERE question=? AND target=? AND passage_key=?').get(id,target,passageKey),'材料片段已变化，请重新选择',409);
      return {target,passageKey,note};
    });
    db.exec('BEGIN IMMEDIATE');
    try {
      check(snapshotId(question(owner,id))===body.expectedContentVersion,'问题页已在别处更新，请刷新核对后再保存',409);
      db.prepare('DELETE FROM question_materials WHERE question=?').run(id);
      const add=db.prepare('INSERT INTO question_materials VALUES (?,?,?,?,?)');refs.forEach((r,i)=>add.run(id,r.target,r.passageKey,r.note,i));
      db.prepare('UPDATE items SET updated=? WHERE id=?').run(new Date(Math.max(Date.now(),Date.parse(row.updated)+1)).toISOString(),id);
      db.exec('COMMIT');
    }catch(error){db.exec('ROLLBACK');throw error;}
    return read(owner,id);
  }
  return {targets,validate,sync,links,read,save};
}
