import { check, string } from '../manifest.mjs';
import { createHash } from 'node:crypto';
import { now } from '../store.mjs';
import { materialPassages, materialTerms, materialMatches, materialSnippet } from '../../public/writing-materials.js';

// No model calls or persistent index: all reads are constrained to the session owner.
export function createWritingMaterials({db, readingLinks}) {
  const version=value=>createHash('sha256').update(value).digest('hex');
  const sourceView=row=>{const context=JSON.parse(row.reading_context);return {chapter:context.chapter||'',page:context.page||'',version:version(row.reading_context)};};
  function library(owner) {
    const items = db.prepare(`SELECT id,title,type,category,body,body_format AS bodyFormat,fields,tags,source,recorded,updated
      FROM items WHERE owner=? ORDER BY updated DESC,id`).all(owner).map(row=>({...row,fields:JSON.parse(row.fields),tags:JSON.parse(row.tags)}));
    const byId = new Map(items.map(item=>[item.id,item]));
    const origins = new Map(), viewings = new Map(), parents = new Map(), children = new Map(), reviews = new Map(),sources=new Map(),addenda=new Map();
    const append=(map,id,value)=>map.set(id,[...(map.get(id)||[]),value]);
    for(const row of db.prepare('SELECT id,item,body,created,anchor_context FROM reading_addenda WHERE owner=? ORDER BY created,id').all(owner))append(addenda,row.item,{...row,anchorContext:JSON.parse(row.anchor_context)});
    for(const row of db.prepare('SELECT item,provider,kind,reading_context FROM item_origins WHERE owner=? ORDER BY provider,external_id').all(owner)) {
      append(origins,row.item,{provider:row.provider,readingContext:JSON.parse(row.reading_context)});
      if(row.kind==='book-writing'&&!sources.has(row.item))sources.set(row.item,sourceView(row));
    }
    for(const row of db.prepare(`SELECT v.id,v.item,v.date,v.venue,v.edition,v.note FROM film_viewings v JOIN items i ON i.id=v.item
      WHERE i.owner=? ORDER BY v.date DESC,v.id`).all(owner))append(viewings,row.item,row);
    for(const link of readingLinks(owner))if(byId.has(link.writing)&&byId.has(link.book)) {
      append(parents,link.writing,byId.get(link.book)); append(children,link.book,byId.get(link.writing));
    }
    for(const row of db.prepare(`SELECT r.writing,r.target FROM work_reviews r JOIN items w ON w.id=r.writing JOIN items t ON t.id=r.target
      WHERE w.owner=? AND t.owner=?`).all(owner,owner)) {
      if(!parents.has(row.writing))parents.set(row.writing,[byId.get(row.target)]);
      append(reviews,row.target,byId.get(row.writing));
    }
    const contexts = id => origins.get(id)?.find(origin=>origin.readingContext?.kind)?.readingContext || {};
    function material(item, related = false) {
      return {id:item.id,title:item.title,category:item.category,updated:item.updated,
        metadata:[item.fields.author || item.fields.director || item.fields.artist,item.fields.translator,item.fields.year || item.fields['release-year'],item.fields.edition,item.fields.theme,item.fields.doi,...item.tags].filter(Boolean).join(' · '),
        passages:materialPassages(item,{origins:origins.get(item.id),writtenFor:parents.get(item.id),viewings:viewings.get(item.id),addenda:addenda.get(item.id),
          ...(related ? {writings:(children.get(item.id)||[]).map(row=>({...row,readingContext:contexts(row.id),addenda:addenda.get(row.id)})),reviews:reviews.get(item.id)} : {})})};
    }
    return {items,byId,material,sources};
  }
  function search(owner, params) {
    const query=string(params.get('query')??'',200,'搜索词'),terms=materialTerms(query);
    check(terms.length <= 8 && query.split(/\s+/u).filter(Boolean).length<=8,'请使用不超过 8 个关键词');
    const scope=params.get('scope')||'all';check(['all','original','notes','viewing'].includes(scope),'素材范围无效');
    const offset=Number(params.get('offset')||0),limit=Number(params.get('limit')||20);
    check(Number.isSafeInteger(offset)&&offset>=0&&Number.isInteger(limit)&&limit>=1&&limit<=40,'分页参数无效');
    const preferred=(params.get('preferred')||'').split(',').filter(Boolean).slice(0,20),exclude=params.get('exclude')||'';
    const {items,material}=library(owner),results=[];
    for(const item of items) {
      if(item.id===exclude)continue;
      const work=material(item),metadata=[work.title,work.category,work.metadata].join(' ');
      const entries=work.passages.length?work.passages:[{key:'',label:'收藏资料',text:'',locator:'',bibliography:''}];
      for(const passage of entries) {
        if(passage.id===exclude)continue;
        if(scope!=='all'&&passage.scope!==scope)continue;
        const haystack=[metadata,passage.label,passage.locator,passage.bibliography,passage.parent?.title,passage.text].join('\n');
        if(!materialMatches(haystack,query))continue;
        results.push({id:work.id,title:work.title,category:work.category,metadata:work.metadata,key:passage.key,label:passage.label,
          locator:passage.locator,parent:passage.parent,snippet:materialSnippet(passage.text,query),updated:work.updated,
          relevance:query?(materialMatches(work.title,query)?2:materialMatches(passage.text,query)?1:0):0});
        if(!query&&scope==='all')break;
      }
    }
    const rank=row=>{const index=preferred.indexOf(row.id);return index<0?0:preferred.length-index;};
    results.sort((a,b)=>b.relevance-a.relevance||rank(b)-rank(a)||b.updated.localeCompare(a.updated)||a.id.localeCompare(b.id)||a.key.localeCompare(b.key));
    return {results:results.slice(offset,offset+limit),total:results.length,offset,limit};
  }
  function read(owner,id,exclude='') {
    const {byId,material,sources}=library(owner),item=byId.get(id);check(item,'素材不存在或无法访问',404);
    const result=material(item,true);result.passages=result.passages.filter(p=>p.id!==exclude);
    result.sources=Object.fromEntries([...new Set(result.passages.map(p=>p.id))].filter(id=>sources.has(id)).map(id=>[id,sources.get(id)]));return result;
  }
  function saveSource(owner,id,body) {
    check(body&&typeof body==='object'&&!Array.isArray(body),'请填写出处');
    check(Object.keys(body).every(key=>['chapter','page','version'].includes(key)),'此处只可修改章节和页码');
    const chapter=string(body.chapter,150,'章节'),page=string(body.page,80,'页码或位置');
    check(typeof body.version==='string'&&/^[a-f0-9]{64}$/.test(body.version),'请重新读取出处后再保存',409);
    db.exec('BEGIN IMMEDIATE');
    try {
      const row=db.prepare(`SELECT o.* FROM item_origins o JOIN items i ON i.id=o.item
        WHERE o.owner=? AND i.owner=? AND o.item=? AND o.kind='book-writing' ORDER BY o.provider,o.external_id LIMIT 1`).get(owner,owner,id);
      check(row,'阅读记录不存在或无法访问',404);
      check(version(row.reading_context)===body.version,'出处已在别处更新。你的输入已保留，请读取最新出处并核对。',409);
      const context={...JSON.parse(row.reading_context),chapter,page};
      db.prepare(`UPDATE item_origins SET reading_context=? WHERE owner=? AND item=? AND provider=? AND kind=? AND external_id=?`)
        .run(JSON.stringify(context),owner,id,row.provider,row.kind,row.external_id);
      db.prepare('UPDATE items SET updated=? WHERE id=? AND owner=?').run(now(),id,owner);
      db.exec('COMMIT');return sourceView({reading_context:JSON.stringify(context)});
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  function readMany(owner,ids) {
    const {byId,material}=library(owner);
    return new Map([...new Set(ids)].filter(id=>byId.has(id)).map(id=>[id,material(byId.get(id),true)]));
  }
  return {search,read,readMany,saveSource};
}
