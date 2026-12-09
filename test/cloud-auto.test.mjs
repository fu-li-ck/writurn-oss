import test from 'node:test';
import assert from 'node:assert/strict';
import {openStore,createGuest} from '../src/store.mjs';
import {createCloudSync,decryptSnapshot} from '../src/services/cloud-sync.mjs';
import {syncVault} from '../src/services/sync-vault.mjs';
import {readFileSync} from 'node:fs';

async function setup(t) {
  let remote=null,revision=0,uploads=0;
  const transport=async(_config,method,_name,body,_limit,options={})=>{
    if(method==='GET')return remote?{status:200,text:remote,etag:`"${revision}"`}:{status:404,text:''};
    if(method==='PUT'){
      if((remote&&options.etag!==`"${revision}"`)||(!remote&&options.etag))throw Object.assign(new Error('HTTP 412'),{status:502});
      remote=body;revision++;uploads++;return {status:204,text:''};
    }
    throw new Error('unsupported');
  };
  const a=openStore(':memory:'),b=openStore(':memory:'),owner=createGuest(a).id,receiver=createGuest(b).id;
  const vault=syncVault(),config={url:'https://example.com/dav/',username:'u',password:'private-password',passphrase:'private-sync-passphrase',interval:30,active:true};
  const official=[{spec:JSON.parse(readFileSync(new URL('../plugins/writing-history.json',import.meta.url),'utf8'))}];
  const first=createCloudSync({db:a,enabled:()=>{},transport,vault,official}),second=createCloudSync({db:b,enabled:()=>{},transport,vault,official});
  t.after(()=>{first.close();second.close();a.close();b.close();});
  await first.configureAuto(owner,config);await second.configureAuto(receiver,config);
  const add=(db,id,account,title)=>db.prepare(`INSERT INTO items(id,owner,title,category,type,fields,body,source,tags,status,visibility,recorded,created,updated) VALUES(?,?,?,'随笔','','{}','','','[]','none','private','2026','2026','2026')`).run(id,account,title);
  return {a,b,owner,receiver,first,second,config,transport,vault,add,get remote(){return remote;},get uploads(){return uploads;}};
}
test('question materials and comparative works sync, reorder and delete without leaving relations across owners',async t=>{
  const s=await setup(t);
  for(const [id,title] of [['q','问题'],['w','比较文章'],['b','书籍'],['f','电影']])s.add(s.a,id,s.owner,title);
  s.a.prepare("UPDATE items SET type='liucang-questions/question' WHERE id='q'").run();
  s.a.prepare("UPDATE items SET type='liucang-essays/essay' WHERE id='w'").run();
  s.a.prepare('INSERT INTO question_materials VALUES(?,?,?,?,?)').run('q','b','b:body','为什么相关',0);
  s.a.prepare('INSERT INTO question_materials VALUES(?,?,?,?,?)').run('q','f','','影像线索',1);
  s.a.prepare('INSERT INTO writing_discussions VALUES(?,?,?)').run('w','b',0);
  s.a.prepare('INSERT INTO writing_discussions VALUES(?,?,?)').run('w','f',1);
  await s.first.syncNow(s.owner);await s.second.syncNow(s.receiver);
  assert.equal(s.b.prepare('SELECT note FROM question_materials WHERE target=?').get('b').note,'为什么相关');
  assert.equal(s.b.prepare('SELECT owner FROM items WHERE id=?').get('q').owner,s.receiver);
  assert.equal(s.b.prepare('SELECT count(*) n FROM writing_discussions').get().n,2);
  s.b.prepare('UPDATE question_materials SET position=4,note=? WHERE target=?').run('重新理解','b');
  s.b.prepare('UPDATE writing_discussions SET position=4 WHERE target=?').run('b');
  await s.second.syncNow(s.receiver);await s.first.syncNow(s.owner);
  assert.equal(s.a.prepare('SELECT note FROM question_materials WHERE target=?').get('b').note,'重新理解');
  assert.deepEqual(s.a.prepare('SELECT target FROM writing_discussions ORDER BY position').all().map(r=>r.target),['f','b']);
  s.a.prepare('DELETE FROM items WHERE id=?').run('f');await s.first.syncNow(s.owner);await s.second.syncNow(s.receiver);
  assert.equal(s.b.prepare('SELECT count(*) n FROM question_materials').get().n,1);assert.equal(s.b.prepare('SELECT count(*) n FROM writing_discussions').get().n,1);
  const uploads=s.uploads;await s.first.syncNow(s.owner);await s.second.syncNow(s.receiver);assert.equal(s.uploads,uploads);
});

