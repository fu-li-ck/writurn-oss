import { request } from 'node:https';
import { lookup } from 'node:dns/promises';
import { randomBytes, scrypt as derive } from 'node:crypto';
import { promisify } from 'node:util';
import { createLanSync, seal, unseal } from './lan-sync.mjs';
import { check, string } from '../manifest.mjs';
import { publicAddress } from './research.mjs';
import { createSyncRegisters, syncDigest,mergeVersions } from './sync-registers.mjs';
import { syncVault } from './sync-vault.mjs';
import { folderStore } from './sync-folder.mjs';
import { createNativeDrives,NATIVE_DRIVES } from './native-drives.mjs';

const scrypt = promisify(derive);
const MAX = 64 * 1024 * 1024;
const filePattern = /^liucang-\d{13}-[a-f0-9]{24}\.json$/;
export function davConfig(input) {
  let address;
  try { address = new URL(string(input.url, 1000, 'WebDAV 目录', true)); } catch { check(false,'WebDAV 目录地址无效'); }
  check(address.protocol === 'https:' && !address.username && !address.password && !address.search && !address.hash, '请使用不含凭据、参数或片段的 HTTPS WebDAV 目录地址');
  address.pathname = address.pathname.replace(/\/+$/, '') + '/';
  const username = string(input.username, 200, '用户名', true);
  check(!username.includes(':') && !/[\r\n]/.test(username), '用户名格式无效');
  check(typeof input.password === 'string' && input.password.length > 0 && input.password.length <= 4096, '请填写网盘授权密码');
  return { address, authorization:'Basic ' + Buffer.from(username + ':' + input.password).toString('base64') };
}

