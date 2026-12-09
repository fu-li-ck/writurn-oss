import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyRoom} from '../public/room-scene.js';
import {fixturePosition,placementProblem} from '../public/room-placement.js';
import {arrangeRoom} from '../public/room-collection.js';
import {openStore,createGuest} from '../src/store.mjs';
import {createRooms} from '../src/services/rooms.mjs';

test('simple placement rejects furniture overlap and room escape, permits height separation and recovery of legacy overlaps',()=>{
  const scene=emptyRoom(),snapshot=structuredClone(scene);
  assert.equal(placementProblem(scene,'fixture-sofa',{x:-.6}), '');
  assert.match(placementProblem(scene,'fixture-table',{x:-.5,z:.64}),/沙发/);
  assert.match(placementProblem(scene,'fixture-sofa',{x:4.7}),/边界/);
  assert.match(placementProblem(scene,'fixture-lamp',{x:-.5,z:.64}),/沙发/);
  assert.equal(placementProblem(scene,'fixture-pendant',{x:-.5,z:.64}), '');
  assert.match(placementProblem(scene,'books',{width:400,x:650}),/边界|重叠/);
  assert.deepEqual(scene,snapshot,'checking a preview never edits saved state');
  scene.fixtures={table:{x:-.5,y:.065,z:.64}};
  assert.equal(placementProblem(scene,'fixture-table',{x:1.38,z:1.62}), '');
  assert.match(placementProblem(scene,'fixture-table',{x:4.8}),/边界/);
});

test('fixture positions round trip, preserve legacy defaults and survive automatic collection arrangement',()=>{
  const db=openStore(':memory:');
  try{
    const owner=createGuest(db).id,other=createGuest(db).id,rooms=createRooms({db,owned:()=>false,enabled:()=>{}});
    const scene=emptyRoom();rooms.save(owner,{revision:0,scene});
    assert.equal(rooms.read(owner).scene.fixtures,undefined);
    assert.deepEqual(fixturePosition(scene,'sofa'),{x:-.5,y:.065,z:.64});
    scene.fixtures={sofa:{x:-.8,y:.065,z:1},plant:{x:3.1,y:.04,z:1.5},pendant:{x:2,y:3.25,z:.5}};
    const result=rooms.save(owner,{revision:1,scene});assert.deepEqual(result.scene.fixtures,scene.fixtures);
    assert.deepEqual(arrangeRoom([],{base:result.scene}).fixtures,scene.fixtures);
    assert.equal(rooms.read(other).scene.fixtures,undefined);
    assert.throws(()=>rooms.save(owner,{revision:1,scene}),/其他窗口/);
    for(const invalid of [{sofa:{x:Infinity,z:0}},{sofa:{x:0,y:1,z:0}},{plant:{x:0,y:-1,z:0}},{unknown:{x:0,z:0}}]){
      assert.throws(()=>rooms.save(owner,{revision:2,scene:{...scene,fixtures:invalid}}),/家具/);
    }
    assert.deepEqual(rooms.read(owner).scene.fixtures,scene.fixtures);
  }finally{db.close();}
});
