import * as T from './vendor/three/three.module.js';
import { OrbitControls } from './vendor/three/OrbitControls.js';
import { RoomEnvironment } from './vendor/three/RoomEnvironment.js';
import { createRoomSurfaces } from './room-surfaces.js';
import { createRoomModels, sofaCushion, sideWallGeometry, roomShell, addCurtainAssembly } from './room-models.js';
import { createRoomMaterials } from './room-materials.js';
import { fitRoomCamera, resetRoomCamera, constrainRoomPan, overviewAspect, overviewDistance, roomViewLimits } from './room-camera.js';
import { roomFixtures, fixtureKey, fixturePosition, placementProblem } from './room-placement.js';
import { spineInk } from './room-scene.js';

// The scene remains a projection of the saved collection references, never a data owner.
export function createRoom3D(container,{onOpen,onRecordSample,onFailure,onWarning,onSelect=()=>{},onMove=()=>{}}) {
  const renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'low-power'});
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;renderer.outputColorSpace=T.SRGBColorSpace;
  const canvas=renderer.domElement;canvas.className='room-webgl';canvas.tabIndex=0;canvas.setAttribute('aria-label','三维房间，拖动平移，滚轮或双指缩放；下方收藏目录可用键盘打开藏品');container.replaceChildren(canvas);
  const world=new T.Scene();const camera=new T.PerspectiveCamera(38,1,.1,100);camera.position.set(0,2.65,8);
  const controls=new OrbitControls(camera,canvas);controls.target.set(0,1.99,-.5);
  controls.screenSpacePanning=true;controls.rotateSpeed=.35;controls.panSpeed=.75;controls.minDistance=8.8;controls.maxDistance=overviewDistance;
  controls.minAzimuthAngle=-roomViewLimits.yaw;controls.maxAzimuthAngle=roomViewLimits.yaw;controls.minPolarAngle=roomViewLimits.polarMin;controls.maxPolarAngle=roomViewLimits.polarMax;
  resetRoomCamera(camera,controls);

  const pmrem=new T.PMREMGenerator(renderer),environment=new RoomEnvironment(),env=pmrem.fromScene(environment,.04);world.environment=env.texture;environment.dispose();pmrem.dispose();
  const anisotropy=Math.min(12,renderer.capabilities.getMaxAnisotropy());
  const assets=new Set(),cache=new Map(),dynamicMaterials=new Set();let building=false;let disposed=false,sceneGroup=null,signature='',revision=0;
  const texture=canvas=>{const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=anisotropy;assets.add(tex);return tex;};
  function material(color,extra={}){const m=new T.MeshStandardMaterial({color,roughness:.8,...extra});assets.add(m);if(building)dynamicMaterials.add(m);return m;}
  const contactCanvas=document.createElement('canvas');contactCanvas.width=contactCanvas.height=64;const cc=contactCanvas.getContext('2d'),cg=cc.createRadialGradient(32,32,3,32,32,32);cg.addColorStop(0,'rgba(39,30,20,.28)');cg.addColorStop(.55,'rgba(39,30,20,.12)');cg.addColorStop(1,'rgba(39,30,20,0)');cc.fillStyle=cg;cc.fillRect(0,0,64,64);const contactMat=new T.MeshBasicMaterial({map:texture(contactCanvas),transparent:true,depthWrite:false});assets.add(contactMat);
  let editor={enabled:false,selected:''},outline=null,dragging=null;
  const furnitureGroups=new Map(),obstacleGroups=new Map();
  function selectionOutline(){
    if(outline){world.remove(outline);outline.geometry.dispose();outline.material.dispose();outline=null;}
    const group=furnitureGroups.get(editor.selected);
    if(editor.enabled&&group){outline=new T.BoxHelper(group,0xe8bd77);outline.material.depthTest=false;outline.material.transparent=true;outline.material.opacity=.85;outline.renderOrder=1000;world.add(outline);}
  }
  let latest=null;const rebuild=()=>{if(!disposed&&latest)build(...latest);};
  const surfaces=createRoomSurfaces(T,{anisotropy,own:a=>assets.add(a),repaint:rebuild,isDisposed:()=>disposed,onWarning});
  const models=createRoomModels(T,{own:a=>{if(disposed)a.dispose();else assets.add(a);},repaint:rebuild,isDisposed:()=>disposed,onWarning});
  const finishes=createRoomMaterials(T,{anisotropy,own:a=>assets.add(a),repaint:rebuild,isDisposed:()=>disposed});
  const wood=finishes.oak,white=material('#e6d7b5'),linen=finishes.linen,brass=material('#b69b63',{metalness:.78,roughness:.28}),darkWood=finishes.trim,paper=material('#e7dcc0');
  function mesh(geo,mat,parent,x=0,y=0,z=0){const m=new T.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
  function box(parent,w,h,d,finish,x=0,y=0,z=0){
    const joinery=finish===wood&&parent!==sceneGroup&&Math.min(w,h,d)>.045;
    const geo=new T.BoxGeometry(w,h,d,joinery?4:1,joinery?4:1,joinery?4:1);
    if(joinery){
      const radius=Math.min(.012,Math.min(w,h,d)*.15),positions=geo.attributes.position;
      const core=new T.Vector3(),point=new T.Vector3(),offset=new T.Vector3();
      for(let i=0;i<positions.count;i++){
        point.fromBufferAttribute(positions,i);
        core.set(T.MathUtils.clamp(point.x,-w/2+radius,w/2-radius),T.MathUtils.clamp(point.y,-h/2+radius,h/2-radius),T.MathUtils.clamp(point.z,-d/2+radius,d/2-radius));
        offset.copy(point).sub(core).normalize();
        point.copy(core).addScaledVector(offset,radius);
        positions.setXYZ(i,point.x,point.y,point.z);
        geo.attributes.normal.setXYZ(i,offset.x,offset.y,offset.z);
      }
    }
    if(finish===finishes.shelfBack)geo.setAttribute('uv1',geo.attributes.uv.clone());
    if(finish===wood||finish===darkWood||finish===finishes.panels||finish===finishes.shelfBack){
      const {position,normal,uv}=geo.attributes;
      for(let i=0;i<position.count;i++){
        const px=position.getX(i)+x,py=position.getY(i)+y,pz=position.getZ(i)+z;
        const side=Math.abs(normal.getX(i))>.5,top=Math.abs(normal.getY(i))>.5;
        let u=side?pz:px,v=top?pz:py;
        // Long-grain boards run along their length, including upright door stiles.
        if((finish===wood||finish===darkWood)&&(top?d>w:h>(side?d:w)))[u,v]=[v,-u];
        uv.setXY(i,u/1.9,v/1.9);
      }
    }
    if(finish===surfaces.wall){
      const {position,normal,uv}=geo.attributes;
      const aoUV=uv.clone();
      for(let i=0;i<position.count;i++){
        const u=Math.abs(normal.getX(i))>.5?position.getZ(i)+z:position.getX(i)+x;
        uv.setXY(i,u/5.8+.5,(position.getY(i)+y)/4.4);
        aoUV.setXY(i,u/10+.5,(position.getY(i)+y)/4.4);
      }
      geo.setAttribute('uv1',aoUV);
    }
    if(finish===surfaces.floor){
      const {position,normal,uv}=geo.attributes;
      for(let i=0;i<position.count;i++)if(Math.abs(normal.getY(i))>.5){
        uv.setXY(i,(position.getX(i)+x)/10+.5,(position.getZ(i)+z)/6+.5);
      }
    }
    return mesh(geo,finish,parent,x,y,z);
  }
  function rounded(p,w,h,d,m,x,y,z,r=.08){const s=new T.Shape(),a=w/2-r,b=h/2-r;s.moveTo(-a,-h/2);s.lineTo(a,-h/2);s.quadraticCurveTo(w/2,-h/2,w/2,-b);s.lineTo(w/2,b);s.quadraticCurveTo(w/2,h/2,a,h/2);s.lineTo(-a,h/2);s.quadraticCurveTo(-w/2,h/2,-w/2,b);s.lineTo(-w/2,-b);s.quadraticCurveTo(-w/2,-h/2,-a,-h/2);const g=new T.ExtrudeGeometry(s,{depth:d-2*r,bevelEnabled:true,bevelSegments:3,steps:1,bevelSize:r*.45,bevelThickness:r,curveSegments:8});g.translate(0,0,-(d-2*r)/2);return mesh(g,m,p,x,y,z);}
  const cylinder=(p,rt,rb,h,m,x,y,z)=>mesh(new T.CylinderGeometry(rt,rb,h,32),m,p,x,y,z);
  function disposeGroup(group){group.traverse(o=>{if(!o.geometry?.userData.roomAsset)o.geometry?.dispose();o.shadow?.dispose();});world.remove(group);}
  function label(text,bg,vertical=false){const key='label:'+bg+':'+vertical+':'+text;if(cache.has(key))return cache.get(key);const c=document.createElement('canvas');c.width=vertical?96:384;c.height=vertical?512:512;const ctx=c.getContext('2d');ctx.fillStyle=bg;ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle=spineInk(bg);ctx.font=vertical?'28px serif':'26px serif';ctx.textAlign='center';if(vertical){Array.from(text).slice(0,12).forEach((ch,i)=>ctx.fillText(ch,48,75+i*31));ctx.fillRect(16,32,64,2);ctx.fillRect(16,470,64,2);}else{Array.from(text).slice(0,24).join('').match(/.{1,10}/gu)?.forEach((line,i)=>ctx.fillText(line,192,150+i*40));}const m=material('#ffffff',{map:texture(c),roughness:.8});dynamicMaterials.delete(m);cache.set(key,m);return m;}
  function cover(item){const key='cover:'+item.cover;if(cache.has(key))return cache.get(key);const mat=label(item.title,'#ded4c0');if(!item.cover)return mat;let url;try{url=new URL(item.cover,location.origin);if(url.origin!==location.origin)return mat;}catch{return mat;}const m=material('#ffffff');m.map=mat.map;dynamicMaterials.delete(m);cache.set(key,m);new T.TextureLoader().load(url.href,tex=>{if(disposed){tex.dispose();return;}tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=anisotropy;assets.add(tex);m.map=tex;m.needsUpdate=true;draw();},undefined,()=>{});return m;}
  function tagged(object,id){object.userData.itemId=id;return object;}
  function plane(p,w,h,mat,x,y,z,id){const m=mesh(new T.PlaneGeometry(w,h),mat,p,x,y,z);if(id)tagged(m,id);return m;}
  function build(data,items,resourceList=[]){
    latest=[data,items,resourceList];
    if(dragging)return;
    furnitureGroups.clear();obstacleGroups.clear();
    const appearance=data.appearance||{};for(const a of resourceList.filter(a=>a.kind==='model'&&([appearance.chair,appearance.table,...(data.decor||[]).map(d=>d.asset)].includes(a.id))))models.ensure(a.id,a.url);
    const chairModel=appearance.chair,tableModel=models.has(appearance.table)?appearance.table:'reading-table';
    if(sceneGroup)disposeGroup(sceneGroup);for(const m of dynamicMaterials){m.dispose();assets.delete(m);}dynamicMaterials.clear();building=true;sceneGroup=new T.Group();world.add(sceneGroup);const g=sceneGroup,night=data.theme==='midnight';world.background=new T.Color(night?'#28251e':'#c6bb9e');world.environmentIntensity=night?.2:.36;renderer.toneMappingExposure=night?1.05:1.15;
    function fixtureGroup(key){
      const group=new T.Group(),p=fixturePosition(data,key),d=roomFixtures[key];
      group.position.set(p.x-d.x,p.y-d.y,p.z-d.z);group.userData.furnitureId='fixture-'+key;
      g.add(group);furnitureGroups.set('fixture-'+key,group);return group;
    }
    const sofaGroup=fixtureGroup('sofa'),tableGroup=fixtureGroup('table'),lampGroup=fixtureGroup('lamp'),pendantGroup=fixtureGroup('pendant'),plantGroup=fixtureGroup('plant');
    const surface=surfaces.configure(appearance,resourceList,finishes.floor,night);
    // Extend the same interior past every permitted camera position. No exterior scenery.
    const visualFront=18,shellDepth=visualFront-roomShell.back,shellZ=(visualFront+roomShell.back)/2;
    const ceilingY=roomShell.height,roofDepth=shellDepth,roofFront=visualFront;
    const roof=box(g,10.16,.22,roofDepth,finishes.ceiling,0,ceilingY+.11,shellZ);
    roof.name='interior-ceiling';
    const roofGeo=roof.geometry.attributes;
    const ceilingAO=roofGeo.uv.clone();
    for(let i=0;i<roofGeo.position.count;i++){
      const x=roofGeo.position.getX(i),y=roofGeo.position.getY(i),z=roofGeo.position.getZ(i);
      const horizontal=Math.abs(roofGeo.normal.getY(i))>.5;
      roofGeo.uv.setXY(i,(horizontal?z:x)/3,(horizontal?x:y)/.92+.5);
      if(roofGeo.normal.getY(i)<-.5)ceilingAO.setXY(i,x/26+.5,1-(z+shellZ-roomShell.back)/6);
      else ceilingAO.setXY(i,.5,0);
    }
    roof.geometry.setAttribute('uv1',ceilingAO);
    const hemi=new T.HemisphereLight(night?'#8297b1':'#dce5ed','#a69b85',night?.3:.72);hemi.name='diffuse-sky-fill';g.add(hemi);
    const sun=new T.DirectionalLight(night?'#a7bfd7':'#ffe1ac',night?.12:6.8);sun.position.set(night?4.7:7.5,night?6:4.7,-5.5);sun.target.position.set(.5,night?0:.7,1.6);sun.name='window-directional-light';sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-7,right:7,top:7,bottom:-7,near:.1,far:25});sun.shadow.radius=3;sun.shadow.normalBias=.012;sun.shadow.bias=-.0002;g.add(sun,sun.target);
    // A wall with a real opening: sunlight passes through the window and mullions.
    const windowX=3.05, leftEdge=windowX-1.1, rightEdge=windowX+1.1;
    // Diffuse skylight is supplied by the environment/hemisphere. Only sunlight
    // casts directional daytime shadows; no point-like fill inside the window.
    box(g,leftEdge+5,4.4,.16,surfaces.wall,(leftEdge-5)/2,2.2,-2.4);
    box(g,5-rightEdge,4.4,.16,surfaces.wall,(rightEdge+5)/2,2.2,-2.4);
    box(g,2.2,1.55,.16,surfaces.wall,windowX,.775,-2.4);
    box(g,2.2,.65,.16,surfaces.wall,windowX,4.075,-2.4);
    box(g,2*(roomShell.wallX+roomShell.wallThickness),.12,shellDepth,wood,0,-.06,shellZ).name='cutaway-floor-slab';
    box(g,2*roomShell.wallX,.05,shellDepth,surfaces.floor,0,.015,shellZ).name='cutaway-floor-finish';
    const wallX=roomShell.wallX, doorZ=.5, opening={width:1.16,height:2.50};
    const sideFinishes=[surfaces.wall,finishes.panels,darkWood,wood];
    for(const side of [-1,1]){
      const wall=mesh(sideWallGeometry(T,side<0?opening:null,side<0?{min:doorZ-visualFront,max:doorZ-roomShell.back}:{min:roomShell.back-doorZ,max:visualFront-doorZ}),sideFinishes,g,side*wallX,0,doorZ);
      const wallUV=wall.geometry.attributes.uv.clone(),wallPoints=wall.geometry.attributes.position;
      for(let i=0;i<wallPoints.count;i++)wallUV.setXY(i,wallPoints.getX(i)/5.8+.5,wallPoints.getY(i)/4.4);
      wall.geometry.setAttribute('uv1',wallUV);
      wall.rotation.y=-side*Math.PI/2;
      wall.name=side<0?'left-cutaway-wall':'right-cutaway-wall';
    }
    box(g,9.84,1.1,.06,finishes.panels,0,.55,-2.28);
    box(g,9.84,.036,.068,wood,0,1.118,-2.28);
    box(g,10,.22,.11,darkWood,0,.11,-2.27);
    // The plaster and panelling meet directly; no freestanding corner post.
    // Visible cut edges frame the room like a base-building diorama.
    // Continuous floor and ceiling conceal the old front cut edges.
    for(const x of [-4.88,4.88])box(g,.06,.055,shellDepth,white,x,4.36,shellZ);
    const sky=plane(g,2.5,2.5,surface.windowMat,windowX,2.65,-2.52);sky.castShadow=false;sky.receiveShadow=false;
    const skyUV=sky.geometry.attributes.uv;for(let i=0;i<skyUV.count;i++)skyUV.setXY(i,skyUV.getX(i)*.2+surface.offset,skyUV.getY(i)*.55+.18);
    for(const x of [leftEdge,rightEdge,windowX])box(g,.055,2.2,.12,wood,x,2.65,-2.32);for(const y of [1.55,2.65,3.75])box(g,2.25,.055,.12,wood,windowX,y,-2.32);box(g,2.4,.08,.35,white,windowX,1.52,-2.2);
    // Recessed reveals give the window thickness when seen obliquely.
    for(const x of [leftEdge-.03,rightEdge+.03])box(g,.06,2.2,.23,white,x,2.65,-2.41);
    for(const y of [1.53,3.77])box(g,2.26,.055,.23,white,windowX,y,-2.41);
    const glazing=plane(g,2.16,2.16,material('#dce8e7',{transparent:true,opacity:.035,roughness:.12,depthWrite:false}),windowX,2.65,-2.37);
    glazing.castShadow=false;glazing.receiveShadow=false;
    addCurtainAssembly(T,{parent:g,windowX,cloth:finishes.curtain,metal:brass,material,mesh,box,cylinder,rounded});
    // A small latch sits on the mullion, rather than floating in front of the glass.
    rounded(g,.052,.11,.018,brass,windowX+.015,2.62,-2.247,.006);
    rounded(g,.022,.11,.024,brass,windowX+.04,2.59,-2.22,.005);

    const rugTop=.065, sofaX=-.5,sofaZ=.64,tableX=1.38,tableZ=1.62;
    box(g,3.9,.025,2.4,finishes.rug,.28,rugTop-.0125,1.15);
    for(let i=0;i<56;i++)for(const z of [-.08,2.38])box(g,.009,.008,.082,paper,-1.64+i*.070,.048,z);
    for(const [x,z,w,d,parent] of [[sofaX,sofaZ,2.12,1.18,sofaGroup],[tableX,tableZ,.88,.82,tableGroup]]){
      const shadow=mesh(new T.PlaneGeometry(w,d),contactMat,parent,x,rugTop+.001,z);
      shadow.rotation.x=-Math.PI/2;shadow.castShadow=false;
    }
    const door=new T.Group();
    door.rotation.y=Math.PI/2;
    door.position.set(-wallX,0,doorZ);
    door.name='doorway';
    g.add(door);
    const jamb=.032, clearWidth=opening.width-2*jamb;
    for(const sign of [-1,1])box(door,jamb,opening.height,.16,wood,sign*(opening.width-jamb)/2,opening.height/2,-.08);
    box(door,clearWidth,jamb,.16,wood,0,opening.height-jamb/2,-.08);
    const leaf=new T.Group();
    leaf.name='door-leaf';door.add(leaf);
    const sill=.046, leafWidth=clearWidth-.008,leafHeight=opening.height-jamb-.004-sill;
    box(leaf,leafWidth,leafHeight,.033,wood,0,sill+leafHeight/2,-.0675);
    const stile=.092;
    for(const sign of [-1,1])box(leaf,stile,leafHeight,.013,wood,sign*(leafWidth-stile)/2,sill+leafHeight/2,-.0445);
    for(const [y,h] of [[sill+.075,.15],[1.02,.092],[sill+leafHeight-.046,.092]]){
      box(leaf,leafWidth-2*stile,h,.013,wood,0,y,-.0445);
    }
    for(const y of [.40,1.25,2.10])cylinder(door,.012,.012,.075,brass,-clearWidth/2+.014,y,-.058);
    const spindle=cylinder(door,.026,.026,.049,brass,.44,1.04,-.016);
    spindle.rotation.x=Math.PI/2;
    box(door,.103,.014,.017,brass,.402,1.04,.014);
    if(!models.add(chairModel,sofaGroup,{x:sofaX,y:rugTop,z:sofaZ,width:1.45})){
      const sofa=new T.Group();
      sofa.name='default-sofa';
      sofa.position.set(sofaX,rugTop,sofaZ);
      sofaGroup.add(sofa);
      for(const x of [-.95,.95])for(const z of [-.32,.32])cylinder(sofa,.048,.04,.2,wood,x,.1,z);
      rounded(sofa,2.13,.065,.82,darkWood,0,.207,0,.025);
      rounded(sofa,2.16,.105,.86,linen,0,.287,0,.04);
      rounded(sofa,2.04,.57,.14,linen,0,.60,-.44,.05);
      for(const side of [-1,1]){
        rounded(sofa,.89,.21,.78,linen,side*.48,.44,.06,.065);
        const back=mesh(sofaCushion(T,.955,.65,.32),linen,sofa,side*.483,.76,-.34);
        back.rotation.x=-.11;
        rounded(sofa,.18,.4,.86,linen,side*1.03,.52,.025,.07);
      }
      const seatTop=.44+.21/2+.065*.45;
      const size=.46;
      const hemShadow=mesh(new T.PlaneGeometry(.52,.16),contactMat,sofa,-.50,seatTop+.0008,-.055);
      hemShadow.rotation.x=-Math.PI/2;hemShadow.castShadow=false;
      mesh(sofaCushion(T,size,size,.25),finishes.cushion,sofa,-.50,seatTop+size/2,-.055);
    }
    // Slim reading lamp: shade, bulb, pole and foot share an axis.
    cylinder(lampGroup,.24,.27,.045,brass,-2.09,.061,.35);cylinder(lampGroup,.016,.016,1.85,brass,-2.09,1,.35);
    const shadeMat=material('#f4e7cd',{map:finishes.curtain.map,bumpMap:finishes.curtain.bumpMap,bumpScale:.002,side:T.DoubleSide,emissive:'#ffbd79',emissiveIntensity:night?.26:0});
    mesh(new T.CylinderGeometry(.21,.36,.4,48,1,true),shadeMat,lampGroup,-2.09,1.92,.35);
    for(const [y,radius] of [[1.72,.36],[2.12,.21]]){
      const hem=mesh(new T.TorusGeometry(radius,.004,6,56),shadeMat,lampGroup,-2.09,y,.35);
      hem.rotation.x=Math.PI/2;
    }
    // The shade's upper ring is supported by a central stem and three spokes.
    cylinder(lampGroup,.008,.008,.21,brass,-2.09,2.02,.35);
    cylinder(lampGroup,.026,.021,.028,brass,-2.09,2.134,.35);
    for(const angle of [0,2.094,4.189]){
      const path=new T.LineCurve3(new T.Vector3(-2.09,2.105,.35),new T.Vector3(-2.09+Math.cos(angle)*.207,2.113,.35+Math.sin(angle)*.207));
      mesh(new T.TubeGeometry(path,1,.0035,5,false),brass,lampGroup);
    }
    const lamp=new T.PointLight('#ffd397',night?16:0,6,2);lamp.position.set(-2.09,1.74,.35);lamp.name='reading-lamp-light';lamp.castShadow=night;lamp.shadow.mapSize.set(512,512);lamp.shadow.radius=3;lamp.shadow.normalBias=.035;lampGroup.add(lamp);
    const bulb=material('#fff1cc',{emissive:'#ffd28a',emissiveIntensity:night?3:0});mesh(new T.SphereGeometry(.055,16,12),bulb,lampGroup,-2.09,1.79,.35);
    const canopyDepth=.04,cordBottom=3.67,cordTop=ceilingY-canopyDepth;
    cylinder(pendantGroup,.078,.068,canopyDepth,brass,1.55,ceilingY-canopyDepth/2,.25);
    cylinder(pendantGroup,.009,.009,cordTop-cordBottom,darkWood,1.55,(cordTop+cordBottom)/2,.25);
    const dome=new T.LatheGeometry([new T.Vector2(.03,0),new T.Vector2(.12,-.04),new T.Vector2(.24,-.15),new T.Vector2(.42,-.3),new T.Vector2(.48,-.42)],40);
    const shade=material('#ad7835',{metalness:.38,roughness:.38,side:T.DoubleSide});mesh(dome,shade,pendantGroup,1.55,3.67,.25);
    const glow=material('#ffe6ab',{emissive:'#ffd184',emissiveIntensity:night?1.5:0,side:T.DoubleSide});const diffuser=mesh(new T.CircleGeometry(.45,40),glow,pendantGroup,1.55,3.26,.25);diffuser.rotation.x=Math.PI/2;
    const rolledRim=mesh(new T.TorusGeometry(.467,.009,8,48),shade,pendantGroup,1.55,3.255,.25);rolledRim.rotation.x=Math.PI/2;
    const pendant=new T.SpotLight('#ffd19a',night?24:0,8,1.05,.75,2);pendant.position.set(1.55,3.22,.25);pendant.target.position.set(1.55,0,.25);pendant.name='pendant-light';pendant.castShadow=night;pendant.shadow.mapSize.set(1024,1024);pendant.shadow.normalBias=.025;pendant.shadow.radius=3;pendantGroup.add(pendant,pendant.target);
    const table=new T.Group();
    table.name='reading-table';
    table.position.set(tableX,rugTop,tableZ);
    tableGroup.add(table);
    const tableWidth=.84;
    const naturalHeight=models.height(tableModel,tableWidth);
    const tableHeight=appearance.table&&models.has(appearance.table)?naturalHeight:.47;
    const tableBase=new T.Group();
    table.add(tableBase);
    if(naturalHeight&&models.add(tableModel,tableBase,{width:tableWidth})){
      tableBase.scale.y=tableHeight/naturalHeight;
    }else{
      cylinder(table,.42,.42,.05,wood,0,tableHeight-.025,0);
      for(const angle of [0,2.1,4.2])cylinder(table,.035,.026,tableHeight-.05,darkWood,Math.cos(angle)*.27,(tableHeight-.05)/2,Math.sin(angle)*.27);
    }
    const cupProfile=[[.001,0],[.052,0],[.061,.012],[.073,.115],[.071,.121],[.066,.12],[.056,.019],[.001,.019]];
    const ceramic=material('#ddd4bd',{roughness:.40,side:T.DoubleSide});
    mesh(new T.LatheGeometry(cupProfile.map(([r,y])=>new T.Vector2(r,y)),40),ceramic,table,.115,tableHeight,0);
    cylinder(table,.065,.065,.002,material('#493122',{roughness:.28}),.115,tableHeight+.101,0);
    const handle=new T.CubicBezierCurve3(new T.Vector3(.06,.092,0),new T.Vector3(.131,.112,0),new T.Vector3(.132,.02,0),new T.Vector3(.058,.032,0));
    mesh(new T.TubeGeometry(handle,18,.009,8,false),ceramic,table,.115,tableHeight,0);
    const book=new T.Group();book.position.set(-.15,tableHeight,.04);book.rotation.y=-.16;table.add(book);
    const binding=material('#647669',{roughness:.86});
    for(const y of [.003,.036])box(book,.282,.006,.195,binding,0,y,0);
    box(book,.272,.027,.187,paper,.002,.0195,0);
    box(book,.008,.032,.195,binding,-.137,.0195,0);
    const plant=new T.Group();
    plant.position.set(windowX+.58,1.56,-2.19);
    plant.scale.setScalar(.45);
    plantGroup.add(plant);
    cylinder(plant,.26,.2,.48,material('#aca287',{roughness:.94}),0,.25,0);
    // A visible soil surface and a thin saucer ground the stems and ceramic pot.
    cylinder(plant,.263,.25,.022,white,0,.011,0);
    cylinder(plant,.234,.234,.005,material('#40392a',{roughness:1}),0,.492,0);
    const potRim=mesh(new T.TorusGeometry(.25,.009,8,36),white,plant,0,.49,0);potRim.rotation.x=Math.PI/2;
    const plantShadow=mesh(new T.PlaneGeometry(.59,.59),contactMat,plant,0,.001,0);plantShadow.rotation.x=-Math.PI/2;plantShadow.castShadow=false;
    const leafMat=material('#526247',{side:T.DoubleSide,roughness:.72});
    for(let i=0;i<18;i++){const a=i*2.4,y=.62+i*.075,r=.2+(i%3)*.065,tip=new T.Vector3(0+Math.cos(a)*r,y,0+Math.sin(a)*r);
      const stemPath=new T.LineCurve3(new T.Vector3(0,.47,0),tip);mesh(new T.TubeGeometry(stemPath,1,.006,5,false),darkWood,plant);
      const geo=new T.PlaneGeometry(.28,.46,8,12),p=geo.attributes.position;
      for(let j=0;j<p.count;j++){const y0=p.getY(j),t=Math.max(0,Math.min(1,(y0+.23)/.46));p.setX(j,p.getX(j)*Math.pow(Math.max(0,Math.sin(t*Math.PI)),.65));p.setZ(j,.07*Math.sin(t*Math.PI)-Math.abs(p.getX(j))*.4);}
      geo.computeVertexNormals();const leaf=mesh(geo,leafMat,plant,tip.x,tip.y,tip.z);leaf.rotation.set(-.35,a,.4*Math.cos(a));leaf.castShadow=false;leaf.receiveShadow=false;
    }
    for(const d of data.decor||[]){const group=new T.Group();g.add(group);if(models.add(d.asset,group,{x:d.x,z:d.z,width:d.width,rotation:d.rotation*Math.PI/180}))obstacleGroups.set('decor-'+d.id,group);}
    for(const f of data.furniture){
      const fg=new T.Group();g.add(fg);fg.userData.furnitureId=f.id;furnitureGroups.set(f.id,fg);
      const w=f.width/100,x=(f.x+f.width/2)/100-5.12;
      fg.position.set(x,Math.max(.7,(510-f.y)/120),-2.22);
      if(f.kind==='books'||f.kind==='music'){
        const restY=f.kind==='books'?273:365;
        const depth=f.y<restY?T.MathUtils.mapLinear(f.y,40,restY,-1.92,-1.65):-1.65+(f.y-restY)/170;
        fg.position.set(T.MathUtils.clamp(x,-4.78+w/2,4.78-w/2),.04,depth);
        const contact=mesh(new T.PlaneGeometry(w+.3,1),contactMat,fg,0,-.013,0);
        contact.rotation.x=-Math.PI/2;contact.castShadow=false;
      }
      if(f.kind==='notes'){
        // The saved horizontal coordinate runs along the depth of the right wall.
        const depth=T.MathUtils.mapLinear(f.x,20,1004-f.width,-2.22+w/2,3.18-w/2);
        fg.position.set(4.92,T.MathUtils.mapLinear(f.y,40,410,3.52,2.15),depth);
        fg.rotation.y=-Math.PI/2;
      }
      if(f.kind==='books'){
        fg.position.x=T.MathUtils.clamp(x-.32,-4.75+w*.38,4.75-w*.38);
        fg.scale.x=.76;
        box(fg,w,2.85,.09,finishes.shelfBack,0,1.61,-.25);
        for(const sx of [-w/2,w/2])box(fg,.07,2.85,.52,wood,sx,1.61,0);
        for(const y of [.2,.9,1.6,2.3,3.02])box(fg,w,.07,.54,wood,0,y,0);
        for(const sx of [-w/2+.13,w/2-.13])for(const z of [-.17,.17])box(fg,.06,.2,.06,wood,sx,.1,z);
        if(w>1.5){
          const stoneware=material('#d3c9b6',{roughness:.7});
          const vaseProfile=[[0,0],[.085,0],[.12,.05],[.13,.15],[.08,.24],[.055,.30],[.049,.30],[.048,.25],[.07,.22]];
          mesh(new T.LatheGeometry(vaseProfile.map(([r,y])=>new T.Vector2(r,y)),28),stoneware,fg,w/2-.26,1.635,.03);
          const bowl=new T.LatheGeometry([[.002,0],[.075,.008],[.12,.07],[.115,.076],[.066,.02],[.002,.018]].map(([r,y])=>new T.Vector2(r,y)),28);
          mesh(bowl,stoneware,fg,w/2-.27,2.335,.02);
        }
        f.items.slice(0,8).forEach((id,i)=>{
          const item=items.get(id)||{title:'收藏暂不可用'},bw=Math.min(.19,(w-.24)/2);
          const h=.52+i%3*.045,bx=-w/2+.2+(i%2)*(bw+.025),by=2.335-Math.floor(i/2)*.7+h/2;
          tagged(box(fg,bw,h,.32,paper,bx,by,.03),id);
          plane(fg,bw,h,label(item.title,item.spineColor||'#b4a18a',true),bx,by,.196,id);
        });
      }else if(f.kind==='music'){
        box(fg,w,.52,.54,wood,0,.55,0);for(const sx of [-w/2+.12,w/2-.12])box(fg,.05,.3,.4,wood,sx,.15,0);box(fg,.02,.42,.015,darkWood,0,.55,.278);for(const sx of [-w/4,w/4])box(fg,.12,.018,.035,brass,sx,.63,.3);
        if(!f.items.length){
          const vinyl=material('#242824',{roughness:.34});
          const size=Math.min(.41,w/4);
          for(const [i,tone] of ['#b67654','#688579','#c7ac75'].entries()){
            const x=(i-1)*size*1.12, y=.81+size/2;
            const sleeve=box(fg,size*.84,size,.032,material(tone),x-size*.08,y,.04);
            const disc=mesh(new T.CircleGeometry(size*.47,40),vinyl,fg,x+size*.13,y,.02);
            const centre=mesh(new T.CircleGeometry(size*.12,24),paper,fg,x+size*.13,y,.024);
            for(const face of [sleeve,disc,centre])face.userData.recordSample=true;
          }
        }
        f.items.slice(0,4).forEach((id,i)=>{const item=items.get(id)||{title:'收藏暂不可用'},s=Math.min(.36,(w-.15)/4),bx=-w/2+.08+s/2+i*(w-.16)/4;tagged(box(fg,s,s,.035,paper,bx,.81+s/2,0),id);plane(fg,s,s,cover(item),bx,.81+s/2,.02,id);});
      }else if(f.kind==='notes'){
        // The wall is local z=0. The insert and the cards share one face
        // inside the rim so perspective cannot displace the edges.
        const height=1, rim=.026, margin=.063, gap=.058;
        const cardW=(w-2*margin-gap)/2, cardH=(height-2*margin-gap)/2;
        box(fg,w,height,.018,wood,0,-.45,.009);
        for(const y of [.05-rim/2,-.95+rim/2])box(fg,w,rim,.008,wood,0,y,.022);
        for(const x of [-(w-rim)/2,(w-rim)/2])box(fg,rim,height-2*rim,.008,wood,x,-.45,.022);
        const insert=new T.Shape();
        const left=-w/2+rim,right=w/2-rim,top=.05-rim,bottom=-.95+rim;
        insert.moveTo(left,bottom);insert.lineTo(left,top);insert.lineTo(right,top);insert.lineTo(right,bottom);insert.closePath();
        f.items.slice(0,4).forEach((id,i)=>{
          const x=-w/2+margin+(i%2)*(cardW+gap),y=.05-margin-Math.floor(i/2)*(cardH+gap);
          const cutout=new T.Path();
          cutout.moveTo(x,y);cutout.lineTo(x,y-cardH);cutout.lineTo(x+cardW,y-cardH);cutout.lineTo(x+cardW,y);cutout.closePath();
          insert.holes.push(cutout);
          const title=items.get(id)?.title||'收藏暂不可用';
          const card=plane(fg,cardW,cardH,label(title,'#f0e7d2'),x+cardW/2,y-cardH/2,.022,id);
          card.castShadow=false;
        });
        const fabric=mesh(new T.ShapeGeometry(insert),linen,fg,0,0,.022);
        fabric.castShadow=false;
      }else{
        const margin=.065,gap=.048,border=.024,slot=(w-2*margin-2*gap)/3;
        const imageW=slot-2*border,imageH=imageW*1.45;
        // The frame backs sit directly on the plaster. Its face is 2 cm deep.
        fg.position.z=-2.32;
        fg.position.y=Math.max(fg.position.y,1.16+imageH+2*border);
        if(!f.items.length){const target=plane(fg,w,imageH,new T.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}),0,-imageH/2,.021);assets.add(target.material);dynamicMaterials.add(target.material);target.castShadow=false;target.receiveShadow=false;target.userData.editorOnly=true;}
        f.items.slice(0,3).forEach((id,i)=>{
          const item=items.get(id)||{title:'收藏暂不可用'};
          const bx=-w/2+margin+slot/2+i*(slot+gap),by=-border-imageH/2;
          tagged(box(fg,slot,imageH+2*border,.02,wood,bx,by,.01),id);
          const poster=plane(fg,imageW,imageH,cover(item),bx,by,.0205,id);
          poster.castShadow=false;
        });
      }
    }
    building=false;renderer.shadowMap.needsUpdate=true;world.updateMatrixWorld(true);selectionOutline();revision++;draw();
  }
  let drawCount=0;function draw(){if(!disposed&&finishes.ready()&&models.ready()&&surfaces.ready()){renderer.render(world,camera);drawCount++;}}
  let interactive=false,navigationMode='orbit';
  function navigation(){
    const portrait=innerHeight>innerWidth&&container.clientWidth<700;
    const next=portrait?'pan':'orbit';
    if(next!==navigationMode){navigationMode=next;resetRoomCamera(camera,controls);}
    controls.userData={portrait};controls.enablePan=portrait&&!editor.enabled;controls.enableRotate=!portrait&&!editor.enabled;
    controls.mouseButtons.LEFT=portrait?T.MOUSE.PAN:T.MOUSE.ROTATE;controls.touches.ONE=portrait?T.TOUCH.PAN:T.TOUCH.ROTATE;
    canvas.dataset.navigation=next;
    const hint=container.closest('.room-viewport')?.querySelector('[data-room-navigation]');
    const text=editor.enabled?'拖动家具摆放 · 金色可放置，红色有重叠':portrait?'左右滑动浏览 · 双指缩放':'拖动轻转视角 · 滚轮或双指缩放';
    if(hint)hint.textContent=text;canvas.setAttribute('aria-label','三维房间，'+text);
  }
  function resize(){
    const w=container.clientWidth;
    if(disposed||!w)return;
    navigation();
    const viewportHeight=container.closest('.room-immersive')?container.clientHeight:660;
    const portrait=navigationMode==='pan',shortLandscape=innerWidth>innerHeight&&innerHeight<550;
    const h=container.closest('.room-immersive')?Math.max(180,viewportHeight):portrait?Math.min(540,Math.max(380,innerHeight*.54)):shortLandscape?Math.max(220,innerHeight-150):Math.min(viewportHeight,Math.max(330,Math.round(w/overviewAspect)));
    const wanted=interactive?Math.min(1.25,devicePixelRatio):Math.max(1.25,Math.min(2.5,devicePixelRatio));
    const ratio=Math.min(wanted,Math.sqrt(4_000_000/(w*h)),renderer.capabilities.maxTextureSize/Math.max(w,h));
    if(canvas.width!==Math.floor(w*ratio)||canvas.height!==Math.floor(h*ratio)||renderer.getPixelRatio()!==ratio){
      renderer.setDrawingBufferSize(w,h,ratio);
    }
    fitRoomCamera(camera,w/h);
    constrainRoomPan(camera,controls);
    draw();
  }
  const observer=new ResizeObserver(resize);observer.observe(container);window.addEventListener('resize',resize);controls.addEventListener('change',()=>{constrainRoomPan(camera,controls);draw();});
  let densityQuery;
  function watchDensity(){
    densityQuery=matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
    densityQuery.addEventListener('change',densityChanged,{once:true});
  }
  function densityChanged(){if(!disposed){resize();watchDensity();}}
  watchDensity();
  function measuredBounds(){
    world.updateMatrixWorld(true);const result={};
    for(const [id,group] of [...furnitureGroups,...obstacleGroups]){
      const bounds=new T.Box3();
      group.traverse(o=>{if(o.isMesh&&o.material!==contactMat){o.geometry.computeBoundingBox();bounds.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));}});
      if(!bounds.isEmpty())result[id]={min:bounds.min.toArray(),max:bounds.max.toArray()};
    }
    return result;
  }
  function checkPlacement(id,patch){return placementProblem(latest[0],id,patch,dragging?.bounds||measuredBounds());}
  const ray=new T.Raycaster();let down=null;const pointers=new Set();let multitouch=false;
  function endInteraction(){if(interactive){interactive=false;resize();}}
  function aim(event){const r=canvas.getBoundingClientRect();ray.setFromCamera(new T.Vector2((event.clientX-r.left)/r.width*2-1,-(event.clientY-r.top)/r.height*2+1),camera);}
  function hit(event){
    aim(event);
    const intersection=ray.intersectObjects(sceneGroup?.children||[],true).find(h=>editor.enabled||!h.object.userData.editorOnly),object=intersection?.object;
    let parent=object;while(parent&&!parent.userData.furnitureId)parent=parent.parent;
    return {data:object?.userData,furniture:parent?.userData.furnitureId,point:intersection?.point};
  }
  const snap=(n,min,max)=>T.MathUtils.clamp(Math.round(n/5)*5,min,max);
  function draggedPosition(event){
    aim(event);const point=ray.ray.intersectPlane(dragging.plane,new T.Vector3());if(!point)return null;
    const delta=point.sub(dragging.anchor),f=dragging.original;
    if(dragging.fixture)return {x:Math.round(T.MathUtils.clamp(f.x+delta.x,-4.8,4.8)*20)/20,z:Math.round(T.MathUtils.clamp(f.z+delta.z,-2.4,3.3)*20)/20};
    let x=f.x,y=f.y;
    if(f.kind==='notes'){x+=delta.z/(5.4-f.width/100)*(984-f.width);y-=delta.y/1.37*370;}
    else {x+=delta.x*100;if(['books','music'].includes(f.kind)){const z=dragging.position.z+delta.z,rest=f.kind==='books'?273:365;y=z< -1.65?40+(z+1.92)/.27*(rest-40):rest+(z+1.65)*170;}else y-=delta.y*120;}
    return {x:snap(x,20,1004-f.width),y:snap(y,40,f.kind==='books'?330:410)};
  }
  function previewPosition(value){
    const {original:f,group,position}=dragging;
    group.position.copy(position);
    if(dragging.fixture){const d=roomFixtures[dragging.fixture];group.position.x=value.x-d.x;group.position.z=value.z-d.z;}
    else if(f.kind==='notes'){group.position.z+=(value.x-f.x)/(984-f.width)*(5.4-f.width/100);group.position.y-=(value.y-f.y)/370*1.37;}
    else {
      const w=f.width/100,x=(value.x+f.width/2)/100-5.12;
      group.position.x=f.kind==='books'?T.MathUtils.clamp(x-.32,-4.75+w*.38,4.75-w*.38):f.kind==='music'?T.MathUtils.clamp(x,-4.78+w/2,4.78-w/2):x;
      if(['books','music'].includes(f.kind)){const rest=f.kind==='books'?273:365;group.position.z=value.y<rest?T.MathUtils.mapLinear(value.y,40,rest,-1.92,-1.65):-1.65+(value.y-rest)/170;}
      else {const imageH=((w-.13-.096)/3-.048)*1.45;group.position.y=Math.max((510-value.y)/120,1.16+imageH+.048);}
    }
    world.updateMatrixWorld(true);outline?.update();outline?.material.color.set(dragging.problem?0xdf624b:0xe8bd77);renderer.shadowMap.needsUpdate=true;draw();
  }
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;pointers.add(e.pointerId);if(pointers.size>1){multitouch=true;if(dragging)finishPointer(e,true);return;}if(pointers.size===1)multitouch=false;down=[e.clientX,e.clientY];
    if(!editor.enabled)return;
    const target=hit(e),key=fixtureKey(target.furniture),f=key?{id:target.furniture,...fixturePosition(latest[0],key)}:latest?.[0].furniture.find(f=>f.id===target.furniture);
    if(!f)return;
    const group=furnitureGroups.get(f.id),normal=key?new T.Vector3(0,1,0):f.kind==='notes'?new T.Vector3(1,0,0):['books','music'].includes(f.kind)?new T.Vector3(0,1,0):new T.Vector3(0,0,1);
    const plane=new T.Plane().setFromNormalAndCoplanarPoint(normal,target.point),anchor=ray.ray.intersectPlane(plane,new T.Vector3());
    if(!anchor)return;
    const previousSelection=editor.selected;editor.selected=f.id;selectionOutline();draw();
    dragging={id:f.id,fixture:key,bounds:measuredBounds(),previousSelection,group,original:{...f},position:group.position.clone(),plane,anchor,value:null};
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove',e=>{
    if(down&&Math.hypot(e.clientX-down[0],e.clientY-down[1])>4){
      if(!interactive){interactive=true;resize();}
      if(dragging){dragging.value=draggedPosition(e);if(dragging.value){dragging.problem=checkPlacement(dragging.id,dragging.value);previewPosition(dragging.value);}}
    }
    if(!down){const target=hit(e);canvas.style.cursor=editor.enabled?(target.furniture?'move':'default'):target.data?.itemId||target.data?.recordSample?'pointer':'grab';}
  });
  function finishPointer(e,cancel=false){
    const pending=dragging;dragging=null;
    const click=!multitouch&&down&&Math.hypot(e.clientX-down[0],e.clientY-down[1])<5;down=null;endInteraction();
    if(pending){
      pending.group.position.copy(pending.position);if(cancel)editor.selected=pending.previousSelection;build(...latest);
      if(!cancel){if(pending.problem){onSelect(pending.id);onWarning(pending.problem+'，已保留原位置');}else if(pending.value)onMove(pending.id,pending.value);else onSelect(pending.id);}
    }else if(click&&!cancel&&!editor.enabled){const target=hit(e).data;if(target?.recordSample)onRecordSample();else if(target?.itemId)onOpen(target.itemId);}
  }
  canvas.addEventListener('pointerup',e=>{pointers.delete(e.pointerId);finishPointer(e,multitouch);if(!pointers.size)multitouch=false;});
  canvas.addEventListener('pointercancel',e=>{pointers.delete(e.pointerId);finishPointer(e,true);});
  canvas.addEventListener('lostpointercapture',e=>{if(dragging)finishPointer(e,true);else endInteraction();});
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();if(!disposed)onFailure('图形上下文已丢失，已切换为二维视图');});
  return {
    update(data,items,resourceList=[]){const key=JSON.stringify([data,resourceList,[...items].filter(([id])=>data.furniture.some(f=>f.items.includes(id))).map(([id,i])=>[id,i.title,i.cover,i.spineColor])]);if(key!==signature){signature=key;build(data,items,resourceList);}resize();},
    checkPlacement,
    placementBounds:measuredBounds,
    setEditor(options){editor={...editor,...options};navigation();selectionOutline();draw();},
    resize,
    reset(){resetRoomCamera(camera,controls);draw();},
    async export(){if(!finishes.ready()||!models.ready()||!surfaces.ready())throw new Error('房间资源仍在加载，请稍后导出');if(outline)outline.visible=false;draw();try{renderer.setDrawingBufferSize(2048,1440,1);fitRoomCamera(camera,2048/1440);draw();return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('无法导出三维画像')),'image/png'));}finally{if(outline)outline.visible=true;resize();}},
    dispose(){editor.enabled=false;selectionOutline();disposed=true;densityQuery.removeEventListener('change',densityChanged);window.removeEventListener('resize',resize);observer.disconnect();controls.dispose();if(sceneGroup)disposeGroup(sceneGroup);assets.forEach(a=>a.dispose());env.dispose();renderer.dispose();renderer.forceContextLoss();},
    // Deterministic projected targets for browser interaction tests, also useful to future overlays.
    stats(){return {projection:camera.type,frontal:!controls.enableRotate,navigation:navigationMode,azimuth:controls.getAzimuthalAngle(),polar:controls.getPolarAngle(),cameraPosition:camera.position.toArray(),target:controls.target.toArray(),modelsLoaded:models.loaded(),texturedModelMaterials:models.texturedMaterials(),modelsReady:models.ready(),surfacesReady:surfaces.ready(),materialsReady:finishes.ready(),materialMapsLoaded:finishes.loaded(),drawCount,geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures,triangles:renderer.info.render.triangles,drawCalls:renderer.info.render.calls,revision};},
    furnitureTargets(){return [...furnitureGroups].map(([id,g])=>{const p=new T.Box3().setFromObject(g).getCenter(new T.Vector3()).project(camera);return {id,x:(p.x+1)*canvas.clientWidth/2,y:(1-p.y)*canvas.clientHeight/2};});},
    targets(){const out=[];world.updateMatrixWorld(true);sceneGroup?.traverse(o=>{if(o.userData.itemId){const p=o.getWorldPosition(new T.Vector3()).project(camera);out.push({id:o.userData.itemId,x:(p.x+1)*canvas.clientWidth/2,y:(1-p.y)*canvas.clientHeight/2});}});return out;}
  };
}
