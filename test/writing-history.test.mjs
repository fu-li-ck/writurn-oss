import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,existsSync,unlinkSync,rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStore,createGuest} from '../src/store.mjs';
import {createWritingHistory} from '../src/services/writing-history.mjs';

test('history starts only after opt-in and survives reopening without losing its old baseline',t=>{
  const directory=mkdtempSync(join(tmpdir(),'huiwrite-history-')),path=join(directory,'history.sqlite');let db=openStore(path);
  t.after(()=>{try{db.close();}catch{}for(const suffix of ['','-wal','-shm'])if(existsSync(path+suffix))unlinkSync(path+suffix);rmdirSync(directory);});
  const owner=createGuest(db).id;
  db.prepare(`INSERT INTO items(id,owner,title,category,type,fields,body,source,tags,status,visibility,recorded,created,updated) VALUES('draft',?,'标题','随笔','','{}','未启用时的稿件','','[]','none','private','2026','2026','2026')`).run(owner);
  db.prepare("UPDATE items SET body='安装前最后一稿',updated='2026-11-29T00:00:00.000Z' WHERE id='draft'").run();
  assert.equal(db.prepare('SELECT count(*) AS n FROM writing_history').get().n,0);
  const plugin=JSON.parse(readFileSync(new URL('../plugins/writing-history.json',import.meta.url),'utf8'));
  db.prepare('INSERT INTO plugins VALUES(?,?,?,1)').run(owner,plugin.id,JSON.stringify(plugin));
  db.prepare("UPDATE items SET body='后来的一稿',updated='2026-11-29T01:00:00.000Z' WHERE id='draft'").run();
  assert.equal(db.prepare('SELECT count(*) AS n FROM writing_history').get().n,2);
  const before=db.prepare('SELECT * FROM writing_history ORDER BY saved').all();db.close();db=openStore(path);
  assert.deepEqual(db.prepare('SELECT * FROM writing_history ORDER BY saved').all(),before);
  db.prepare("UPDATE items SET body='重启后的新稿',updated='2026-11-29T02:00:00.000Z' WHERE id='draft'").run();
  const history=createWritingHistory({db,owned:(owner,id)=>db.prepare('SELECT * FROM items WHERE owner=? AND id=?').get(owner,id),requireCapability:()=>{}});
  assert.equal(history.history(owner,'draft',new URLSearchParams()).total,3);
  assert.equal(history.read(owner,'draft',before[0].id).body,'安装前最后一稿');
});
