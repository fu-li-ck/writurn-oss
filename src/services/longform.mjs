import { check } from '../manifest.mjs';
import { projectFields } from '../../public/document-format.js';
export const PROJECT='liucang-longform/project',CHAPTER='liucang-longform/chapter';
export function createLongform({db,owned}) {
  const chapters=(owner,project)=>db.prepare("SELECT * FROM items WHERE owner=? AND type=? AND json_extract(fields,'$.project')=? ORDER BY CAST(json_extract(fields,'$.position') AS REAL),created,id").all(owner,CHAPTER,project);
  function validate(owner,type,fields,old,body) {
    if(old&&[PROJECT,CHAPTER].includes(old.type)) {
      check(type===old.type,'著作和章节保留原类型，避免丢失结构关系',409);
      check(body.expectedUpdated===old.updated,'原稿已变化，请重新打开后再保存；当前文字可先保存副本',409);
    }
    if(type===PROJECT)check(fields.goal===undefined||fields.goal===''||(Number.isFinite(Number(fields.goal))&&Number(fields.goal)>=0&&Number(fields.goal)<=100000000),'参考字数无效');
    if(type===CHAPTER){check(owned(owner,fields.project)?.type===PROJECT,'请选择自己的有效著作');check(fields.position===undefined||Number.isFinite(Number(fields.position)),'章节位置无效');}
  }
  function protectDelete(owner,item){if(owned(owner,item)?.type===PROJECT)check(chapters(owner,item).length===0,'著作仍有章节，请先转移章节；也可以归档，保留原稿',409);}
  function reorder(owner,body,definition) {
    check(owned(owner,body.project)?.type===PROJECT,'著作不存在',404);
    const rows=chapters(owner,body.project),order=body.order;
    check(Array.isArray(order)&&order.length===rows.length&&order.every(x=>x&&typeof x.id==='string'&&typeof x.updated==='string')&&new Set(order.map(x=>x.id)).size===rows.length,'章节清单已变化，请重新加载',409);
    const map=new Map(rows.map(row=>[row.id,row]));
    check(order.every(entry=>map.has(entry.id)&&map.get(entry.id).updated===entry.updated),'章节已变化，请重新加载后排序',409);
    db.exec('BEGIN IMMEDIATE');
    try{order.forEach((entry,index)=>{const row=map.get(entry.id),fields={...JSON.parse(row.fields),position:index+1},updated=new Date(Math.max(Date.now(),Date.parse(row.updated)+1)).toISOString();db.prepare('UPDATE items SET fields=?,display_fields=?,updated=? WHERE id=? AND owner=?').run(JSON.stringify(fields),JSON.stringify(projectFields(fields,definition.fields)),updated,row.id,owner);});db.exec('COMMIT');}catch(error){db.exec('ROLLBACK');throw error;}
  }
  return {validate,protectDelete,reorder};
}
