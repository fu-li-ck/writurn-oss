// Locally bundled CC0 maps; no third-party requests during use.
export function createRoomMaterials(T, { anisotropy, own, repaint, isDisposed }) {
  const makeCanvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
  const tex=c=>{const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=anisotropy;own(t);return t;};
  const mat=(color,extra={})=>{const m=new T.MeshStandardMaterial({color,...extra});own(m);return m;};
  const c=makeCanvas(512,512),ctx=c.getContext('2d');let seed=1957;const rnd=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296);
  ctx.fillStyle='#dfd9cb';ctx.fillRect(0,0,512,512);
  for(let y=0;y<512;y+=2)for(let x=0;x<512;x+=2){const n=65+rnd()*100;ctx.fillStyle=`rgba(${n},${n-10},${n-20},.25)`;ctx.fillRect(x,y,(y%4===0)?1:2,(x%4===0)?2:1);}
  const fabric=tex(c),bump=fabric.clone();bump.colorSpace=T.NoColorSpace;own(bump);
  const ticking=makeCanvas(512,512),tc=ticking.getContext('2d');
  tc.fillStyle='#9d6756';tc.fillRect(0,0,512,512);
  tc.fillStyle='#ddc6a8';
  for(const y of [125,133,375,383])tc.fillRect(0,y,512,2);
  tc.fillStyle='rgba(234,206,179,.28)';
  for(let x=16;x<512;x+=32)for(let y=10;y<512;y+=32){
    tc.fillRect(x+(y%64<32?0:16),y,2,5);
  }
  tc.globalCompositeOperation='soft-light';tc.drawImage(c,0,0);
  tc.globalCompositeOperation='source-over';
  for(let y=0;y<512;y+=3){
    tc.fillStyle='rgba(57,35,25,.13)';tc.fillRect(0,y,512,1);
    tc.fillStyle='rgba(248,225,197,.16)';
    for(let x=y%2*3;x<512;x+=6)tc.fillRect(x,y+1,3,1);
  }
  tc.strokeStyle='rgba(95,60,44,.56)';tc.lineWidth=1.1;tc.setLineDash([3,3]);tc.strokeRect(6,6,500,500);
  const cushion=mat('#ffffff',{map:tex(ticking),bumpMap:bump,bumpScale:.0015,roughness:1});
  const rugCanvas=makeCanvas(512,512),rc=rugCanvas.getContext('2d');const stripe=['#b4a38a','#b4a38a','#b4a38a','#b4a38a','#9d8e79','#b4a38a','#b4a38a'];
  for(let y=0;y<512;y++){rc.fillStyle=stripe[Math.floor(y/48)%stripe.length];rc.fillRect(0,y,512,1);for(let x=0;x<512;x+=2){rc.fillStyle=`rgba(20,12,4,${rnd()*.12})`;rc.fillRect(x,y,1,1);}}
  rc.strokeStyle='#7f7666';rc.lineWidth=3;rc.strokeRect(26,26,460,460);rc.strokeStyle='#d4c7ae';rc.lineWidth=6;rc.strokeRect(34,34,444,444);
  rc.fillStyle='#97604d';
  for(let x=51;x<490;x+=34)for(const y of [51,461]){
    rc.beginPath();rc.moveTo(x,y-5);rc.lineTo(x+8,y);rc.lineTo(x,y+5);rc.lineTo(x-8,y);rc.closePath();rc.fill();
  }
  rc.strokeStyle='#b48667';rc.lineWidth=2;rc.strokeRect(43,43,426,426);
  const rugMap=tex(rugCanvas),rugBump=rugMap.clone();rugBump.colorSpace=T.NoColorSpace;own(rugBump);
  const panels=mat('#a9b5a7',{roughness:.73}),floor=mat('#ffffff',{roughness:.58}),oak=mat('#f1d8b5',{roughness:.52}),trim=mat('#b29b7e',{roughness:.62});
  // A second UV set locates the wall junctions independently of the repeating grain.
  const soffit=makeCanvas(512,128),sc=soffit.getContext('2d'),shadow=sc.createImageData(512,128);
  for(let y=0;y<128;y++)for(let x=0;x<512;x++){
    const roomX=((x+.5)/512-.5)*26, fromBack=(y+.5)/128*6;
    const fromSide=Math.abs(Math.abs(roomX)-4.92);
    const light=(1-.34*Math.exp(-fromSide/.25))*(1-.45*Math.exp(-fromBack/.24));
    const i=4*(y*512+x);
    shadow.data[i]=shadow.data[i+1]=shadow.data[i+2]=255*light;shadow.data[i+3]=255;
  }
  sc.putImageData(shadow,0,0);
  const ceilingAO=tex(soffit);ceilingAO.colorSpace=T.NoColorSpace;ceilingAO.channel=1;
  ceilingAO.wrapS=ceilingAO.wrapT=T.ClampToEdgeWrapping;
  const ceiling=mat('#f1e9d9',{roughness:.94,aoMap:ceilingAO});
  // Occlusion is strongest in the inner corners and under each fixed shelf.
  const recess=makeCanvas(128,256),rcx=recess.getContext('2d'),aoPixels=rcx.createImageData(128,256);
  for(let y=0;y<256;y++)for(let x=0;x<128;x++){
    const height=.185+(1-y/255)*2.85,side=Math.min(x,127-x)/127;
    let visibility=1-.32*Math.exp(-side/.055);
    for(const level of [.2,.9,1.6,2.3,3.02]){
      const offset=height-level;
      visibility*=1-.58*Math.exp(-Math.abs(offset)/(offset<0?.105:.040));
    }
    const pos=4*(128*y+x);
    aoPixels.data[pos]=aoPixels.data[pos+1]=aoPixels.data[pos+2]=255*visibility;
    aoPixels.data[pos+3]=255;
  }
  rcx.putImageData(aoPixels,0,0);
  const shelfOcclusion=tex(recess);shelfOcclusion.colorSpace=T.NoColorSpace;shelfOcclusion.channel=1;
  const shelfBack=mat('#d6c4a9',{roughness:.72,aoMap:shelfOcclusion});
  const variants=[[panels,1,1,0],[floor,2,2,0],[oak,1,6,0],[trim,1,6,0]];
  let pending=3,loaded=0;
  for(const [role,file] of [['map','diff'],['normalMap','nor_gl'],['roughnessMap','rough']])new T.TextureLoader().load('/assets/room/wood-'+file+'.jpg',base=>{
    if(isDisposed()){base.dispose();return;}
    own(base);base.colorSpace=role==='map'?T.SRGBColorSpace:T.NoColorSpace;
    // Cabinetry uses the same piece of uninterrupted grain in all three PBR
    // maps. Plank joints belong to panelling and flooring, not door rails.
    const board=makeCanvas(960,96);
    board.getContext('2d').drawImage(base.image,32,270,960,96,0,0,960,96);
    // Clean staggered oak boards share one layout across all three material maps.
    const parquet=makeCanvas(1024,1024),fc=parquet.getContext('2d');
    for(let row=0;row<8;row++)for(let col=-1;col<3;col++){
      const x=col*512+(row%2)*256,y=row*128;
      fc.drawImage(board,0,0,960,96,x,y,512,128);
      if(role==='map'){
        fc.fillStyle='rgba(211,170,116,.38)';fc.fillRect(x,y,512,128);
        fc.fillStyle='rgba(247,220,174,'+(.06+((row*7+col+10)%5)*.035)+')';
        fc.fillRect(x,y,512,128);
      }
      fc.fillStyle=role==='map'?'#78604a':role==='normalMap'?'#8080ff':'#c5c5c5';
      fc.fillRect(x,y,512,2);fc.fillRect(x,y,2,128);
      if(role==='map'){
        fc.fillStyle='rgba(255,234,190,.45)';fc.fillRect(x+2,y+2,510,1);
      }
    }
    const floorTile=tex(parquet);floorTile.colorSpace=base.colorSpace;
    const painted=makeCanvas(512,512),paint=painted.getContext('2d');
    paint.fillStyle=role==='map'?'#eeeade':role==='normalMap'?'#8080ff':'#d9d9d9';
    paint.fillRect(0,0,512,512);
    paint.globalAlpha=role==='map'?.045:.06;paint.drawImage(base.image,0,0,512,512);
    const paintTile=tex(painted);paintTile.colorSpace=base.colorSpace;
    if(role==='map'){
      // Broad whitewashed panels: a trace of the timber figure under the paint.
      const panel=makeCanvas(1024,256),pc=panel.getContext('2d');
      pc.fillStyle='#fffaf0';pc.fillRect(0,0,1024,256);
      pc.globalAlpha=.09;pc.drawImage(board,0,0,1024,256);pc.globalAlpha=1;
      pc.fillStyle='#c9c1b4';pc.fillRect(0,0,1024,1);
      pc.fillStyle='#fffaf1';pc.fillRect(0,2,1024,2);
      ceiling.map=tex(panel);ceiling.map.wrapS=T.MirroredRepeatWrapping;ceiling.needsUpdate=true;
    }
    const swatch=new T.CanvasTexture(board);swatch.colorSpace=base.colorSpace;own(swatch);
    for(const [m,x,y,angle] of variants){
      const joinery=m===oak||m===trim;
      const t=(joinery?swatch:m===floor?floorTile:paintTile).clone();
      t.wrapS=t.wrapT=joinery?T.MirroredRepeatWrapping:T.RepeatWrapping;
      t.repeat.set(x,y);t.center.set(.5,.5);t.rotation=angle;t.anisotropy=anisotropy;
      t.needsUpdate=true;own(t);m[role]=t;m.normalScale.set(.18,.18);m.needsUpdate=true;
    }
    shelfBack[role]=oak[role];shelfBack.normalScale.copy(oak.normalScale);shelfBack.needsUpdate=true;
    pending--;loaded++;if(!pending)repaint();
  },undefined,()=>{pending--;if(!pending)repaint();});
  return {panels,floor,oak,trim,ceiling,shelfBack,cushion,linen:mat('#718f94',{map:fabric,bumpMap:bump,bumpScale:.003,roughness:.96}),curtain:mat('#ece1c3',{map:fabric,bumpMap:bump,bumpScale:.007,roughness:1,side:T.DoubleSide}),rug:mat('#ffffff',{map:rugMap,bumpMap:rugBump,bumpScale:.008,roughness:1}),ready:()=>pending===0,loaded:()=>loaded};
}
