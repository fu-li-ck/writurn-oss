import { createHash, randomUUID } from 'node:crypto';
import { manifest, check } from '../manifest.mjs';
import { storedDataIssues } from '../plugin-review.mjs';
import { pluginDataRows } from './plugin-versions.mjs';

const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
export const syncDigest = value => createHash('sha256').update(JSON.stringify(canonical(value)) ?? 'undefined').digest('hex');
const hash=syncDigest;
const encode = row => Object.fromEntries(Object.entries(row).map(([k,v])=>[k,k==='owner'?'':v instanceof Uint8Array?{bytes:Buffer.from(v).toString('base64')}:v]));
const clauses = {
  items:'owner=?', writing_images:'owner=?', film_viewings:'item IN (SELECT id FROM items WHERE owner=?)',
  film_tickets:'viewing IN (SELECT v.id FROM film_viewings v JOIN items i ON i.id=v.item WHERE i.owner=?)',
  book_editions:'item IN (SELECT id FROM items WHERE owner=?)', book_groups:'id IN (SELECT id FROM items WHERE owner=?)',
  book_group_members:'group_id IN (SELECT id FROM items WHERE owner=?)',
  item_links:'source IN (SELECT id FROM items WHERE owner=?)',work_reviews:'writing IN (SELECT id FROM items WHERE owner=?)',
  item_citations:'source IN (SELECT id FROM items WHERE owner=?)', item_origins:'owner=?',
  book_reading_assignments:'writing IN (SELECT id FROM items WHERE owner=?)',item_catalog_refs:'item IN (SELECT id FROM items WHERE owner=?)',
  plugins:"owner=? AND id<>'liucang-cloud-sync'",ticket_templates:'owner=?',editor_preferences:'owner=?',reading_preferences:'owner=?',
  home_inscriptions:'owner=?',presentation_preferences:'owner=?',category_covers:'owner=?',category_picks:'owner=?',
  shelf_preferences:'owner=?',layout_preferences:'owner=?',writing_drafts:'owner=?',export_drafts:'owner=?',
  room_assets:'owner=?',rooms:'owner=?',
  question_materials:'question IN (SELECT id FROM items WHERE owner=?)',
  writing_discussions:'writing IN (SELECT id FROM items WHERE owner=?)',
  writing_history:'owner=?',reading_addenda:'owner=?',
};
export const joinClock = (...clocks) => {
  const result=Object.create(null);
  for(const clock of clocks)for(const [id,n] of Object.entries(clock))result[id]=Math.max(result[id]||0,n);
  return result;
};
const dominates=(a,b)=>Object.entries(b).every(([id,n])=>(a[id]||0)>=n);
export function mergeVersions(a=[],b=[]) {
  const all=[...a,...b].filter((v,i,rows)=>rows.findIndex(other=>hash(other)===hash(v))===i);
  return all.filter(v=>!all.some(other=>other!==v && dominates(other.clock,v.clock) && !dominates(v.clock,other.clock))).sort((a,b)=>hash(a).localeCompare(hash(b)));
}