test('optional history and anchored addenda converge across devices without duplicate capture or upload loops',async t=>{
  const s=await setup(t),history=JSON.parse(readFileSync(new URL('../plugins/writing-history.json',import.meta.url),'utf8'));
  s.a.prepare('INSERT INTO plugins VALUES(?,?,?,1)').run(s.owner,history.id,JSON.stringify(history));
  s.add(s.a,'history-item',s.owner,'标题');
  s.a.prepare("UPDATE items SET body='原来的判断',updated='2026-11-29T01:00:00.000Z' WHERE id='history-item'").run();
  s.a.prepare("UPDATE items SET body='新的判断',updated='2026-11-29T02:00:00.000Z' WHERE id='history-item'").run();
  s.a.prepare('INSERT INTO reading_addenda VALUES(?,?,?,?,?,?,?,?,?)').run('after-1',s.owner,'history-item','后来理解','2026-11-29T03:00:00.000Z','标题','原来的判断','plain@1','{}');
  const count=s.a.prepare('SELECT count(*) AS n FROM writing_history').get().n;
  await s.first.syncNow(s.owner);await s.second.syncNow(s.receiver);await s.first.syncNow(s.owner);await s.second.syncNow(s.receiver);
  assert.equal(s.b.prepare('SELECT count(*) AS n FROM writing_history').get().n,count);assert.equal(s.b.prepare('SELECT anchor_body FROM reading_addenda').get().anchor_body,'原来的判断');
  assert.equal(s.b.prepare('SELECT owner FROM reading_addenda').get().owner,s.receiver);
  const uploads=s.uploads;await s.first.syncNow(s.owner);await s.second.syncNow(s.receiver);assert.equal(s.uploads,uploads);
  assert.equal(s.a.historyCapturePaused,undefined);assert.equal(s.b.historyCapturePaused,undefined);
});

