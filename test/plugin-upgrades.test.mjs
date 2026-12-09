import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGuest, openStore } from '../src/store.mjs';
import { loadPluginCatalog } from '../src/plugin-catalog.mjs';
import { createPlugins } from '../src/services/plugins.mjs';
import { createPluginSnapshots } from '../src/services/plugin-snapshots.mjs';
import { createSyncRegisters } from '../src/services/sync-registers.mjs';
import { manifest } from '../src/manifest.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const { official, officialFiles } = loadPluginCatalog(root);
const book = official.find(p => p.spec.id === 'liucang-books').spec;
test('release catalog accounts for every manifest on disk exactly once', () => {
  assert.deepEqual(new Set(readdirSync(join(root,'plugins')).filter(f => f.endsWith('.json'))), officialFiles);
});
test('runtime cache observes local writes, rollback and writes committed from another connection', t => {
  const dir = mkdtempSync(join(tmpdir(),'huiwrite-runtime-'));
  const path = join(dir,'test.sqlite'), db = openStore(path), second = openStore(path);
  t.after(() => { second.close(); db.close(); rmSync(dir,{recursive:true}); });
  const account = createGuest(db).id, snapshot = createPluginSnapshots(db);
  assert.equal(snapshot(account),snapshot(account));
  const insert = 'INSERT INTO plugins VALUES(?,?,?,1)';
  db.exec('BEGIN');
  db.prepare(insert).run(account,book.id,JSON.stringify(book));
  assert.equal(snapshot(account).registry.explain(book.id).status,'ready');
  db.exec('ROLLBACK');
  assert.equal(snapshot(account).registry.explain(book.id).status,'missing');
  second.prepare(insert).run(account,book.id,JSON.stringify(book));
  assert.equal(snapshot(account).registry.explain(book.id).status,'ready');
  second.prepare('UPDATE plugins SET enabled=0 WHERE owner=?').run(account);
  assert.equal(snapshot(account).registry.explain(book.id).status,'disabled');
});

test('upgrades preview and restore one local revision, protect drafts and reject stale confirmations', t => {
  const db=openStore(':memory:'); t.after(()=>db.close());
  const owner=createGuest(db).id, other=createGuest(db).id, service=createPlugins({db,official});
  const old=manifest({...book,version:'1.0.0',description:'旧说明'});
  service.install(owner,old);
  const preview=()=>service.versions.preview(owner,book.id,'bundled');
  const previous=()=>service.versions.preview(owner,book.id,'previous');
  const first=preview();
  service.setEnabled(owner,book.id,{enabled:false});
  assert.throws(()=>service.versions.apply(owner,book.id,'bundled',first.token),/重新预览/);
  const plan=preview();
  assert.ok(plan.compatible);
  service.versions.apply(owner,book.id,'bundled',plan.token);
  assert.deepEqual(service.versions.restorable(owner),[book.id]);
  assert.deepEqual(service.versions.restorable(other),[]);
  assert.equal(service.plugins(owner)[0].enabled,false);
  assert.throws(()=>service.versions.preview(other,book.id,'previous'),/未安装/);
  service.versions.apply(owner,book.id,'previous',previous().token);
  assert.equal(service.plugins(owner)[0].description,'旧说明');
  const custom=manifest({...book,id:'my-edition'});
  service.install(owner,custom);
  const extra=structuredClone(custom);
  extra.contributes[0].fields.push({id:'archive',kind:'text',name:'原档案号',required:false});
  const updated=service.update(owner,custom.id,{revision:service.plugins(owner).find(p=>p.id===custom.id).revision,draft:extra});
  assert.ok(updated.compatible);
  const type=custom.id+'/'+custom.contributes[0].id;
  const draft={form:'item',values:{type,'ext-archive':'手写编号',body:'草稿原文'}};
  db.prepare('INSERT INTO writing_drafts VALUES(?,?,?,?,?,1)').run('draft',owner,'草稿','2026',JSON.stringify(draft));
  const blocked=service.versions.preview(owner,custom.id,'previous');
  assert.equal(blocked.drafts,1);assert.equal(blocked.compatible,false);
  assert.ok(!JSON.stringify(blocked).includes('手写编号')&&!JSON.stringify(blocked).includes('草稿原文'));
  assert.throws(()=>service.versions.apply(owner,custom.id,'previous',blocked.token),/草稿/);
  // A remote update is checked against the final merged records, including a
  // locally saved draft whose parent collection does not exist yet.
  const registers=createSyncRegisters({db,official});
  const sync=registers.prepare(owner,'test');
  const key=JSON.stringify(['plugins','',custom.id]);
  sync.desired[key]={table:'plugins',row:{...sync.current[key].row,manifest:JSON.stringify(custom)}};
  assert.throws(()=>registers.apply(owner,'test',sync),/草稿/);
  assert.equal(service.plugins(owner).find(p=>p.id===custom.id).contributes[0].fields.at(-1).id,'archive');
  assert.deepEqual(JSON.parse(db.prepare('SELECT payload FROM writing_drafts WHERE id=?').get('draft').payload),draft);
});
