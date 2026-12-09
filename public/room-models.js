import { GLTFLoader } from './vendor/three/GLTFLoader.js';

// Authored furniture is shared across room rebuilds; only instances are removed.
export function createRoomModels(T,{own,repaint,isDisposed,onWarning}) {
  const templates=new Map();let pending=0,loaded=0;const requested=new Set();
  function register(root){const resources=new Set();root.traverse(o=>{if(o.geometry){o.geometry.userData.roomAsset=true;resources.add(o.geometry);}for(const m of (Array.isArray(o.material)?o.material:[o.material]).filter(Boolean)){resources.add(m);for(const v of Object.values(m))if(v?.isTexture)resources.add(v);}});for(const r of resources)own(r);}
  // Embedded GLB images use img/blob loading under img-src, rather than fetch/blob
  // under connect-src. Keep the host's restrictive connect-src unchanged.
  const loader=new GLTFLoader();loader.register(parser=>{parser.textureLoader=new T.TextureLoader(parser.options.manager);return {name:'LocalEmbeddedImages'};});
  function ensure(name,url){if(requested.has(name))return;requested.add(name);pending++;loader.load(url,gltf=>{
    register(gltf.scene);if(isDisposed())return;
    const size=new T.Box3().setFromObject(gltf.scene).getSize(new T.Vector3());
    if(!Number.isFinite(size.x)||size.x<.0001){pending--;onWarning?.('模型没有可见尺寸，已保留默认家具');repaint();return;}
    templates.set(name,gltf.scene);loaded++;pending--;if(!pending)repaint();
  },undefined,()=>{pending--;if(!isDisposed()){onWarning?.('家具模型无法加载，已保留默认家具');if(!pending)repaint();}});}
  ensure('reading-table','/assets/room/reading-table.glb');
  return {
    ensure,has:name=>templates.has(name),
    ready:()=>pending===0,loaded:()=>loaded,
    texturedMaterials(){const mats=new Set();for(const root of templates.values())root.traverse(o=>{for(const m of (Array.isArray(o.material)?o.material:[o.material]).filter(Boolean))if(m.map?.image?.width)mats.add(m);});return mats.size;},
    height(name,width){const object=templates.get(name);if(!object)return 0;const size=new T.Box3().setFromObject(object).getSize(new T.Vector3());return size.y*width/size.x;},
    add(name,parent,{x=0,y=0,z=0,width=1,rotation=0}){const original=templates.get(name);if(!original)return false;const root=new T.Group(),object=original.clone(true);root.add(object);const bounds=new T.Box3().setFromObject(object),size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3()),scale=width/size.x;object.scale.setScalar(scale);object.position.set(-center.x*scale,-bounds.min.y*scale,-center.z*scale);root.position.set(x,y,z);root.rotation.y=rotation;root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});parent.add(root);return true;}
  };
}

// The grid follows the warp and weft. Round the four corners, give the front
// and back a continuous loft, and bring them together at the sewn perimeter.
export function sofaCushion(T,width,height,depth) {
  const geometry=new T.BoxGeometry(width,height,1,40,40,1);
  const points=geometry.attributes.position,uv=geometry.attributes.uv;
  const hemSpacing=t=>Math.abs(t)<=.8?t:Math.sign(t)*(1-.2*((1-Math.min(1,Math.abs(t)))/.2)**1.8);
  for(let i=0;i<points.count;i++){
    const u=hemSpacing(points.getX(i)/(width/2)),v=hemSpacing(points.getY(i)/(height/2));
    const corner=Math.pow(Math.abs(u*v),12);
    const edge=Math.max(Math.abs(u),Math.abs(v));
    const x=u*width/2*(1-.045*u*u*(1-v*v)-.028*corner);
    const outline=v*(1-.025*(1-u*u)-.028*corner);
    // Flatten a small area of the lower panel where its weight meets the seat.
    const y=(Math.max(-.958,outline)-.042)*height/2;
    const across=Math.max(0,1-(u/.968)**2),along=Math.max(0,1-(v/.968)**2);
    const loft=Math.pow(across*along,.53);
    const sideTuck=Math.exp(-((v-.42+.27*(1-Math.abs(u)))**2)/.013)*Math.abs(u)**4;
    const hem=.0034*Math.exp(-((edge-.985)**2)/.00012);
    const thickness=.0017+hem+depth/2*loft*(1-.16*sideTuck);
    const z=2*points.getZ(i)*thickness;
    points.setXYZ(i,x,y,z);
    uv.setXY(i,.5+u/2,.5+v/2);
  }
  geometry.computeVertexNormals();
  return geometry;
}

// Local z=0 is the finished interior face. Each end is one uninterrupted
// cross section, regardless of the number of finishes on the interior.
// All structural layers terminate at the same cut plane.
export const roomShell={front:3.4,back:-2.4,height:4.4,wallX:4.92,wallThickness:.16};