test('auto sync merges contents, edits, deletions, plugins and settings without upload storms',async t=>{
  const s=await setup(t);s.add(s.a,'item-one',s.owner,'first');
  s.a.prepare('INSERT INTO home_inscriptions(owner,text) VALUES(?,?)').run(s.owner,'我的题句');
  s.a.prepare('INSERT INTO reading_preferences VALUES(?,?)').run(s.owner,'{"font":"serif"}');
  s.a.prepare('INSERT INTO writing_drafts VALUES(?,?,?,?,?,?)').run('draft',s.owner,'草稿','2026','{"values":{"body":"草稿内容"}}',1);
  s.a.prepare('INSERT INTO writing_images VALUES(?,?,?,?,?)').run('image',s.owner,'image/png',Buffer.from([1,2,3]),'2026');
  const plugin={manifestVersion:2,id:'my-tool',name:'个人工具',version:'1.0.0',contributes:[{contract:'utility.script@1',id:'run',name:'run',code:'return input;'}]};
  s.a.prepare('INSERT INTO plugins VALUES(?,?,?,?)').run(s.owner,plugin.id,JSON.stringify(plugin),1);
  await s.first.syncNow(s.owner);await s.second.syncNow(s.receiver);
  assert.equal(s.b.prepare('SELECT title FROM items').get().title,'first');
  assert.equal(s.b.prepare('SELECT text FROM home_inscriptions').get().text,'我的题句');
  assert.equal(s.b.prepare('SELECT settings FROM reading_preferences').get().settings,'{"font":"serif"}');
  assert.match(s.b.prepare('SELECT payload FROM writing_drafts').get().payload,/草稿内容/);
  assert.deepEqual([...s.b.prepare('SELECT bytes FROM writing_images').get().bytes],[1,2,3]);
  assert.equal(s.b.prepare('SELECT enabled FROM plugins WHERE id=?').get('my-tool').enabled,1);
  s.b.prepare('UPDATE items SET body=?').run('updated on B');
  s.b.prepare('UPDATE plugins SET enabled=0 WHERE id=?').run('my-tool');
  await s.second.syncNow(s.receiver);await s.first.syncNow(s.owner);
  assert.equal(s.a.prepare('SELECT body FROM items').get().body,'updated on B');
  assert.equal(s.a.prepare('SELECT enabled FROM plugins WHERE id=?').get('my-tool').enabled,0);
  s.a.prepare('DELETE FROM items').run();await s.first.syncNow(s.owner);await s.second.syncNow(s.receiver);
  assert.equal(s.b.prepare('SELECT count(*) n FROM items').get().n,0);
  await s.first.syncNow(s.owner);const uploads=s.uploads;
  await s.second.syncNow(s.receiver);await s.first.syncNow(s.owner);assert.equal(s.uploads,uploads);
  const remote=await decryptSnapshot(s.remote,s.config.passphrase);
  assert.equal(remote.format,'liucang-auto@1');assert.ok(Object.values(remote.records).some(vs=>vs.some(v=>v.value===null)));
  assert.equal(s.a.prepare('SELECT credentials FROM cloud_auto').get().credentials.includes('private-password'),false);
  await s.first.configureAuto(s.owner,{active:false});assert.equal(s.a.prepare('SELECT credentials FROM cloud_auto').get().credentials,'');
});
test('concurrent edits preserve both versions, explicit resolution converges and offline delete conflicts survive',async t=>{
  const s=await setup(t);s.add(s.a,'item-one',s.owner,'base');await s.first.syncNow(s.owner);await s.second.syncNow(s.receiver);await s.first.syncNow(s.owner);
  s.a.prepare('UPDATE items SET body=?').run('version A');s.b.prepare('UPDATE items SET body=?').run('version B');
  await s.first.syncNow(s.owner);await s.second.syncNow(s.receiver);await s.first.syncNow(s.owner);
  assert.equal(s.a.prepare('SELECT body FROM items').get().body,'version A');assert.equal(s.b.prepare('SELECT body FROM items').get().body,'version B');
  const conflict=s.first.autoStatus(s.owner).conflicts.find(c=>c.table==='items');assert.equal(conflict.versions.length,2);
  const choice=conflict.versions.find(v=>v.summary.includes('version B'));
  s.first.resolve(s.owner,{id:conflict.id,token:choice.token});await s.first.syncNow(s.owner);await s.second.syncNow(s.receiver);
  assert.equal(s.a.prepare('SELECT body FROM items').get().body,'version B');assert.equal(s.second.autoStatus(s.receiver).conflicts.length,0);
  s.a.prepare('DELETE FROM items').run();s.b.prepare('UPDATE items SET body=?').run('offline edit');
  await s.first.syncNow(s.owner);await s.second.syncNow(s.receiver);await s.first.syncNow(s.owner);
  assert.equal(s.a.prepare('SELECT count(*) n FROM items').get().n,0);
  const deleted=s.first.autoStatus(s.owner).conflicts.find(c=>c.table==='items');assert.ok(deleted.versions.some(v=>v.deleted));
});
test('restart reuses encrypted credentials and persistent baseline; unrelated account cannot resolve a conflict',async t=>{
  const s=await setup(t);s.add(s.a,'item-one',s.owner,'base');await s.first.syncNow(s.owner);
  const restarted=createCloudSync({db:s.a,enabled:()=>{},transport:s.transport,vault:s.vault});t.after(()=>restarted.close());
  await restarted.syncNow(s.owner);assert.equal(s.uploads,1);
  const stranger=createGuest(s.a).id;
  assert.throws(()=>restarted.resolve(stranger,{id:'profile',token:'invalid'}),/未配置/);
});