export async function davTransport({ address, authorization }, method, name = '', body = '', limit = MAX, options = {}) {
  const url = new URL(name, address);
  check(url.origin === address.origin && url.pathname.startsWith(address.pathname), '同步文件路径无效');
  const addresses = await lookup(url.hostname, {family:4,all:true});
  check(addresses.length && addresses.every(a => publicAddress(a.address)), '网盘地址必须解析到公网 IPv4，暂不支持内网地址');
  return new Promise((resolve,reject) => {
    const req = request(url, { method, agent:false, signal:AbortSignal.timeout(45000),
      lookup:(_host,options,cb)=>options.all?cb(null,[addresses[0]]):cb(null,addresses[0].address,4),
      headers:{Authorization:authorization, ...(method === 'PROPFIND' ? {Depth:'1','Content-Type':'application/xml; charset=utf-8'} : {}), ...(method === 'PUT' ? {...(options.etag?{'If-Match':options.etag}:{'If-None-Match':'*'}),'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)} : {})}
    }, res => {
      if(options.missing && res.statusCode===404){res.resume();return resolve({status:404,text:''});}
      if (![200,201,204,207].includes(res.statusCode)) {
        res.resume(); return reject(Object.assign(new Error(`网盘请求失败（HTTP ${res.statusCode}）：${[401,403].includes(res.statusCode)?'请检查用户名和授权密码':res.statusCode===404?'目录或文件不存在，请先在网盘创建目录':res.statusCode===412?'文件已存在，请重新上传':'请检查 WebDAV 地址、权限和服务状态；不跟随重定向'}`),{status:502}));
      }
      let size=0;const chunks=[];
      res.on('data',chunk=>{size+=chunk.length;if(size>limit)res.destroy(new Error('响应过大'));else chunks.push(chunk);});
      res.on('error',reject);res.on('end',()=>resolve({status:res.statusCode,etag:res.headers.etag,text:Buffer.concat(chunks).toString('utf8')}));
    });
    req.on('error',reject);req.end(body);
  });
}

export function davFiles(xml, address) {
  check(typeof xml === 'string' && !/<!DOCTYPE|<!ENTITY/i.test(xml), '网盘目录响应无效');
  const files = new Set();
  for (const match of xml.matchAll(/<(?:[\w-]+:)?href\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?href\s*>/gi)) {
    const href=match[1].trim().replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, '$1').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'");
    let url;try{url=new URL(href,address);}catch{continue;}
    if(url.origin!==address.origin || !url.pathname.startsWith(address.pathname))continue;
    const name=url.pathname.slice(address.pathname.length);
    if(filePattern.test(name))files.add(name);
  }
  return [...files].sort().reverse().map(name=>({name,created:new Date(Number(name.split('-')[1])).toISOString()}));
}

async function encryptionKey(password,salt) {
  check(typeof password==='string' && password.length>=12 && password.length<=256,'同步加密口令需为 12–256 个字符');
  return scrypt(password, salt, 32);
}
export async function encryptSnapshot(payload,password) {
  const salt=randomBytes(16);
  const value={format:'liucang-webdav@1',salt:salt.toString('base64'),sealed:seal(await encryptionKey(password,salt),payload)};
  const text=JSON.stringify(value);check(Buffer.byteLength(text)<=MAX,'同步包超过 64 MB，请减少附件');return text;
}
export async function decryptSnapshot(text,password) {
  let value;try{value=JSON.parse(text);}catch{check(false,'同步文件不是有效 JSON');}
  check(value?.format==='liucang-webdav@1' && typeof value.salt==='string' && /^[A-Za-z0-9+/]{22}==$/.test(value.salt),'同步包版本或盐值无效');
  const key=await encryptionKey(password,Buffer.from(value.salt,'base64'));
  try{return unseal(key,value.sealed);}catch{check(false,'解密失败，请检查同步口令；文件也可能已损坏');}
}

export function createCloudSync({db,enabled,transport=davTransport,official=[],vault=syncVault(),scheduler=false,nativeRequest}) {
  db.exec('CREATE TABLE IF NOT EXISTS cloud_sync_settings (owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, url TEXT NOT NULL, username TEXT NOT NULL)');
  const engine=createLanSync({db,enabled,version:2,extraTables:{
    writing_images:'owner=?', work_reviews:'writing IN (SELECT id FROM items WHERE owner=?)',
  }});
  const busy=new Set();
  const registers=createSyncRegisters({db,official});
  const native=createNativeDrives({db,vault,enabled,...(nativeRequest?{request:nativeRequest}:{})});
  db.exec('CREATE TABLE IF NOT EXISTS cloud_publications(owner TEXT NOT NULL,scope TEXT NOT NULL,sequence INTEGER NOT NULL,digest TEXT NOT NULL,PRIMARY KEY(owner,scope))');
  db.exec('CREATE TABLE IF NOT EXISTS cloud_auto(owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, credentials TEXT NOT NULL, scope TEXT NOT NULL, interval INTEGER NOT NULL, active INTEGER NOT NULL, last TEXT, error TEXT NOT NULL DEFAULT \'\')');
  const next=new Map();
  const job=owner=>db.prepare('SELECT * FROM cloud_auto WHERE owner=?').get(owner);
  function autoStatus(owner) {
    const entry=job(owner);if(!entry)return {active:false,interval:60,last:null,error:'',conflicts:[]};
    const plan=registers.prepare(owner,entry.scope);
    let publicConfig={};try{const config=entry.credentials?vault.unlock(entry.credentials):{};publicConfig={mode:config.mode,folder:config.folder};}catch{}
    return {...publicConfig,active:Boolean(entry.active),interval:entry.interval,last:entry.last,error:entry.error,busy:busy.has(owner),provider:entry.scope.split(':')[0],conflicts:plan.conflicts.map(c=>({...c,versions:c.versions.map(v=>({token:v.token,deleted:v.deleted,summary:v.deleted?'删除此记录':JSON.stringify(v.value.row,null,2).slice(0,2000)}))}))};
  }
  async function syncNow(owner) {
    const entry=job(owner);check(entry?.active,'请先开启自动同步',409);
    let credentials;
    try{credentials=vault.unlock(entry.credentials);}catch{check(false,'本机同步密钥不可用，请重新保存自动同步配置');}
    const stillActive=()=>{enabled(owner);const current=job(owner);check(current?.active&&current.credentials===entry.credentials,'自动同步配置已停止或改变',409);if(credentials.mode==='native')check(native.status(owner).some(c=>c.provider===credentials.provider&&c.connectionId===credentials.connectionId),'网盘授权已改变，请更新自动同步配置',409);};
    try {
      if(credentials.provider && credentials.provider!=='webdav') {
        enabled(owner);check(!busy.has(owner),'同步正在进行',409);busy.add(owner);
        try {
          const store=credentials.mode==='folder'?await folderStore(credentials.folder):await native.store(owner,credentials.provider);
          let payload={format:'liucang-auto@1',records:{}};
          for(const file of await store.list()) {
            const remote=await decryptSnapshot(await store.read(file),credentials.passphrase);stillActive();
            registers.validate(remote);
            for(const [id,versions] of Object.entries(remote.records))payload.records[id]=mergeVersions(payload.records[id],versions);
          }
          const plan=registers.prepare(owner,entry.scope,payload);stillActive();registers.apply(owner,entry.scope,plan);
          const digest=syncDigest(plan.payload),previous=db.prepare('SELECT * FROM cloud_publications WHERE owner=? AND scope=?').get(owner,entry.scope);
          const changed=previous?.digest!==digest;
          if(changed) {
            const sequence=Math.max(previous?.sequence||0,db.prepare('SELECT max(sequence) n FROM cloud_publications WHERE owner=?').get(owner).n||0)+1;
            db.prepare('INSERT INTO cloud_publications VALUES(?,?,?,?) ON CONFLICT(owner,scope) DO UPDATE SET sequence=excluded.sequence').run(owner,entry.scope,sequence,previous?.digest||'');
            const text=await encryptSnapshot(plan.payload,credentials.passphrase);stillActive();
            await store.write(`liucang-v1-${plan.state.device}-${sequence}.json`,text);
            db.prepare('UPDATE cloud_publications SET digest=? WHERE owner=? AND scope=?').run(digest,owner,entry.scope);
          }
          db.prepare('UPDATE cloud_auto SET last=?,error=? WHERE owner=?').run(new Date().toISOString(),'',owner);next.set(owner,Date.now()+entry.interval*1000);
          return {conflicts:plan.conflicts.length,changed};
        }finally{busy.delete(owner);}
      }
      const result=await run(owner,credentials,async config=>{
        const remote=await transport(config,'GET','liucang-auto-v1.json','',MAX,{missing:true});stillActive();
        check(remote.status===404 || (typeof remote.etag==='string'&&/^"[^\r\n]+"$/.test(remote.etag)),'网盘未提供强 ETag，无法安全自动同步，请使用手动快照');
        const payload=remote.status===404?null:await decryptSnapshot(remote.text,credentials.passphrase);stillActive();
        const plan=registers.prepare(owner,entry.scope,payload);
        registers.apply(owner,entry.scope,plan);
        const changed=syncDigest(payload)!==syncDigest(plan.payload);
        if(changed){const text=await encryptSnapshot(plan.payload,credentials.passphrase);stillActive();await transport(config,'PUT','liucang-auto-v1.json',text,MAX,{etag:remote.etag});}
        return {conflicts:plan.conflicts.length,changed};
      });
      db.prepare('UPDATE cloud_auto SET last=?,error=? WHERE owner=?').run(new Date().toISOString(),'',owner);
      next.set(owner,Date.now()+entry.interval*1000);return result;
    }catch(error){db.prepare('UPDATE cloud_auto SET error=? WHERE owner=?').run(error.message,owner);next.set(owner,Date.now()+Math.max(entry.interval,60)*1000);throw error;}
  }
  const timer=scheduler?setInterval(()=>{
    for(const {owner} of db.prepare('SELECT owner FROM cloud_auto WHERE active=1').all())if(!busy.has(owner)&&(next.get(owner)||0)<=Date.now()){
      next.set(owner,Date.now()+60000);void syncNow(owner).catch(()=>{});
    }
  },5000):null;
  timer?.unref();
  async function run(owner,input,operation) {
    enabled(owner);check(!busy.has(owner),'网盘同步正在进行，请稍后重试',409);busy.add(owner);
    try {
      const config=davConfig(input);const result=await operation(config);enabled(owner);return result;
    } catch(error) {if(error.status)throw error;throw Object.assign(new Error(error.code?.startsWith('ERR_SQLITE')?'同步数据或关联不兼容，本次数据库事务已回滚，请核对冲突与两端版本':'网盘连接失败或超时，请核对配置与网络后重试'),{status:502});}
    finally{busy.delete(owner);}
  }
  return {
    nativeStatus:native.status,
    nativeBegin:native.begin,
    nativeCallback:native.callback,
    nativeDisconnect:(owner,provider)=>{
      const result=native.disconnect(owner,provider),entry=job(owner);
      if(entry?.credentials){const config=vault.unlock(entry.credentials);if(config.mode==='native'&&config.provider===provider)db.prepare('UPDATE cloud_auto SET active=0,credentials=? WHERE owner=?').run('',owner);}
      return result;
    },
    close:()=>clearInterval(timer),
    autoStatus:owner=>{enabled(owner);return autoStatus(owner);},
    configureAuto:async(owner,input)=>{
      enabled(owner);check(typeof input.active==='boolean','自动同步开关无效');
      if(!input.active){db.prepare('UPDATE cloud_auto SET active=0,credentials=? WHERE owner=?').run('',owner);return autoStatus(owner);}
      check(!busy.has(owner),'同步正在进行，请完成后再更改配置',409);
      if(input.provider && input.provider!=='webdav') {
        check(NATIVE_DRIVES[input.provider],'请选择百度网盘或阿里云盘');
        check(['folder','native'].includes(input.mode),'请选择连接方式');
        await encryptionKey(input.passphrase,randomBytes(16));
        check(Number.isInteger(input.interval)&&input.interval>=30&&input.interval<=3600,'同步间隔需为 30–3600 秒');
        let folder='';
        if(input.mode==='folder') {check(input.bidirectional===true,'请先确认客户端已开启双向同步，而非单向备份');folder=(await folderStore(input.folder)).root;}
        const connectionId=native.status(owner).find(s=>s.provider===input.provider)?.connectionId;
        if(input.mode==='native')check(connectionId,'请先完成网盘授权');
        const secret={provider:input.provider,mode:input.mode,folder,passphrase:input.passphrase,connectionId};
        const scope=`${input.provider}:${input.mode}:${folder||connectionId}`;
        db.prepare('INSERT INTO cloud_auto(owner,credentials,scope,interval,active) VALUES(?,?,?,?,1) ON CONFLICT(owner) DO UPDATE SET credentials=excluded.credentials,scope=excluded.scope,interval=excluded.interval,active=1,error=\'\'').run(owner,vault.lock(secret),scope,input.interval);
        next.set(owner,0);return autoStatus(owner);
      }
      const config=davConfig(input);await encryptionKey(input.passphrase,randomBytes(16));
      check(Number.isInteger(input.interval)&&input.interval>=30&&input.interval<=3600,'同步间隔需为 30–3600 秒');
      const credentials=vault.lock({url:config.address.href,username:input.username,password:input.password,passphrase:input.passphrase});
      db.prepare('INSERT INTO cloud_auto(owner,credentials,scope,interval,active) VALUES(?,?,?,?,1) ON CONFLICT(owner) DO UPDATE SET credentials=excluded.credentials,scope=excluded.scope,interval=excluded.interval,active=1,error=\'\'').run(owner,credentials,config.address.href+'\n'+input.username.trim(),input.interval);
      db.prepare('INSERT INTO cloud_sync_settings VALUES(?,?,?) ON CONFLICT(owner) DO UPDATE SET url=excluded.url,username=excluded.username').run(owner,config.address.href,input.username);
      next.set(owner,0);return autoStatus(owner);
    },
    syncNow,
    resolve:(owner,input)=>{
      enabled(owner);check(!busy.has(owner),'同步正在进行，请稍后处理冲突',409);const entry=job(owner);check(entry,'未配置同步');
      registers.resolve(owner,entry.scope,input.id,input.token);next.set(owner,0);return autoStatus(owner);
    },
    settings:owner=>{enabled(owner);return db.prepare('SELECT url,username FROM cloud_sync_settings WHERE owner=?').get(owner) || {url:'',username:''};},
    save:(owner,input)=>{
      enabled(owner);const config=davConfig({...input,password:'validation-only'});
      const url=config.address.href,username=input.username.trim();
      db.prepare('INSERT INTO cloud_sync_settings VALUES (?,?,?) ON CONFLICT(owner) DO UPDATE SET url=excluded.url,username=excluded.username').run(owner,url,username);
      return {url,username};
    },
    list:(owner,input)=>run(owner,input,async config=>{
      const response=await transport(config,'PROPFIND','', '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/></d:prop></d:propfind>',2000000);
      check(response.status===207 && /<(?:[\w-]+:)?multistatus\b/i.test(response.text),'服务未返回 WebDAV 目录，请核对地址，不要填写网盘登录页面');
      return {files:davFiles(response.text,config.address)};
    }),
    upload:(owner,input)=>run(owner,input,async config=>{
      const body=await encryptSnapshot(engine.snapshot(owner),input.passphrase);enabled(owner);
      const name=`liucang-${Date.now()}-${randomBytes(12).toString('hex')}.json`;
      await transport(config,'PUT',name,body);return {name};
    }),
    preview:(owner,input)=>run(owner,input,async config=>{
      check(typeof input.name==='string' && filePattern.test(input.name),'请选择有效同步文件');
      const response=await transport(config,'GET',input.name);
      const payload=await decryptSnapshot(response.text,input.passphrase);
      return engine.previewPayload(owner,payload);
    }),
    commit:engine.commit,
  };
}
