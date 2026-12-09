// The camera stays inside a room that continues behind the viewer.
export const overviewDistance=12.85;
export const overviewAspect=914/436;
export const roomViewLimits={yaw:.105,polarMin:1.46,polarMax:1.52,portraitPan:2.75};
export function fitRoomCamera(camera,aspect){
  camera.aspect=aspect;
  camera.fov=2*Math.atan(Math.tan(Math.PI/6)/overviewAspect)*180/Math.PI;
  camera.updateProjectionMatrix();
}
export function constrainRoomPan(camera,controls){
  const portrait=controls.userData?.portrait===true;
  const limit=portrait?roomViewLimits.portraitPan:0;
  const x=Math.max(-limit,Math.min(limit,controls.target.x));
  camera.position.x+=x-controls.target.x;
  camera.position.y+=1.99-controls.target.y;
  camera.position.z+=-.5-controls.target.z;
  controls.target.set(x,1.99,-.5);
}
export function resetRoomCamera(camera,controls){
  controls.target.set(0,1.99,-.5);
  camera.position.set(0,.7,8.5).setLength(overviewDistance).add(controls.target);
  camera.zoom=1;controls.update();camera.updateProjectionMatrix();
}
