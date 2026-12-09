import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three/three.module.js';
import {fitRoomCamera,constrainRoomPan,resetRoomCamera,overviewDistance,roomViewLimits} from '../public/room-camera.js';
import {sideWallGeometry} from '../public/room-models.js';

test('portrait panning stays inside the room and reset restores the baseline',()=>{
  const camera=new T.PerspectiveCamera(),controls={target:new T.Vector3(),userData:{portrait:true},update(){camera.lookAt(this.target);}};
  resetRoomCamera(camera,controls);fitRoomCamera(camera,390/460);
  const base=camera.position.clone();camera.position.add(new T.Vector3(8,4,2));controls.target.add(new T.Vector3(8,4,2));
  constrainRoomPan(camera,controls);
  assert.equal(controls.target.x,roomViewLimits.portraitPan);assert.equal(controls.target.y,1.99);assert.equal(controls.target.z,-.5);
  assert.ok(Math.abs(camera.position.distanceTo(controls.target)-overviewDistance)<.00001);
  controls.userData.portrait=false;constrainRoomPan(camera,controls);assert.ok(camera.position.distanceTo(base)<.00001);
  resetRoomCamera(camera,controls);assert.ok(camera.position.y<4.4&&camera.position.z<18);
});

test('extended walls keep the door opening and terminate behind the viewer',()=>{
  const left=sideWallGeometry(T,{width:1.16,height:2.5},{min:-17.5,max:2.9});left.computeBoundingBox();
  assert.ok(Math.abs(left.boundingBox.min.x+17.5)<.0001);assert.ok(Math.abs(left.boundingBox.max.x-2.9)<.0001);
  const wall=new T.Mesh(left,new T.MeshBasicMaterial({side:T.DoubleSide}));wall.updateMatrixWorld();
  assert.equal(new T.Raycaster(new T.Vector3(0,1,1),new T.Vector3(0,0,-1)).intersectObject(wall).length,0);
  assert.ok(new T.Raycaster(new T.Vector3(-10,1,1),new T.Vector3(0,0,-1)).intersectObject(wall).length>0);
  left.dispose();wall.material.dispose();
});
