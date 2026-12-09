import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {openStore,createGuest} from '../src/store.mjs';
import {createFilms} from '../src/services/films.mjs';
function setup(path=':memory:') {
  const db=openStore(path),user=createGuest(db);
  db.prepare(`INSERT INTO items (id,owner,title,category,type,fields,body,source,tags,status,visibility,recorded,created,updated)
    VALUES ('film',?,'测试影片','电影','liucang-films/film','{}','原笔记','','[]','queued','private','2026-01-01','2026-01-01','2026-01-01')`).run(user.id);
  const films=createFilms({db,owned:(owner,id)=>db.prepare('SELECT * FROM items WHERE owner=? AND id=?').get(owner,id),picture:()=>['image/png',Buffer.from('original image') ]});
  return {db,user,films};
}
const body=time=>({date:'2026-11-25',venue:'资料馆',edition:'修复版',note:'场次笔记',ticket:{time,hall:'1厅',seat:'3排2座'}});
test('same-day screenings distinguish start times and exact retries remain idempotent',()=>{
  const {db,user,films}=setup();try{
    const first=films.saveFilmViewing(user.id,'film','',body('14:00'));
    const retry=films.saveFilmViewing(user.id,'film','',body('14:00'));assert.equal(retry.id,first.id);
    const second=films.saveFilmViewing(user.id,'film','',body('19:30'));assert.notEqual(second.id,first.id);
    assert.deepEqual(films.filmViewings(user.id,'film').map(row=>row.ticket.fields.time),['19:30','14:00']);
    assert.equal(db.prepare('SELECT body FROM items').get().body,'原笔记');
    assert.equal(films.filmViewings('other','film').length,0);
    assert.throws(()=>films.saveFilmViewing('other','film','',body('12:00')));
    assert.throws(()=>films.saveFilmViewing(user.id,'film',second.id,body('14:00')),/相同/);
    assert.equal(films.filmViewings(user.id,'film').length,2);
    const edited={...body('19:30'),note:'修订的场次笔记'};delete edited.ticket;
    films.saveFilmViewing(user.id,'film',second.id,edited);
    assert.equal(films.filmViewings(user.id,'film')[0].ticket.fields.time,'19:30');
    assert.throws(()=>films.saveFilmViewing(user.id,'film','',body(123)),/文本/);
  }finally{db.close();}
});
test('legacy viewing uniqueness migration preserves ticket originals and cascade references',()=>{
  const dir=mkdtempSync(join(tmpdir(),'liucang-film-migration-')),path=join(dir,'test.sqlite');
  try{
    const {db,user,films}=setup(path);const payload=body('14:00');payload.ticket.image='image';payload.ticket.imageName='原图.png';
    const {id}=films.saveFilmViewing(user.id,'film','',payload);db.close();
    const old=new DatabaseSync(path);old.exec(`PRAGMA foreign_keys=OFF;BEGIN;
      CREATE TABLE old_viewings(id TEXT PRIMARY KEY,item TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,date TEXT NOT NULL,venue TEXT NOT NULL,edition TEXT NOT NULL,note TEXT NOT NULL,UNIQUE(item,date,venue,edition,note));
      INSERT INTO old_viewings SELECT * FROM film_viewings;DROP TABLE film_viewings;ALTER TABLE old_viewings RENAME TO film_viewings;COMMIT;`);old.close();
    const migrated=openStore(path);try{
      assert.equal(migrated.prepare('SELECT COUNT(*) n FROM film_viewings').get().n,1);
      assert.equal(Buffer.from(migrated.prepare('SELECT original FROM film_tickets WHERE viewing=?').get(id).original).toString(),'original image');
      assert.deepEqual(migrated.prepare('PRAGMA foreign_key_check').all(),[]);
      migrated.prepare("INSERT INTO film_viewings VALUES ('second', 'film','2026-11-25','资料馆','修复版','场次笔记')").run();
      migrated.prepare('DELETE FROM film_viewings WHERE id=?').run(id);
      assert.equal(migrated.prepare('SELECT COUNT(*) n FROM film_tickets').get().n,0);
    }finally{migrated.close();}
  }finally{rmSync(dir,{recursive:true,force:true});}
});
