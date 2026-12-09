import test from 'node:test';
import assert from 'node:assert/strict';
import { createCloudSync,davConfig,davFiles,encryptSnapshot,decryptSnapshot } from '../src/services/cloud-sync.mjs';
import {openStore,createGuest} from '../src/store.mjs';

test('WebDAV config rejects URL credentials and directory traversal responses',()=>{
  const config=davConfig({url:'https://example.com/dav',username:'user',password:'pass'});
  assert.equal(config.address.href,'https://example.com/dav/');
  for(const url of ['http://example.com','https://user:pass@example.com','https://example.com/?secret=x'])assert.throws(()=>davConfig({url,username:'u',password:'p'}));
  const name='liucang-1790000000000-0123456789abcdef01234567.json';
  assert.deepEqual(davFiles(`<D:multistatus xmlns:D="DAV:"><D:href>/dav/${name}</D:href><D:href>https://evil.example/dav/${name}</D:href><D:href>/outside/${name}</D:href><D:href>/dav/../${name}</D:href></D:multistatus>`,config.address).map(f=>f.name),[name]);
  assert.throws(()=>davFiles('<!DOCTYPE x>',config.address));
});
test('snapshots authenticate both encrypted contents and passphrase',async()=>{
  const text=await encryptSnapshot({text:'private content'},'a long test passphrase');
  assert.equal(text.includes('private content'),false);
  assert.equal((await decryptSnapshot(text,'a long test passphrase')).text,'private content');
  await assert.rejects(decryptSnapshot(text,'wrong long passphrase'),/解密失败/);
  const corrupt=JSON.parse(text);corrupt.sealed.tag=Buffer.alloc(16).toString('base64');
  await assert.rejects(decryptSnapshot(JSON.stringify(corrupt),'a long test passphrase'),/解密失败/);
});
test('cloud transfer preserves local edits, images, relationships, ownership and immutable snapshots',async t=>{
  const a=openStore(':memory:'),b=openStore(':memory:');t.after(()=>{a.close();b.close();});
  const owner=createGuest(a).id,receiver=createGuest(b).id,other=createGuest(b).id,files=new Map();
  const config={url:'https://example.com/dav/',username:'u',password:'secret',passphrase:'shared long test password'};
  let active=true;
  const enabled=()=>{if(!active)throw Object.assign(new Error('plugin disabled'),{status:409});};
  const transport=async(_config,method,name,body)=>{
    if(method==='PUT'){assert.equal(files.has(name),false);files.set(name,body);return {status:201,text:''};}
    if(method==='GET')return {status:200,text:files.get(name)};
    return {status:207,text:`<multistatus xmlns="DAV:">${[...files.keys()].map(name=>`<response><href>/dav/${name}</href></response>`).join('')}</multistatus>`};
  };
  const source=createCloudSync({db:a,enabled,transport}),target=createCloudSync({db:b,enabled,transport});
  source.save(owner,config);assert.equal(source.settings(owner).url,config.url);assert.equal(source.settings(owner).password,undefined);
  assert.equal(target.settings(other).url,'');
  const insert=a.prepare(`INSERT INTO items(id,owner,title,category,type,fields,body,source,tags,status,visibility,recorded,created,updated) VALUES(?,?,?,'随笔','','{}','','','[]','none','private','2026',?,?)`);
  insert.run('work',owner,'作品','2026','2026');insert.run('review',owner,'评论','2026','2026');
  a.prepare('INSERT INTO work_reviews VALUES(?,?)').run('review','work');
  a.prepare('INSERT INTO writing_images VALUES(?,?,?,?,?)').run('image',owner,'image/png',Buffer.from([1,2,3]),'2026');
  const first=await source.upload(owner,config);await source.upload(owner,config);assert.equal(files.size,2);
  assert.equal((await target.list(receiver,config)).files.length,2);
  await assert.rejects(target.preview(receiver,{...config,name:'../escape'}),/有效同步文件/);
  const preview=await target.preview(receiver,{...config,name:first.name});
  assert.equal(b.prepare('SELECT count(*) n FROM items').get().n,0);
  assert.throws(()=>target.commit(other,{id:preview.id}),/过期/);
  target.commit(receiver,{id:preview.id});
  assert.equal(b.prepare('SELECT count(*) n FROM items WHERE owner=?').get(receiver).n,2);
  assert.deepEqual([...b.prepare('SELECT bytes FROM writing_images').get().bytes],[1,2,3]);
  assert.equal(b.prepare('SELECT count(*) n FROM work_reviews').get().n,1);
  assert.equal((await target.preview(receiver,{...config,name:first.name})).added,0);
  b.prepare('UPDATE items SET body=? WHERE id=?').run('local edit','review');
  const conflict=await target.preview(receiver,{...config,name:first.name});assert.equal(conflict.conflicts.length,1);
  target.commit(receiver,{id:conflict.id});assert.equal(b.prepare('SELECT body FROM items WHERE id=?').get('review').body,'local edit');
  const stale=await target.preview(receiver,{...config,name:first.name});
  b.prepare('UPDATE items SET title=? WHERE id=?').run('changed','work');
  assert.throws(()=>target.commit(receiver,{id:stale.id}),/已变化/);
  active=false;await assert.rejects(target.list(receiver,config),/disabled/);assert.throws(()=>target.commit(receiver,{id:stale.id}),/disabled/);
});