export function createSyncRegisters({db,official=[]}) {
  db.exec(`CREATE TABLE IF NOT EXISTS cloud_registers(owner TEXT NOT NULL, scope TEXT NOT NULL, state TEXT NOT NULL, PRIMARY KEY(owner,scope));
    CREATE TABLE IF NOT EXISTS cloud_devices(owner TEXT PRIMARY KEY, id TEXT NOT NULL);`);
  function schemas() {
    return Object.fromEntries(Object.entries(clauses).filter(([table])=>db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table))
      .map(([table,where])=>[table,{where,columns:db.prepare(`PRAGMA table_info(${table})`).all()}]));
  }
  function snapshot(owner) {
    const records=Object.create(null);
    for(const [table,{where,columns}] of Object.entries(schemas())) {
      for(const raw of db.prepare(`SELECT * FROM ${table} WHERE ${where}`).all(owner)) {
        const row=encode(raw),keys=columns.filter(c=>c.pk).sort((a,b)=>a.pk-b.pk).map(c=>row[c.name]);
        records[JSON.stringify([table,...keys])]={table,row};
      }
    }
    records['profile']={table:'profile',row:db.prepare('SELECT name,theme FROM users WHERE id=?').get(owner)};
    return records;
  }
  function load(owner,scope) {
    let device=db.prepare('SELECT id FROM cloud_devices WHERE owner=?').get(owner)?.id;
    if(!device){device=randomUUID();db.prepare('INSERT INTO cloud_devices VALUES(?,?)').run(owner,device);}
    const state=db.prepare('SELECT state FROM cloud_registers WHERE owner=? AND scope=?').get(owner,scope);
    return {device,...(state?JSON.parse(state.state):{records:{},applied:{}})};
  }
  function capture(owner,state) {
    const current=snapshot(owner);
    for(const id of new Set([...Object.keys(current),...Object.keys(state.applied)])) {
      const value=current[id]||null;
      if(hash(value)===hash(state.applied[id]||null))continue;
      const clock=joinClock(...(state.records[id]||[]).map(v=>v.clock));clock[state.device]=(clock[state.device]||0)+1;
      state.records[id]=[{clock,value}];
    }
    return current;
  }
  function validate(payload) {
    check(payload?.format==='liucang-auto@1' && payload.records && typeof payload.records==='object' && !Array.isArray(payload.records),'自动同步版本不兼容');
    check(Object.keys(payload.records).length<=100000,'同步记录过多');
    const schema=schemas();
    for(const [id,versions] of Object.entries(payload.records)) {
      check(Array.isArray(versions)&&versions.length>0&&versions.length<=32,'同步冲突版本过多');
      for(const v of versions) {
        check(v&&v.clock&&typeof v.clock==='object'&&!Array.isArray(v.clock)&&Object.keys(v.clock).length<=100,'同步版本无效');
        check(Object.entries(v.clock).every(([k,n])=>/^[a-f0-9-]{36}$/.test(k)&&Number.isSafeInteger(n)&&n>0),'同步版本无效');
        const record=v.value;if(record===null){check((()=>{try{const key=JSON.parse(id);return Array.isArray(key)&&Object.hasOwn(schema,key[0])&&key.length===schema[key[0]].columns.filter(c=>c.pk).length+1&&!(key[0]==='plugins'&&key.includes('liucang-cloud-sync'));}catch{return false;}})(),'删除标识无效');continue;}
        check(record&&typeof record==='object'&&record.row&&typeof record.row==='object','同步数据无效');
        if(record.table==='profile'){check(id==='profile'&&Object.keys(record.row).sort().join(',')==='name,theme'&&typeof record.row.name==='string'&&record.row.name.length<=32&&typeof record.row.theme==='string'&&record.row.theme.length<=200,'个人设置无效');continue;}
        const table=schema[record.table];check(table,'设备不支持同步包中的数据类型');
        const {columns}=table,row=record.row;
        check(Object.keys(row).length===columns.length&&columns.every(c=>Object.hasOwn(row,c.name)),'同步字段不兼容');
        check(columns.every(c=>row[c.name]===null||typeof row[c.name]==='string'||(typeof row[c.name]==='number'&&Number.isFinite(row[c.name]))||(c.type==='BLOB'&&typeof row[c.name]?.bytes==='string'&&/^[A-Za-z0-9+/]*={0,2}$/.test(row[c.name].bytes))),'同步字段无效');
        check(id===JSON.stringify([record.table,...columns.filter(c=>c.pk).sort((a,b)=>a.pk-b.pk).map(c=>row[c.name])]),'同步标识与字段不一致');
        if('owner' in row)check(row.owner==='','同步归属无效');
        if(record.table==='plugins') {
          check(row.id!=='liucang-cloud-sync','同步控制插件不得远程更改');
          const spec=manifest(JSON.parse(row.manifest));check(spec.id===row.id&&[0,1].includes(row.enabled),'插件清单无效');
          const builtin=official.find(p=>p.spec.id===row.id);
          check(!row.id.startsWith('liucang-')||builtin,'当前设备缺少此官方插件，请升级后同步');
          if(builtin)check(hash(spec)===hash(builtin.spec),'官方插件版本与本机不同，请先升级两端应用');
        }
      }
    }
  }
  function prepare(owner,scope,payload) {
    const state=load(owner,scope),current=capture(owner,state);
    const prior=structuredClone(state.records);
    if(payload){validate(payload);for(const [id,versions] of Object.entries(payload.records))state.records[id]=mergeVersions(state.records[id],versions);}
    const desired={...current},conflicts=[];
    for(const [id,versions] of Object.entries(state.records)) {
      const values=new Set(versions.map(v=>hash(v.value)));
      if(values.size>1){conflicts.push({id,table:versions.find(v=>v.value)?.value.table||'删除',title:current[id]?.row.title||current[id]?.row.name||id,versions:versions.map(v=>({token:hash(v),deleted:v.value===null,value:v.value}))});continue;}
      const value=versions[0].value;if(value)desired[id]=value;else delete desired[id];
    }
    // A remotely deleted parent cannot silently cascade into a locally retained
    // child. Preserve the parent as a concurrent version for explicit resolution.
    const schema=schemas(),desiredTargets=new Set(),currentTargets=new Map();
    for(const [id,record] of Object.entries(current))if(record.table!=='profile')for(const c of schema[record.table].columns.filter(c=>c.pk))currentTargets.set(JSON.stringify([record.table,c.name,record.row[c.name]]),[id,record]);
    for(const record of Object.values(desired))if(record.table!=='profile')for(const c of schema[record.table].columns.filter(c=>c.pk))desiredTargets.add(JSON.stringify([record.table,c.name,record.row[c.name]]));
    for(const record of Object.values(desired))if(record.table!=='profile') {
      for(const fk of db.prepare(`PRAGMA foreign_key_list(${record.table})`).all().filter(f=>f.table!=='users')) {
        const target=JSON.stringify([fk.table,fk.to,record.row[fk.from]]);
        if(record.row[fk.from]===null||desiredTargets.has(target))continue;
        const parent=currentTargets.get(target);
        if(!parent)continue;
        const [id,value]=parent,clock=joinClock(...(prior[id]||[]).map(v=>v.clock));clock[state.device]=(clock[state.device]||0)+1;
        state.records[id]=mergeVersions(state.records[id],[{clock,value}]);desired[id]=value;desiredTargets.add(target);
        conflicts.push({id,table:value.table,title:value.row.title||id,versions:state.records[id].map(v=>({token:hash(v),deleted:v.value===null,value:v.value}))});
      }
    }
    return {state,current,desired,conflicts,payload:{format:'liucang-auto@1',records:state.records}};
  }
  function apply(owner,scope,plan) {
    const schema=schemas();db.exec('BEGIN IMMEDIATE; PRAGMA defer_foreign_keys=ON');const captureBefore=db.historyCapturePaused;db.historyCapturePaused=true;
    try {
      check(hash(snapshot(owner))===hash(plan.current),'同步期间本机数据已变化，将在下次重试',409);
      const targets=new Set();
      for(const record of Object.values(plan.desired))if(record.table!=='profile')for(const column of schema[record.table].columns.filter(c=>c.pk))targets.add(JSON.stringify([record.table,column.name,record.row[column.name]]));
      // Verify global primary keys and every existing FK target before writes.
      for(const [id,record] of Object.entries(plan.desired)) {
        if(record.table==='profile')continue;
        const {columns,where}=schema[record.table],row={...record.row,...('owner' in record.row?{owner}:{})};
        const keys=columns.filter(c=>c.pk),existing=db.prepare(`SELECT 1 FROM ${record.table} WHERE ${keys.map(c=>c.name+'=?').join(' AND ')}`).get(...keys.map(c=>row[c.name]));
        check(!existing||plan.current[id],'同步标识属于其他账户，已停止写入',409);
        for(const fk of db.prepare(`PRAGMA foreign_key_list(${record.table})`).all().filter(f=>f.table!=='users')) {
          const target=targets.has(JSON.stringify([fk.table,fk.to,row[fk.from]]));
          check(row[fk.from]===null||target,'关联内容存在删除或修改冲突，请先解决相关冲突',409);
        }
      }
      // Remove child rows first. A parent deletion must never cascade into a retained row.
      for(const [id,record] of Object.entries(plan.current).reverse())if(!plan.desired[id]&&record.table!=='profile') {
        const keys=schema[record.table].columns.filter(c=>c.pk);
        db.prepare(`DELETE FROM ${record.table} WHERE ${keys.map(c=>c.name+'=?').join(' AND ')}`).run(...keys.map(c=>c.name==='owner'?owner:record.row[c.name]));
      }
      for(const [id,record] of Object.entries(plan.desired)) {
        if(hash(record)===hash(plan.current[id]))continue;
        if(record.table==='profile'){db.prepare('UPDATE users SET name=?,theme=? WHERE id=?').run(record.row.name,record.row.theme,owner);continue;}
        const columns=schema[record.table].columns,row=record.row,keys=columns.filter(c=>c.pk),updates=columns.filter(c=>!c.pk);
        db.prepare(`INSERT INTO ${record.table} (${columns.map(c=>c.name)}) VALUES (${columns.map(()=>'?')}) ON CONFLICT(${keys.map(c=>c.name)}) DO UPDATE SET ${updates.map(c=>c.name+'=excluded.'+c.name)}`).run(...columns.map(c=>c.name==='owner'?owner:row[c.name]?.bytes!==undefined?Buffer.from(row[c.name].bytes,'base64'):row[c.name]));
      }
      // Inspect the final collection *and* drafts within this transaction, as
      // a device can receive a schema and records in the same exchange.
      for (const [key, record] of Object.entries(plan.desired)) {
        if (record.table !== 'plugins' || plan.current[key]?.row.manifest === record.row.manifest) continue;
        const old = plan.current[key], next = JSON.parse(record.row.manifest);
        const issues = storedDataIssues(old ? JSON.parse(old.row.manifest) : null, next, pluginDataRows(db,owner,next.id));
        check(!issues.length, issues[0]?.message || '插件清单与同步内容不兼容', 409);
      }
      plan.state.applied=snapshot(owner);
      db.prepare('INSERT INTO cloud_registers VALUES(?,?,?) ON CONFLICT(owner,scope) DO UPDATE SET state=excluded.state').run(owner,scope,JSON.stringify(plan.state));
      db.exec('COMMIT');
    }catch(error){db.exec('ROLLBACK');throw error;}finally{db.historyCapturePaused=captureBefore;}
  }
  function resolve(owner,scope,id,token) {
    const state=load(owner,scope),versions=state.records[id];check(versions,'冲突已变化，请刷新',409);
    const current=snapshot(owner);
    check(hash(current[id]||null)===hash(state.applied[id]||null),'本机内容已变化，请先同步再处理冲突',409);
    const choice=versions.find(v=>hash(v)===token);check(choice,'冲突版本已变化，请刷新',409);
    const clock=joinClock(...versions.map(v=>v.clock));clock[state.device]=(clock[state.device]||0)+1;
    state.records[id]=[{clock,value:choice.value}];
    const desired={...current};if(choice.value)desired[id]=choice.value;else delete desired[id];
    apply(owner,scope,{state,current,desired});
  }
  return {prepare,apply,resolve,load,snapshot,validate};
}
