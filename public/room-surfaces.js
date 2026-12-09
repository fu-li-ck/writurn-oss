// Appearance adapters own textures; scene content only holds account-owned resource IDs.
export function createRoomSurfaces(T,{anisotropy,own,repaint,isDisposed,onWarning}){
  const cache=new Map();let pending=0;
  function load(url,color=true,slot='background'){const key=url+':'+color+':'+slot;if(cache.has(key))return cache.get(key);cache.set(key,null);pending++;
    new T.TextureLoader().load(url,t=>{pending--;if(isDisposed()){t.dispose();return;}if(t.image.width>4096||t.image.height>4096){t.dispose();onWarning?.('图片超过 4096 像素，已保留默认材质');repaint();return;}
      t.colorSpace=color?T.SRGBColorSpace:T.NoColorSpace;t.anisotropy=anisotropy;own(t);cache.set(key,t);repaint();
    },undefined,()=>{pending--;if(!isDisposed()){onWarning?.('部分房间资源无法读取，已使用默认外观');repaint();}});return null;
  }
  // Generate a seamless linen repeat. The same yarn crossings drive colour and relief.
  const size=512;
  function wallpaperTexture(pixels,color){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
    canvas.getContext('2d').putImageData(pixels,0,0);
    const t=new T.CanvasTexture(canvas);t.colorSpace=color?T.SRGBColorSpace:T.NoColorSpace;
    t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(4,2);t.anisotropy=anisotropy;own(t);
    return t;
  }
  const pigment=new ImageData(size,size),heightMap=new ImageData(size,size);
  let seed=47;
  const yarnTone=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296-.5;};
  const warp=Array.from({length:size/4},yarnTone),weft=Array.from({length:size/4},yarnTone);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const column=x>>2,row=y>>2,over=(column+row)%2===0;
    const ridge=over?Math.sin((x%4+.5)*Math.PI/4):Math.sin((y%4+.5)*Math.PI/4);
    const fibre=3*(ridge-.65)+2*(warp[column]+weft[row])+yarnTone();
    const stripe=x%64;
    const ink=stripe===24||stripe===25?2:stripe===30?1:0;
    const i=(y*size+x)*4;
    pigment.data[i]=212+fibre-ink;pigment.data[i+1]=212+fibre-ink;pigment.data[i+2]=198+fibre-ink;pigment.data[i+3]=255;
    heightMap.data[i]=heightMap.data[i+1]=heightMap.data[i+2]=104+42*ridge+3*fibre;
    heightMap.data[i+3]=255;
  }
  const wallpaper=wallpaperTexture(pigment,true),relief=wallpaperTexture(heightMap,false);
  const corners=document.createElement('canvas');corners.width=corners.height=128;
  const ac=corners.getContext('2d'),ao=ac.createImageData(128,128);
  for(let y=0;y<128;y++)for(let x=0;x<128;x++){
    const edge=Math.min(x,127-x)/128,vertical=Math.min(y,127-y)/128;
    const shade=1-.24*Math.exp(-edge/.065)-.16*Math.exp(-vertical/.05);
    const i=4*(y*128+x);ao.data[i]=ao.data[i+1]=ao.data[i+2]=255*shade;ao.data[i+3]=255;
  }
  ac.putImageData(ao,0,0);
  const wallAO=new T.CanvasTexture(corners);wallAO.channel=1;own(wallAO);
  const wall=new T.MeshStandardMaterial({color:'#ffffff',map:wallpaper,aoMap:wallAO,bumpScale:.002,roughness:.98});own(wall);
  const floor=new T.MeshStandardMaterial({color:'#ffffff',roughness:.65});own(floor);
  const windowMat=new T.MeshBasicMaterial({color:'#ffffff',toneMapped:false});own(windowMat);
  const forestURL='/assets/room/forest.png';load(forestURL);
  return {wall,floor,windowMat,ready:()=>pending===0,
    configure(a={},assets=[],base,night=false){const ids=new Map(assets.map(a=>[a.id,a]));
      const get=(id,color=true,slot)=>ids.get(id)?.kind==='image'?load(ids.get(id).url,color,slot):null;
      for(const [key,m] of [['wall',wall],['floor',floor]]){
        const fallback=key==='wall'?{map:wallpaper,normalMap:null,roughnessMap:null}:base;
        const color=get(a[key],true,key);m.map=color||fallback.map;m.normalMap=get(a[key+'Normal'],false,key+'Normal')||fallback.normalMap;m.roughnessMap=get(a[key+'Roughness'],false,key+'Roughness')||fallback.roughnessMap;
        m.bumpMap=key==='wall'&&!color&&!m.normalMap?relief:null;m.color.set(color||key==='wall'?'#ffffff':'#ffffff');
        for(const [role,id] of [['map',a[key]],['normalMap',a[key+'Normal']],['roughnessMap',a[key+'Roughness']]]){const t=m[role];if(t&&id&&t!==fallback[role]){t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(a[key+'Repeat']||2,a[key+'Repeat']||2);}}
        m.normalScale.set(.3,.3);m.needsUpdate=true;
      }
      const image=get(a.environment)||load(forestURL);windowMat.map=image;windowMat.color.set(night?'#5c6f81':'#e9eadc');windowMat.needsUpdate=true;
      return {windowMat,image,offset:a.environmentOffset??.3};
    }
  };
}
