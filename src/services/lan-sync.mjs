import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { randomBytes, createCipheriv, createDecipheriv, createHash } from 'node:crypto';
import { check } from '../manifest.mjs';

const MAX = 64 * 1024 * 1024;
const BASE_TABLES = {
  items: 'owner=?',
  film_viewings: 'item IN (SELECT id FROM items WHERE owner=?)',
  film_tickets: 'viewing IN (SELECT v.id FROM film_viewings v JOIN items i ON i.id=v.item WHERE i.owner=?)',
  book_editions: 'item IN (SELECT id FROM items WHERE owner=?)',
  book_groups: 'id IN (SELECT id FROM items WHERE owner=?)',
  book_group_members: 'group_id IN (SELECT id FROM items WHERE owner=?)',
  item_links: 'source IN (SELECT id FROM items WHERE owner=?)',
  item_citations: 'source IN (SELECT id FROM items WHERE owner=?)',
  item_origins: 'owner=?',
  book_reading_assignments: 'writing IN (SELECT id FROM items WHERE owner=?)',
  item_catalog_refs: 'item IN (SELECT id FROM items WHERE owner=?)',
  question_materials:'question IN (SELECT id FROM items WHERE owner=?)',
  writing_discussions:'writing IN (SELECT id FROM items WHERE owner=?)',
  writing_history:'owner=?',
  reading_addenda:'owner=?',
};
const encode = row => Object.fromEntries(Object.entries(row).map(([key,value]) => [key, value instanceof Uint8Array ? { bytes: Buffer.from(value).toString('base64') } : value]));
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const normalized = row => ({ ...row, ...('owner' in row ? { owner: '' } : {}) });
export function seal(key, value) {
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv);
  const bytes = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  return { iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: bytes.toString('base64') };
}
export function unseal(key, value) {
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(value.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(value.tag, 'base64'));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(value.data, 'base64')), decipher.final()]).toString());
}
async function read(stream) {
  const parts=[]; let size=0;
  for await (const part of stream) { size+=part.length; check(size<=MAX, '同步包超过 64 MB，请减少附件后重试',413); parts.push(part); }
  return JSON.parse(Buffer.concat(parts).toString());
}
export function privateAddress(address) {
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(address)) return false;
  const n=address.split('.').map(Number);
  return n.every(v=>v<=255) && (n[0]===10 || (n[0]===192 && n[1]===168) || (n[0]===172 && n[1]>=16 && n[1]<=31));
}

