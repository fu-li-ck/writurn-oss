import test from 'node:test';
import assert from 'node:assert/strict';
import {openStore,createGuest} from '../src/store.mjs';
import {createRooms} from '../src/services/rooms.mjs';
import {emptyRoom,roomSvg,coverTone,spineInk} from '../public/room-scene.js';
test('cover sampling keeps dominant colour and spines keep links without displaying covers',()=>{
  assert.equal(coverTone([180,40,30,255,180,40,30,255,255,255,255,255,0,0,0,0]),'#b4281e');
  assert.equal(coverTone([]),'#b4a18a');assert.equal(spineInk('#ffffff'),'#302b25');assert.equal(spineInk('#111111'),'#f4ecdc');
  const room=emptyRoom();room.furniture[0].items=['book'];const items=new Map([['book',{title:'书名',cover:'/cover.jpg',spineColor:'#b4281e'}]]);
  const svg=roomSvg(room,items);assert.match(svg,/data-book-spine="true"/);assert.match(svg,/#b4281e/);assert.doesNotMatch(svg,/<image/);assert.match(svg,/data-room-item="book"/);
  const exported=roomSvg(room,items,{exporting:true});assert.match(exported,/#b4281e/);assert.doesNotMatch(exported,/data-room-item/);
});
import { arrangeRoom, roomCandidates } from '../public/room-collection.js';
test('automatic rooms select deterministically by type, state and tags without changing source data',()=>{
  const items=Array.from({length:12},(_,i)=>({id:`b-${i}`,title:`Book ${i}`,type:'my-custom/book',category:'书籍',status:i===1?'active':'done',cover:i%2?'cover':'',recorded:`2026-01-${String(i+1).padStart(2,'0')}`,tags:i<4?['城市']:[]}));
  items.push({id:'film',title:'Film',type:'liucang-films/film',category:'电影',status:'active',tags:['城市']},{id:'essay',title:'Essay',type:'liucang-essays/essay',category:'随笔',status:'none',tags:[]},{id:'unknown',title:'Unknown',type:'custom/thing',category:'其他',status:'active',tags:[]});
  const snapshot=structuredClone(items),scene=arrangeRoom(items);
  assert.equal(scene.furniture[0].items[0],'b-1');assert.equal(scene.furniture[0].items.length,8);
  assert.deepEqual(scene.furniture[1].items,['film']);assert.deepEqual(scene.furniture[2].items,[]);assert.deepEqual(scene.furniture[3].items,['essay']);
  assert.deepEqual(arrangeRoom([...items].reverse()),scene);assert.deepEqual(items,snapshot);
  const filtered=arrangeRoom(items,{status:'active',tag:'城市',base:{title:'Custom',subtitle:'Mine',theme:'midnight'}});
  assert.deepEqual(filtered.furniture.flatMap(f=>f.items),['b-1','film']);assert.equal(filtered.title,'Custom');assert.equal(filtered.theme,'midnight');
  assert.equal(roomCandidates(items,{kind:'books',order:'recent'})[0].id,'b-11');
  assert.deepEqual(roomCandidates(items,{tag:'城市',query:'Book 0'}).map(i=>i.id),['b-0']);
  assert.ok(arrangeRoom([]).furniture.every(f=>f.items.length===0));
});
test('room revisions, ownership, disabled preservation and missing collection placeholders',()=>{
  const db=openStore(':memory:');
  try{
    const owner=createGuest(db).id,other=createGuest(db).id;let enabled=true;
    const owned=(who,id)=>who===owner&&id==='private-book';
    const rooms=createRooms({db,owned,enabled:()=>{if(!enabled)throw new Error('disabled');}});
    const scene=emptyRoom();scene.furniture[0].items=['private-book'];
    assert.throws(()=>rooms.save(other,{revision:0,scene}),/自己/);
    rooms.save(owner,{revision:0,scene});
    assert.equal(rooms.read(owner).revision,1);assert.equal(rooms.read(other).revision,0);
    assert.throws(()=>rooms.save(owner,{revision:0,scene}),/其他窗口/);
    scene.furniture[0].x=1000;assert.throws(()=>rooms.save(owner,{revision:1,scene}),/位置/);scene.furniture[0].x=65;
    enabled=false;assert.throws(()=>rooms.save(owner,{revision:1,scene}),/disabled/);
    assert.equal(rooms.read(owner).scene.furniture[0].items[0],'private-book');
    enabled=true;scene.title='<script>alert(1)</script>';
    const svg=roomSvg(scene,new Map(),{exporting:true});assert.doesNotMatch(svg,/<script>|data-room-item/);assert.match(svg,/收藏暂不可用/);
  }finally{db.close();}
});