// One coordinate system for the profile, carriers, hooks and gathered header.
export function addCurtainAssembly(T,{parent,windowX,cloth,metal,material,mesh,box,cylinder,rounded}) {
  const rig=new T.Group();rig.name='window-dressing';parent.add(rig);
  const rail=new T.Group();rail.name='curtain-rail';rig.add(rail);
  const length=3.16,axisZ=-1.97,top=4.075,bottom=4.015;
  const finish=material('#d9d1bf',{metalness:.35,roughness:.4});
  const seam=material('#beb39b',{roughness:1});
  box(rail,length,.014,.074,finish,windowX,top-.007,axisZ).name='rail-top';
  for(const sign of [-1,1]){
    box(rail,length,.046,.012,finish,windowX,bottom+.023,axisZ+sign*.031).name='rail-cheek';
    box(rail,length,.008,.020,finish,windowX,bottom+.004,axisZ+sign*.027).name='rail-running-lip';
    rounded(rail,.032,.066,.082,finish,windowX+sign*length/2,4.045,axisZ,.006).name='rail-end-cap';
  }
  for(const x of [windowX-length/2+.15,windowX,windowX+length/2-.15]){
    const bracket=new T.Group();bracket.name='rail-wall-bracket';rig.add(bracket);
    rounded(bracket,.09,.12,.018,finish,x,4.085,-2.311,.006).name='bracket-wall-plate';
    box(bracket,.032,.026,.352,finish,x,4.088,-2.125).name='bracket-arm';
    for(const y of [4.047,4.123]){
      const screw=cylinder(bracket,.010,.010,.005,metal,x,y,-2.297);screw.rotation.x=Math.PI/2;
    }
  }
  const fold=(x,y)=>Math.sin(x*65)*(.012+.020*Math.min(1,Math.max(0,(3.96-y)/.16)));
  function stitch(group,cx,y){
    const points=Array.from({length:41},(_,i)=>{const x=-.31+i*.62/40;return new T.Vector3(cx+x,y,axisZ+fold(x,y)+.003);});
    mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points),80,.0015,4,false),seam,group).castShadow=false;
  }
  for(const sign of [-1,1]){
    const cx=windowX+sign*1.16,curtain=new T.Group();curtain.name=sign<0?'curtain-left':'curtain-right';rig.add(curtain);
    const geo=new T.PlaneGeometry(.64,2.47,64,32),pos=geo.attributes.position;
    for(let i=0;i<pos.count;i++)pos.setZ(i,fold(pos.getX(i),pos.getY(i)+2.725));
    geo.computeVertexNormals();mesh(geo,cloth,curtain,cx,2.725,axisZ).name='curtain-fabric';
    box(curtain,.64,2.47,.014,cloth,cx,2.725,-2.012).name='curtain-lining';
    box(curtain,.022,2.47,.325,cloth,cx+sign*.31,2.725,-2.1675).name='curtain-wall-return';
    for(const y of [3.94,3.91,1.505])stitch(curtain,cx,y);
    for(let n=0;n<6;n++){
      const localX=-.25+n*.1,x=cx+localX,z=axisZ+fold(localX,3.957);
      const carrier=box(curtain,.026,.022,.026,finish,x,4.033,axisZ);carrier.name='curtain-carrier';
      const path=new T.CubicBezierCurve3(new T.Vector3(x,4.022,axisZ),new T.Vector3(x,3.995,axisZ),new T.Vector3(x,3.98,z),new T.Vector3(x,3.952,z));
      mesh(new T.TubeGeometry(path,8,.003,6,false),metal,curtain).name='curtain-hook';
      box(curtain,.025,.028,.009,cloth,x,3.95,z).name='curtain-header-tab';
    }
  }
  return rig;
}

export function sideWallGeometry(T, opening, range) {
  const half=(roomShell.front-roomShell.back)/2, height=roomShell.height, back=-roomShell.wallThickness;
  const left=range?.min??-half,right=range?.max??half;
  const positions=[],uv=[],batches=[[],[],[],[]];
  function quad(material,points,axis){
    const first=positions.length/3;
    for(const [x,y,z] of points){
      positions.push(x,y,z);
      if(material===0)uv.push((axis==='x'?z:x)/5.8+.5,(axis==='y'?z:y)/height);
      else uv.push(x/1.9,y/1.9);
    }
    batches[material].push(first,first+1,first+2,first,first+2,first+3);
  }
  function face(x0,x1,y0,y1,z,finish,reversed=false){
    const points=[[x0,y0,z],[x1,y0,z],[x1,y1,z],[x0,y1,z]];
    quad(finish,reversed?points.reverse():points,'z');
  }
  const sides=opening?[[left,-opening.width/2],[opening.width/2,right]]:[[left,right]];
  let bottom=0;
  for(const [top,finish] of [[.15,2],[.158,3],[1.098,1],[1.11,2],[1.136,3],[opening?.height??height,0],[height,0]]){
    if(top<=bottom)continue;
    const spans=opening&&top<=opening.height?sides:[[left,right]];
    for(const [left,right] of spans)face(left,right,bottom,top,0,finish);
    bottom=top;
  }
  for(const [left,right] of sides)face(left,right,0,height,back,0,true);
  if(opening)face(-opening.width/2,opening.width/2,opening.height,height,back,0,true);
  for(const x of [left,right]){
    const cap=[[x,0,back],[x,height,back],[x,height,0],[x,0,0]];
    quad(0,x<0?cap.reverse():cap,'x');
  }
  // The jamb lines the opening, the slab and roof close the horizontal edges.
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  const indices=[];
  batches.forEach((batch,material)=>{geometry.addGroup(indices.length,batch.length,material);indices.push(...batch);});
  geometry.setIndex(indices);geometry.computeVertexNormals();
  return geometry;
}