export function createLanSync({db, enabled, extraTables = {}, version = 1}) {
  const tables = { ...BASE_TABLES, ...extraTables };
  const offers=new Map(), previews=new Map();
  const schema=Object.fromEntries(Object.keys(tables).map(table=>[table,db.prepare(`PRAGMA table_info(${table})`).all()]));
  function snapshot(owner) {
    return { version, tables:Object.fromEntries(Object.entries(tables).map(([table,where])=>[table,db.prepare(`SELECT * FROM ${table} WHERE ${where}`).all(owner).map(encode)])) };
  }
  function plan(owner, payload) {
    check(payload?.version===version && payload.tables && Object.keys(payload.tables).length===Object.keys(tables).length,'同步版本不兼容');
    const changes=[];
    for(const [table,columns] of Object.entries(schema)) {
      const rows=payload.tables[table];
      check(Array.isArray(rows) && rows.length<=50000,'同步数据格式无效');
      const local=db.prepare(`SELECT * FROM ${table} WHERE ${tables[table]}`).all(owner).map(encode);
      const keys=columns.filter(c=>c.pk).sort((a,b)=>a.pk-b.pk).map(c=>c.name);
      const identity=row=>JSON.stringify(keys.map(key=>key==='owner'?owner:row[key]));
      const index=new Map(local.map(row=>[identity(row),row]));
      const seen=new Set();
      for(const input of rows) {
        check(input && typeof input==='object' && Object.keys(input).length===columns.length && columns.every(c=>Object.hasOwn(input,c.name)),'同步字段不兼容');
        const row={...input,...('owner' in input?{owner}:{})};
        for(const c of columns) {
          const value=row[c.name];
          check(value===null || typeof value==='string' || (typeof value==='number' && Number.isFinite(value)) ||
            (c.type==='BLOB' && value && typeof value.bytes==='string' && /^[A-Za-z0-9+/]*={0,2}$/.test(value.bytes)), '同步字段值无效');
        }
        const key=identity(row);check(!seen.has(key),'同步包内存在重复标识');seen.add(key);
        const before=index.get(key);
        if(before && hash(normalized(before))===hash(normalized(row)))continue;
        changes.push({table,key,row,before:before?hash(before):null,conflict:Boolean(before), title:row.title || row.note || row.id || row.item || row.source || row.writing || row.viewing});
      }
    }
    return changes;
  }
  async function stop(owner) {
    const offer=offers.get(owner);if(!offer)return;
    clearTimeout(offer.timer);offers.delete(owner);offer.server.closeAllConnections();await new Promise(resolve=>offer.server.close(resolve));
  }
  async function offer(owner) {
    await stop(owner);enabled(owner);
    const key=randomBytes(32), used=new Set(), expires=Date.now()+600000;
    let busy=0;
    const server=createServer(async(req,res)=>{
      res.setHeader('Cache-Control','no-store');
      try {
        check(req.method==='POST' && req.url==='/exchange' && !req.headers.origin,'无效同步请求',403);
        check(Date.now()<expires && busy<2,'配对已过期或正在忙碌',429);enabled(owner);busy++;
        try {
          const request=unseal(key,await read(req));
          check(request.op==='snapshot' && typeof request.nonce==='string' && !used.has(request.nonce) && Math.abs(Date.now()-request.time)<60000,'配对请求已过期或重复',403);
          used.add(request.nonce);check(used.size<=100,'请重新生成配对码',429);
          const response=JSON.stringify(seal(key,{...snapshot(owner),nonce:request.nonce}));
          check(Buffer.byteLength(response)<=MAX,'同步包超过 64 MB',413);
          res.writeHead(200,{'Content-Type':'application/json'});res.end(response);
        } finally {busy--;}
      } catch {res.writeHead(403);res.end('Pairing failed');}
    });
    server.requestTimeout=15000;server.headersTimeout=10000;
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'0.0.0.0',resolve);});
    const port=server.address().port;
    const addresses=Object.values(networkInterfaces()).flat().filter(n=>n.family==='IPv4' && !n.internal && privateAddress(n.address)).map(n=>n.address);
    const timer=setTimeout(()=>void stop(owner),600000);timer.unref();
    offers.set(owner,{server,timer});
    return {addresses,port,code:key.toString('base64url'),expires, hint:'接收设备输入这里的地址、端口与配对码。配对码允许读取本账户的完整收藏与阅读记录，请只交给自己的设备。'};
  }
  async function preview(owner,{address,port,code}) {
    enabled(owner);check(privateAddress(address),'请输入局域网 IPv4 地址');
    check(Number.isInteger(port) && port>1023 && port<65536,'端口无效');
    check(typeof code==='string' && /^[A-Za-z0-9_-]{43}$/.test(code),'配对码无效');
    const key=Buffer.from(code,'base64url'),nonce=randomBytes(24).toString('hex');
    let payload;
    try {
      const response=await fetch(`http://${address}:${port}/exchange`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(seal(key,{op:'snapshot',nonce,time:Date.now()})),redirect:'error',signal:AbortSignal.timeout(20000)});
      check(response.ok,'配对失败，请核对配对码或重新生成');
      payload=unseal(key,await read(response.body));check(payload.nonce===nonce,'同步响应无效');
    } catch(error) {throw Object.assign(new Error(error.status?error.message:'连接失败。请确认同一 Wi-Fi 或手机热点，检查设备隔离、防火墙和配对码是否过期。'),{status:400});}
    enabled(owner);
    return previewPayload(owner,payload);
  }
  function previewPayload(owner,payload) {
    enabled(owner);
    const changes=plan(owner,payload),id=randomBytes(24).toString('hex');
    for(const [id,entry] of previews)if(entry.expires<Date.now() || entry.owner===owner)previews.delete(id);
    previews.set(id,{owner,payload,changes,expires:Date.now()+600000});
    return {id,added:changes.filter(c=>!c.conflict).length,conflicts:changes.filter(c=>c.conflict).map(c=>({table:c.table,title:String(c.title).slice(0,150)})),items:payload.tables.items.length};
  }
  function commit(owner,{id}) {
    enabled(owner);const entry=previews.get(id);check(entry?.owner===owner && entry.expires>Date.now(),'预览已过期，请重新连接',409);
    db.exec('BEGIN IMMEDIATE');let added=0,conflicts=0;const captureBefore=db.historyCapturePaused;db.historyCapturePaused=true;
    try {
      const current=plan(owner,entry.payload);
      check(hash(current)===hash(entry.changes),'本机数据已变化，请重新预览',409);
      for(const change of current) {
        if(change.conflict){conflicts++;continue;}
        const {table,row}=change, columns=schema[table];
        // Foreign identifiers may only resolve inside the receiving account.
        for(const c of db.prepare(`PRAGMA foreign_key_list(${table})`).all().filter(c=>c.table!=='users')) {
          const target=c.table;
          const owned=target==='film_viewings'?db.prepare('SELECT 1 FROM film_viewings v JOIN items i ON i.id=v.item WHERE v.id=? AND i.owner=?').get(row[c.from],owner):db.prepare('SELECT 1 FROM items WHERE id=? AND owner=?').get(row[c.from],owner);
          check(owned,'关联条目缺失或属于其他账户，请先核对同步内容',409);
        }
        const values=columns.map(c=>row[c.name]?.bytes!==undefined?Buffer.from(row[c.name].bytes,'base64'):row[c.name]);
        db.prepare(`INSERT INTO ${table} (${columns.map(c=>c.name).join(',')}) VALUES (${columns.map(()=>'?').join(',')})`).run(...values);added++;
      }
      db.exec('COMMIT');previews.delete(id);return {added,conflicts};
    } catch(error){db.exec('ROLLBACK');if(!error.status)throw Object.assign(new Error('标识或关联冲突，本次同步未写入，请核对两端收藏。'),{status:409});throw error;}finally{db.historyCapturePaused=captureBefore;}
  }
  return {offer,stop,preview,previewPayload,commit,snapshot,plan};
}
