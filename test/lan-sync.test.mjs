import test from 'node:test';
import assert from 'node:assert/strict';
import { networkInterfaces } from 'node:os';
import { randomBytes } from 'node:crypto';
import { openStore, createGuest } from '../src/store.mjs';
import { createLanSync, privateAddress, seal, unseal } from '../src/services/lan-sync.mjs';

test('LAN address restrictions and authenticated envelopes reject public hosts and tampering',()=>{
  for(const address of ['192.168.43.12','10.1.2.3','172.16.1.1'])assert.ok(privateAddress(address));
  for(const address of ['127.0.0.1','169.254.169.254','8.8.8.8','localhost','192.168.0.999','172.32.1.1'])assert.equal(privateAddress(address),false);
  const key=randomBytes(32),message=seal(key,{text:'私人笔记'});
  assert.deepEqual(unseal(key,message),{text:'私人笔记'});
  assert.throws(()=>unseal(randomBytes(32),message));
});

test('Wi-Fi/hotspot transfer previews safely, preserves notes, retains original bytes and rejects stale or foreign commits',async t=>{
  const address=Object.values(networkInterfaces()).flat().find(n=>n.family==='IPv4' && privateAddress(n.address))?.address;
  if(!address)return t.skip('No private IPv4 network available');
  const a=openStore(':memory:'),b=openStore(':memory:');
  const owner=createGuest(a).id,receiver=createGuest(b).id,other=createGuest(b).id;
  const serviceA=createLanSync({db:a,enabled:()=>{}}),serviceB=createLanSync({db:b,enabled:()=>{}});
  t.after(async()=>{await serviceA.stop(owner);a.close();b.close();});
  a.prepare(`INSERT INTO items (id,owner,title,category,type,fields,body,source,tags,status,visibility,recorded,created,updated,cover_mime,cover) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run('book-one',owner,'同版原书','书籍','liucang-books/book','{}','原来的笔记','','[]','done','private','2026-01-01','2026-01-01','2026-01-01','image/png',Buffer.from([1,2,3]));
  a.prepare('INSERT INTO film_viewings VALUES (?,?,?,?,?,?)').run('viewing-one','book-one','2026-01-01','影院','原版','观影笔记');
  a.prepare('INSERT INTO film_tickets VALUES (?,?,?,?,?,?)').run('viewing-one','{}','{}',Buffer.from([4,5,6]),'image/png','原件.png');
  const offer=await serviceA.offer(owner);
  const credentials={address,port:offer.port,code:offer.code};
  const preview=await serviceB.preview(receiver,credentials);
  assert.equal(b.prepare('SELECT count(*) n FROM items').get().n,0);
  assert.throws(()=>serviceB.commit(other,{id:preview.id}),/过期/);
  assert.equal(serviceB.commit(receiver,{id:preview.id}).added,3);
  assert.equal(b.prepare('SELECT body FROM items').get().body,'原来的笔记');
  assert.deepEqual([...b.prepare('SELECT original FROM film_tickets').get().original],[4,5,6]);
  assert.equal((await serviceB.preview(receiver,credentials)).added,0);
  b.prepare('UPDATE items SET body=?').run('手机上的新笔记');
  const conflict=await serviceB.preview(receiver,credentials);
  assert.equal(conflict.conflicts.length,1);
  serviceB.commit(receiver,{id:conflict.id});
  assert.equal(b.prepare('SELECT body FROM items').get().body,'手机上的新笔记');
  const stale=await serviceB.preview(receiver,credentials);
  b.prepare('UPDATE items SET body=?').run('预览后编辑');
  assert.throws(()=>serviceB.commit(receiver,{id:stale.id}),/已变化/);
  await assert.rejects(serviceB.preview(receiver,{...credentials,code:randomBytes(32).toString('base64url')}),/配对失败/);
  await serviceA.stop(owner);
});
