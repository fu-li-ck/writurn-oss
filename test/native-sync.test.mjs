import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readdir,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStore,createGuest} from '../src/store.mjs';
import {createCloudSync} from '../src/services/cloud-sync.mjs';
import {latestJournals} from '../src/services/sync-folder.mjs';

const add=(db,owner)=>db.prepare(`INSERT INTO items(id,owner,title,category,type,fields,body,source,tags,status,visibility,recorded,created,updated) VALUES('one',?,'我的文章','随笔','','{}','','','[]','none','private','2026','2026','2026')`).run(owner);
test('client folders converge through separately copied immutable journals and propagate edits/deletes',async t=>{
  const folderA=await mkdtemp(join(tmpdir(),'liucang-sync-a-')),folderB=await mkdtemp(join(tmpdir(),'liucang-sync-b-'));
  const a=openStore(':memory:'),b=openStore(':memory:'),owner=createGuest(a).id,receiver=createGuest(b).id;
  const first=createCloudSync({db:a,enabled:()=>{}}),second=createCloudSync({db:b,enabled:()=>{}});
  t.after(async()=>{first.close();second.close();a.close();b.close();await rm(folderA,{recursive:true,force:true});await rm(folderB,{recursive:true,force:true});});
  const config={provider:'baidu',mode:'folder',bidirectional:true,passphrase:'long shared passphrase',interval:30,active:true};
  await assert.rejects(first.configureAuto(owner,{...config,folder:folderA,bidirectional:false}),/双向/);
  await first.configureAuto(owner,{...config,folder:folderA});await second.configureAuto(receiver,{...config,folder:folderB});add(a,owner);
  const transfer=async(from,to)=>{for(const name of await readdir(from))if(name.endsWith('.json'))await copyFile(join(from,name),join(to,name));};
  await first.syncNow(owner);await transfer(folderA,folderB);await second.syncNow(receiver);
  assert.equal(b.prepare('SELECT title FROM items').get().title,'我的文章');
  b.prepare('UPDATE items SET body=?').run('第二台修改');await second.syncNow(receiver);await transfer(folderB,folderA);await first.syncNow(owner);
  assert.equal(a.prepare('SELECT body FROM items').get().body,'第二台修改');
  a.prepare('DELETE FROM items').run();await first.syncNow(owner);await transfer(folderA,folderB);await second.syncNow(receiver);
  assert.equal(b.prepare('SELECT count(*) n FROM items').get().n,0);
  await transfer(folderB,folderA);await first.syncNow(owner);await transfer(folderA,folderB);await second.syncNow(receiver);
  const count=(await readdir(folderB)).length;await second.syncNow(receiver);assert.equal((await readdir(folderB)).length,count);
  assert.equal(latestJournals((await readdir(folderA)).map(name=>({name}))).length,2);
});

for(const provider of ['baidu','aliyun'])test(`${provider}: browser OAuth, refresh, upload/list/download and second device merge`,async t=>{
  const files=new Map(),pending=new Map();let refreshes=0,sequence=0;
  const request=async(url,options={})=>{
    const address=new URL(url),method=address.searchParams.get('method'),data=options.body||{};
    if(address.pathname.endsWith('/token')||address.pathname.endsWith('/access_token')) {if(data.grant_type==='refresh_token')refreshes++;return {access_token:'test-access',refresh_token:'test-refresh',expires_in:1};}
    if(address.hostname==='upload.aliyuncs.com'){pending.set(address.pathname.slice(1),await options.body.text());return '';}
    if(address.hostname==='download.aliyuncs.com')return files.get(address.pathname.slice(1)).text;
    if(address.hostname==='download.baidu.com')return files.get(address.pathname.slice(1)).text;
    if(address.pathname.endsWith('getDriveInfo'))return {default_drive_id:'drive'};
    if(address.pathname.endsWith('/create')&&data.type==='folder')return {file_id:'folder'};
    if(address.pathname.endsWith('/list'))return {items:[...files].map(([id,f])=>({name:f.name,file_id:id,type:'file'}))};
    if(address.pathname.endsWith('getDownloadUrl'))return {url:'https://download.aliyuncs.com/'+data.file_id};
    if(address.pathname.endsWith('/create')){const id=String(++sequence);pending.set('name-'+id,data.name);return {file_id:id,upload_id:id,part_info_list:[{upload_url:'https://upload.aliyuncs.com/'+id}]};}
    if(address.pathname.endsWith('/complete')){files.set(data.file_id,{name:pending.get('name-'+data.file_id),text:pending.get(data.file_id)});return {};}
    if(method==='list')return {list:[...files].map(([id,f])=>({fs_id:id,server_filename:f.name,path:'/apps/app/'+f.name}))};
    if(method==='filemetas')return {list:[{dlink:'https://download.baidu.com/'+JSON.parse(address.searchParams.get('fsids'))[0]}]};
    if(method==='precreate'){const id=String(++sequence);return {uploadid:id,return_type:1,block_list:JSON.parse(data.block_list).map((_,i)=>i)};}
    if(method==='upload'){pending.set(address.searchParams.get('uploadid'),await options.body.get('file').text());return {};}
    if(method==='create'){files.set(data.uploadid,{name:data.path.split('/').at(-1),text:pending.get(data.uploadid)});return {};}
    throw new Error('Unexpected mocked API '+address.pathname);
  };
  const a=openStore(':memory:'),b=openStore(':memory:'),owner=createGuest(a).id,receiver=createGuest(b).id;
  const first=createCloudSync({db:a,enabled:()=>{},nativeRequest:request}),second=createCloudSync({db:b,enabled:()=>{},nativeRequest:request});
  t.after(()=>{first.close();second.close();a.close();b.close();});
  const config={provider,mode:'native',interval:30,active:true,passphrase:'long shared passphrase'};
  for(const [service,account] of [[first,owner],[second,receiver]]) {
    const begin=service.nativeBegin(account,{provider,clientId:'app',clientSecret:'private-app-key',appName:'app'},'http://127.0.0.1:4173');
    const state=new URL(begin.url).searchParams.get('state');
    assert.equal(new URL(begin.url).searchParams.has('client_secret'),false);
    await service.nativeCallback({state,code:'test-code'});await assert.rejects(service.nativeCallback({state,code:'test-code'}),/过期/);
    await service.configureAuto(account,config);
  }
  add(a,owner);await first.syncNow(owner);await second.syncNow(receiver);
  assert.equal(b.prepare('SELECT title FROM items').get().title,'我的文章');assert.ok(refreshes>=2);
  assert.equal(a.prepare('SELECT secret FROM cloud_oauth').get().secret.includes('private-app-key'),false);
  assert.equal(JSON.stringify(first.nativeStatus(owner)).includes('test-access'),false);
  first.nativeDisconnect(owner,provider);assert.equal(first.autoStatus(owner).active,false);await assert.rejects(first.syncNow(owner),/开启/);
});
