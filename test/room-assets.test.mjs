import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {openStore,createGuest} from '../src/store.mjs';
import {createRoomAssets,validateRoomModel} from '../src/services/room-assets.mjs';
import {createRooms} from '../src/services/rooms.mjs';
import {emptyRoom} from '../public/room-scene.js';
import {arrangeRoom} from '../public/room-collection.js';
const chair=readFileSync(new URL('../public/assets/room/lounge-chair.glb',import.meta.url));
function mutateModel(change){const n=chair.readUInt32LE(12),doc=JSON.parse(chair.toString('utf8',20,20+n));change(doc);const data=Buffer.from(JSON.stringify(doc)),json=Buffer.alloc(Math.ceil(data.length/4)*4,32);data.copy(json);const bin=chair.subarray(20+n),header=Buffer.alloc(20);header.writeUInt32LE(0x46546c67,0);header.writeUInt32LE(2,4);header.writeUInt32LE(20+json.length+bin.length,8);header.writeUInt32LE(json.length,12);header.writeUInt32LE(0x4e4f534a,16);return Buffer.concat([header,json,bin]);}
test('room model import accepts self-contained furniture and rejects external dependencies, cycles and unbounded geometry',()=>{
  assert.ok(validateRoomModel(chair).vertices>0);
  assert.throws(()=>validateRoomModel(mutateModel(d=>d.buffers[0].uri='https://example.com/model.bin')),/自包含/);
  assert.throws(()=>validateRoomModel(mutateModel(d=>d.nodes[0].children=[0])),/节点/);
  assert.throws(()=>validateRoomModel(mutateModel(d=>d.accessors[d.meshes[0].primitives[0].attributes.POSITION].count=999999999)),/顶点/);
  assert.throws(()=>validateRoomModel(mutateModel(d=>d.extensionsUsed=['KHR_lights_punctual'])),/扩展/);
});
test('room assets isolate owners, deduplicate uploads and keep collection-independent scene references after removal',()=>{
  const db=openStore(':memory:');try{
    const owner=createGuest(db).id,other=createGuest(db).id,assets=createRoomAssets({db,enabled:()=>{},picture:()=>['image/png',Buffer.from('fixture')]}),rooms=createRooms({db,owned:()=>true,enabled:()=>{},assets});
    const body={name:'My chair',kind:'model',data:chair.toString('base64')},a=assets.upload(owner,body);
    assert.equal(assets.upload(owner,body).id,a.id);assert.equal(assets.list(owner).length,1);assert.equal(assets.list(other).length,0);assert.throws(()=>assets.get(other,a.id),/不存在/);
    const scene=emptyRoom();scene.appearance={version:1,chair:a.id};scene.decor=[{id:crypto.randomUUID(),asset:a.id,x:0,z:0,width:1,rotation:0}];
    assert.throws(()=>rooms.save(other,{revision:0,scene}),/自己/);rooms.save(owner,{revision:0,scene});
    const proposal=arrangeRoom([],{base:scene});assert.deepEqual(proposal.appearance,scene.appearance);assert.deepEqual(proposal.decor,scene.decor);
    assets.remove(owner,a.id);assert.equal(assets.list(owner).length,0);assert.equal(rooms.read(owner).scene.decor[0].asset,a.id);
    assert.doesNotThrow(()=>rooms.save(owner,{revision:1,scene}));scene.appearance.floor=a.id;assert.throws(()=>rooms.save(owner,{revision:2,scene}),/类型正确/);
  }finally{db.close();}
});