test('retained child edits turn remote parent deletion into a resolvable conflict',async t=>{
  const s=await setup(t);s.add(s.a,'work',s.owner,'作品');s.add(s.a,'review',s.owner,'评论');
  s.a.prepare('INSERT INTO item_links VALUES(?,?,?)').run('work','review','before');
  await s.first.syncNow(s.owner);await s.second.syncNow(s.receiver);await s.first.syncNow(s.owner);
  s.a.prepare('DELETE FROM items WHERE id=?').run('work');
  s.b.prepare('UPDATE item_links SET label=?').run('offline label');
  await s.first.syncNow(s.owner);await s.second.syncNow(s.receiver);
  assert.equal(s.b.prepare('SELECT count(*) n FROM items WHERE id=?').get('work').n,1);
  assert.equal(s.b.prepare('SELECT label FROM item_links').get().label,'offline label');
  const conflicts=s.second.autoStatus(s.receiver).conflicts;
  assert.ok(conflicts.some(c=>c.table==='items'));assert.ok(conflicts.some(c=>c.table==='item_links'));
});

test('condition-write failures retain pending local data and can be retried',async t=>{
  const s=await setup(t);s.add(s.a,'one',s.owner,'local');let fail=true;
  const peer=createCloudSync({db:s.a,enabled:()=>{},vault:s.vault,transport:async(...args)=>{
    if(args[1]==='PUT'&&fail){fail=false;throw Object.assign(new Error('HTTP 412'),{status:502});}
    return s.transport(...args);
  }});t.after(()=>peer.close());
  await assert.rejects(peer.syncNow(s.owner),/412/);
  assert.equal(s.a.prepare('SELECT title FROM items').get().title,'local');
  await peer.syncNow(s.owner);await s.second.syncNow(s.receiver);
  assert.equal(s.b.prepare('SELECT title FROM items').get().title,'local');
});

test('background scheduling runs without a browser and stopping clears credentials',async t=>{
  const s=await setup(t);s.add(s.a,'one',s.owner,'background');
  const background=createCloudSync({db:s.a,enabled:()=>{},transport:s.transport,vault:s.vault,scheduler:true});t.after(()=>background.close());
  const deadline=Date.now()+9000;
  while(!background.autoStatus(s.owner).last&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,50));
  assert.ok(background.autoStatus(s.owner).last);assert.equal(s.uploads,1);
  await background.configureAuto(s.owner,{active:false});
  assert.equal(background.autoStatus(s.owner).active,false);
  assert.equal(s.a.prepare('SELECT credentials FROM cloud_auto').get().credentials,'');
});

test('two simultaneous writers converge after a condition-write race',async t=>{
  const s=await setup(t);s.add(s.a,'from-a',s.owner,'A');s.add(s.b,'from-b',s.receiver,'B');
  await Promise.allSettled([s.first.syncNow(s.owner),s.second.syncNow(s.receiver)]);
  await s.first.syncNow(s.owner);await s.second.syncNow(s.receiver);await s.first.syncNow(s.owner);
  assert.equal(s.a.prepare('SELECT count(*) n FROM items').get().n,2);assert.equal(s.b.prepare('SELECT count(*) n FROM items').get().n,2);
});

test('missing ETag and foreign primary keys block remote application',async t=>{
  const s=await setup(t);s.add(s.a,'collision',s.owner,'private A');await s.first.syncNow(s.owner);
  const incompatible=createCloudSync({db:s.b,enabled:()=>{},vault:s.vault,transport:async(...args)=>({...await s.transport(...args),etag:undefined})});t.after(()=>incompatible.close());
  await assert.rejects(incompatible.syncNow(s.receiver),/ETag/);
  assert.equal(s.b.prepare('SELECT count(*) n FROM items').get().n,0);
  const other=createGuest(s.b).id;s.add(s.b,'collision',other,'private other');
  await assert.rejects(s.second.syncNow(s.receiver),/其他账户/);
  assert.equal(s.b.prepare('SELECT title FROM items').get().title,'private other');
});
