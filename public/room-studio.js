import { roomFixtures, fixtureKey, fixturePosition, placementProblem } from './room-placement.js';
import { roomMarkup } from './room-ui.js';
import { arrangeRoom, roomCandidates, roomCapacity } from './room-collection.js';
import { roomSvg, furnitureKinds, coverTone } from './room-scene.js';
import { escapeHtml as esc } from './document-format.js';
function sameScene(a,b){
  const ordered=value=>Array.isArray(value)?value.map(ordered):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,ordered(value[key])])):value;
  return JSON.stringify(ordered(a))===JSON.stringify(ordered(b));
}
export async function mountRoom(root,{items,request,onOpen,notify,startup=false,onStartup=()=>{},musicState="missing"}) {
  let saved=await request('/api/room'), scene=structuredClone(saved.scene),selected=scene.furniture[0]?.id,editing=false,dirty=false,busy=false;
  if(!root.isConnected)return;
  let assets=(await request('/api/room-assets')).assets,resourcesOpen=false,immersive=false;
  let editBaseline=null;
  function beginEdit(){if(!editBaseline)editBaseline=structuredClone(scene);editing=true;resourcesOpen=false;}
  function editorOptions(){return {enabled:editing,selected};}
  function attemptPlacement(id,patch){
    if(busy)return false;
    const problem=view3d?view3d.checkPlacement(id,patch):placementProblem(scene,id,patch);
    if(problem){status(problem+'，已保留原位置');return false;}
    const key=fixtureKey(id),f=scene.furniture.find(f=>f.id===id),d=scene.decor?.find(d=>'decor-'+d.id===id);
    if(key){scene.fixtures??={};scene.fixtures[key]={...fixturePosition(scene,key),...patch};}
    else if(f||d)Object.assign(f||d,patch);else return false;
    return true;
  }
  function moveFurniture(id,position){if(busy)return;const f=scene.furniture.find(f=>f.id===id);if(!f&&!fixtureKey(id))return;beginEdit();if(!attemptPlacement(id,position))return;if(selected!==id){Object.assign(filters,{kind:f?.kind||'',status:'',tag:'',query:''});pickerLimit=30;}selected=id;mark();render();}
  let message='',autoPanel=false,autoUndo=null,closeup=false,pickerLimit=30;
  const filters={kind:scene.furniture[0]?.kind||'',status:'',tag:'',query:'',order:'living'};
  const autoFilters={order:'living',status:'',tag:''};
  const tags=[...new Set(items.flatMap(item=>item.tags||[]))].sort((a,b)=>a.localeCompare(b));
  const count=s=>new Set(s.furniture.flatMap(f=>f.items)).size;
  if(saved.revision===0) {
    const proposal=arrangeRoom(items,{base:scene});
    if(count(proposal)) {
      scene=proposal;
      try {saved=await request('/api/room','PUT',{revision:0,scene});message='已根据你的收藏布置好房间，随时可以精修。';}
      catch(error) { const latest=await request('/api/room');if(latest.revision>0){saved=latest;scene=structuredClone(latest.scene);}else{dirty=true;message='自动布置已生成，尚未保存。'+error.message;} }
    } else message='还没有可陈列的收藏，先添几件喜欢的事物。';
    selected=scene.furniture[0]?.id;
  }
  if(!root.isConnected)return;
  const index=new Map(items.map(item=>[item.id,{...item}])), tones=new Map();
  async function sampleCover(cover) {
    try {
      const url=new URL(cover,location.origin);if(url.origin!==location.origin)return '#b4a18a';
      const response=await fetch(url,{signal:AbortSignal.timeout(8000)});if(!response.ok)throw new Error();
      const blob=await response.blob();if(blob.size>10000000||!['image/png','image/jpeg','image/webp'].includes(blob.type))throw new Error();
      const bitmap=await createImageBitmap(blob);try{const canvas=document.createElement('canvas');canvas.width=32;canvas.height=32;const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(bitmap,0,0,32,32);return coverTone(ctx.getImageData(0,0,32,32).data);}finally{bitmap.close();}
    }catch{return '#b4a18a';}
  }
  async function prepareSpines(snapshot=scene) {
    const selectedBooks=[...new Set(snapshot.furniture.filter(f=>f.kind==='books').flatMap(f=>f.items))];
    await Promise.all(Array.from({length:Math.min(4,selectedBooks.length)},async()=>{while(selectedBooks.length){const item=index.get(selectedBooks.shift());if(!item?.cover||item.spineColor)continue;if(!tones.has(item.cover))tones.set(item.cover,sampleCover(item.cover));item.spineColor=await tones.get(item.cover);}}));
  }
  let view3d=null,loading3d=false,viewMode=sessionStorage.getItem('liucang-room-view')==='2d'?'2d':'3d';
  function fallback(reason){viewMode='2d';view3d?.dispose();view3d=null;message=reason||'当前设备无法运行三维，已显示二维房间';render();}
  function showRecordHint(){
    const hints={missing:'尚未安装音乐插件，可在插件中心安装后陈列自己的唱片。',disabled:'音乐插件已停用，可在插件中心重新启用。',enabled:'这是装饰唱片。打开「选择展示藏品」，即可把自己的音乐放上唱片柜。'};
    const hint=hints[musicState];
    status(hint);
    notify(hint);
  }
  function drawRoom(){const target=root.querySelector('.room-canvas');if(!target)return;
    if(viewMode==='2d'){target.classList.remove('is-3d');target.innerHTML=roomSvg(scene,index,{selected:editing?selected:''});return;}
    target.classList.add('is-3d');if(view3d){view3d.update(scene,index,assets);view3d.setEditor(editorOptions());return;}
    if(loading3d)return;loading3d=true;target.textContent='正在搭建你的三维房间…';
    import('./room-three.js').then(({createRoom3D})=>{if(!root.isConnected||viewMode!=='3d')return;view3d=createRoom3D(root.querySelector('.room-canvas'),{onOpen:id=>index.has(id)?onOpen(id):notify('原收藏暂不可用'),onRecordSample:showRecordHint,onSelect:id=>selectFurniture(id,false),onMove:moveFurniture,onFailure:fallback,onWarning:text=>{if(root.isConnected)status(text);}});root.room3DTargets=()=>view3d?.targets()||[];root.roomFurnitureTargets=()=>view3d?.furnitureTargets()||[];root.roomPlacementBounds=()=>view3d?.placementBounds();root.room3DStats=()=>view3d?.stats()||null;view3d.update(scene,index,assets);view3d.setEditor(editorOptions());}).catch(error=>{console.warn('Room 3D unavailable:',error.message);if(root.isConnected)fallback();}).finally(()=>{loading3d=false;});
  }
  let painting=false;
  function paintScene(){drawRoom();if(!painting){painting=true;prepareSpines().finally(()=>{painting=false;if(root.isConnected){drawRoom();if(scene.furniture.filter(f=>f.kind==='books').some(f=>f.items.some(id=>index.get(id)?.cover&&!index.get(id)?.spineColor)))paintScene();}});}}
  function status(text){root.querySelector('[data-room-status]').textContent=text;}
  function mark(){dirty=true;message='';autoUndo=null;root.querySelector('.room-undo')?.remove();status('有新的布置尚未保存');paintScene();const heading=root.querySelector('.room-heading h1');if(heading)heading.textContent=scene.title;}
  function render(){
    const oldCanvas=view3d?root.querySelector('.room-canvas'):null;oldCanvas?.remove();
    root.innerHTML=roomMarkup({viewMode,scene,index,editing,selected,dirty,message,tags,filters,autoFilters,autoPanel,canUndo:Boolean(autoUndo),closeup,resourcesOpen,assets,startup});
    if(oldCanvas){root.querySelector('.room-canvas').replaceWith(oldCanvas);}
    paintScene();picker();autoCount();syncFullscreen();
  }
  const inertNodes=new Map();
  function restoreOutsideFocus(){for(const [node,value] of inertNodes)node.inert=value;inertNodes.clear();}
  function syncFullscreen(){if(immersive){for(const node of document.querySelectorAll('.app-masthead,#sidebar,.breadcrumbs')){if(!inertNodes.has(node))inertNodes.set(node,node.inert);node.inert=true;}}else restoreOutsideFocus();root.classList.toggle('room-immersive',immersive);document.body.classList.toggle('room-is-fullscreen',immersive);const button=root.querySelector('[data-room-action="fullscreen"]');if(button){button.textContent=immersive?'退出全屏':'全屏浏览';button.setAttribute('aria-pressed',String(immersive));}requestAnimationFrame(()=>view3d?.resize());}
  async function toggleFullscreen(){if(immersive){immersive=false;syncFullscreen();if(document.fullscreenElement)await document.exitFullscreen();}else{immersive=true;syncFullscreen();try{if(!document.documentElement.requestFullscreen)throw new Error('unavailable');await document.documentElement.requestFullscreen();}catch{status('已进入沉浸视图；此浏览器暂不允许系统全屏');}}}
  function fullscreenChange(){if(!document.fullscreenElement&&immersive){immersive=false;syncFullscreen();}}
  function escapeFullscreen(e){if(e.key==='Escape'&&immersive&&!document.querySelector('dialog[open]')){immersive=false;syncFullscreen();if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});}}
  document.addEventListener('fullscreenchange',fullscreenChange);document.addEventListener('keydown',escapeFullscreen);
  async function uploadResource(file){if(!file)return;busy=true;status('正在检查与导入资源…');try{
    const model=/\.glb$/i.test(file.name);if(file.size>(model?12000000:6000000))throw new Error(model?'模型需小于 12 MB':'图片需小于 6 MB');
    if(!model){if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw new Error('请选择 PNG、JPG、WebP 或静态 GLB');const bitmap=await createImageBitmap(file);const size=Math.max(bitmap.width,bitmap.height);bitmap.close();if(size>4096)throw new Error('图片最长边不能超过 4096 像素，请缩小后导入');}
    const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});
    await request('/api/room-assets','POST',{name:file.name,kind:model?'model':'image',data:model?data.split(',')[1]:data});assets=(await request('/api/room-assets')).assets;message='资源已导入，请选择用途，再保存布置。';resourcesOpen=true;render();
  }catch(e){status(e.message);notify(e.message,true);}finally{busy=false;}}
  root.addEventListener('change',async event=>{const t=event.target;try{
    if(t.matches('[data-room-startup]')){onStartup(t.checked);startup=t.checked;return;}
    if(t.matches('[data-room-upload]'))return await uploadResource(t.files?.[0]);
    if(t.dataset.roomResource){scene.appearance??={version:1};scene.appearance[t.dataset.roomResource]=t.value;mark();}
    if(t.matches('[data-room-add-model]')&&t.value){scene.decor??=[];if(scene.decor.length>=8)throw new Error('最多添加 8 件自定义家具');scene.decor.push({id:crypto.randomUUID(),asset:t.value,x:2.5,z:.5,width:1,rotation:0});mark();render();}
  }catch(e){notify(e.message,true);}});
  root.addEventListener('input',event=>{const t=event.target;if(t.dataset.roomNumber){scene.appearance??={version:1};scene.appearance[t.dataset.roomNumber]=Number(t.value);mark();}if(t.dataset.roomDecor){const d=scene.decor?.find(d=>d.id===t.dataset.roomDecor);if(d){const field=t.dataset.roomDecorField;if(attemptPlacement('decor-'+d.id,{[field]:Number(t.value)}))mark();else t.value=d[field];}}});
  root.addEventListener('click',async event=>{const t=event.target.closest('[data-room-asset-delete],[data-room-decor-remove]');if(!t||busy)return;try{if(t.dataset.roomDecorRemove){scene.decor=scene.decor.filter(d=>d.id!==t.dataset.roomDecorRemove);mark();render();return;}
    if(!window.confirm('删除这项资源？使用它的位置会显示默认外观或隐藏模型，收藏与布置位置保留。'))return;
    await request('/api/room-assets/'+t.dataset.roomAssetDelete,'DELETE');assets=(await request('/api/room-assets')).assets;view3d?.dispose();view3d=null;render();
  }catch(e){notify(e.message,true);}});
  function autoCount(){const target=root.querySelector('[data-auto-count]');if(target){const proposal=arrangeRoom(items,autoFilters);target.textContent=`将陈列 ${count(proposal)} 件 · `+proposal.furniture.map(f=>`${furnitureKinds[f.kind]} ${f.items.length}`).join(' / ');}}
  function selectFurniture(id,focus=true){
    if(busy)return;
    const furniture=scene.furniture.find(entry=>entry.id===id);
    if(!furniture&&!fixtureKey(id))return;
    selected=id;beginEdit();
    Object.assign(filters,{kind:furniture?.kind||'',status:'',tag:'',query:''});
    pickerLimit=30;render();
    if(focus){root.querySelector('.room-inspector')?.scrollIntoView({block:'nearest'});root.querySelector('[data-room-select]')?.focus({preventScroll:true});}
  }
  function picker(){
    const target=root.querySelector('.room-picker'),f=scene.furniture.find(f=>f.id===selected);if(!target||!f)return;
    const matches=roomCandidates(items,filters).filter(item=>!f.items.includes(item.id));
    target.innerHTML=matches.slice(0,pickerLimit).map(item=>`<button type="button" data-room-pick="${esc(item.id)}" ${f.items.length>=roomCapacity(f.kind)?'disabled':''}>${item.cover?`<img src="${esc(item.cover)}" alt="" loading="lazy">`:'<span class="room-mini-cover">藏</span>'}<span>${esc(item.title)}<small>${esc(item.category)}${item.status==='active'?' · 进行中':''}</small></span><b aria-hidden="true">＋</b></button>`).join('')||'<p class="room-empty">没有匹配的藏品，试试其他筛选条件。</p>';
    root.querySelector('[data-picker-summary]').textContent=`${matches.length} 件符合条件${f.items.length>=roomCapacity(f.kind)?' · 此家具已满':''}`;
    root.querySelector('[data-room-action="more"]').hidden=matches.length<=pickerLimit;
  }
  async function save(){if(busy)return;busy=true;status('正在保存…');try{saved=await request('/api/room','PUT',{revision:saved.revision,scene});dirty=!sameScene(saved.scene,scene);if(!dirty){if(editBaseline)editBaseline=structuredClone(scene);autoUndo=null;message='';root.querySelector('.room-undo')?.remove();}status(dirty?'上次布置已保存，还有新的调整未保存':'布置已保存 · 仅自己可见');notify('房间已保存');}finally{busy=false;}}
  async function exportRoom(){
    if(busy)return;busy=true;const exportScene=structuredClone(scene);status('正在绘制房间画像…');
    try{
      await prepareSpines(exportScene);
      if(viewMode==='3d'&&view3d){view3d.update(exportScene,index,assets);const blob=await view3d.export(),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='留藏-我的三维房间.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);status('三维画像已导出'+(dirty?' · 布置尚未保存':''));return;}
      const exportItems=new Map();let missing=0;
      for(const id of new Set(exportScene.furniture.flatMap(f=>f.items))){const item=index.get(id);if(!item)continue;let cover='';if(item.cover){try{const url=new URL(item.cover,location.origin);if(url.origin!==location.origin)throw new Error();const response=await fetch(url,{signal:AbortSignal.timeout(10000)});if(!response.ok)throw new Error();const blob=await response.blob();if(!['image/png','image/jpeg','image/webp'].includes(blob.type)||blob.size>10000000)throw new Error();cover=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);});}catch{missing++;}}exportItems.set(id,{title:item.title,cover});}
      for(const [id,item] of exportItems)item.spineColor=index.get(id)?.spineColor;
      const svg=roomSvg(exportScene,exportItems,{exporting:true}),url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
      try{const image=new Image();image.src=url;await image.decode();const canvas=document.createElement('canvas');canvas.width=2048;canvas.height=1440;canvas.getContext('2d').drawImage(image,0,0,2048,1440);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw new Error('无法生成图片');const download=URL.createObjectURL(blob);const a=document.createElement('a');a.href=download;a.download='留藏-我的房间.png';a.click();setTimeout(()=>URL.revokeObjectURL(download),30000);}finally{URL.revokeObjectURL(url);}
      status(`画像已导出${missing?`，${missing} 张封面使用文字占位`:''}${dirty?' · 布置尚未保存':''}`);
    }finally{busy=false;}
  }
  root.addEventListener('input',event=>{const target=event.target;if(target.matches('[data-room-search]')){filters.query=target.value;pickerLimit=30;return picker();}if(target.dataset.roomField){scene[target.dataset.roomField]=target.value;mark();}if(target.dataset.fixtureField){const key=fixtureKey(selected),field=target.dataset.fixtureField;if(key){const prior=fixturePosition(scene,key);if(attemptPlacement(selected,{[field]:Number(target.value)}))mark();else target.value=prior[field];}}
    if(target.dataset.furnitureField){const f=scene.furniture.find(f=>f.id===selected);if(!f)return;const patch={[target.dataset.furnitureField]:Number(target.value)};patch.x=Math.min(patch.x??f.x,1004-(patch.width??f.width));if(attemptPlacement(selected,patch)){root.querySelector('[data-furniture-field="x"]').max=1004-f.width;root.querySelector('[data-furniture-field="x"]').value=f.x;mark();}else target.value=f[target.dataset.furnitureField];}});
  root.addEventListener('change',event=>{if(event.target.dataset.roomFilter){filters[event.target.dataset.roomFilter]=event.target.value;pickerLimit=30;picker();}if(event.target.dataset.roomAuto){autoFilters[event.target.dataset.roomAuto]=event.target.value;autoCount();}if(event.target.matches('[data-room-select]')){selectFurniture(event.target.value);}});
  root.addEventListener('keydown',event=>{if((editing||fixtureKey(event.target.closest('[data-room-furniture]')?.dataset.roomFurniture))&&['Enter',' '].includes(event.key)&&event.target.closest('[data-room-furniture]')){event.preventDefault();selectFurniture(event.target.closest('[data-room-furniture]').dataset.roomFurniture,false);return;}if(['Enter',' '].includes(event.key)&&event.target.matches('[data-room-record]')){event.preventDefault();showRecordHint();return;}if(['Enter',' '].includes(event.key)&&event.target.matches('g[data-room-item]')){event.preventDefault();if(index.has(event.target.dataset.roomItem))onOpen(event.target.dataset.roomItem);else notify('原收藏暂不可用');}});
  root.addEventListener('click',async event=>{
    if((editing||fixtureKey(event.target.closest('[data-room-furniture]')?.dataset.roomFurniture))&&event.target.closest('[data-room-furniture]')){selectFurniture(event.target.closest('[data-room-furniture]').dataset.roomFurniture,false);return;}
    if(event.target.closest('[data-room-record]')){showRecordHint();return;}
    const target=event.target.closest('[data-room-action],[data-room-curate],[data-room-add],[data-room-pick],[data-room-remove],[data-room-move],[data-room-down],[data-room-item],[data-room-theme]');if(!target)return;
    const f=scene.furniture.find(f=>f.id===selected);
    try{
      if(target.dataset.roomItem){if(index.has(target.dataset.roomItem))onOpen(target.dataset.roomItem);else notify('原收藏暂不可用');return;}
      if(busy)return;
      if(target.dataset.roomCurate){selectFurniture(target.dataset.roomCurate);return;}
      const action=target.dataset.roomAction;
      if(action==='fullscreen'){await toggleFullscreen();return;}
      if(action==='resources'){resourcesOpen=!resourcesOpen;if(resourcesOpen)editing=false;render();return;}
      if(action==='view-3d'||action==='view-2d'){viewMode=action==='view-3d'?'3d':'2d';sessionStorage.setItem('liucang-room-view',viewMode);if(viewMode==='2d'){view3d?.dispose();view3d=null;}render();return;}
      if(action==='zoom'&&view3d){view3d.reset();return;}
      if(action==='zoom'){closeup=!closeup;render();return;}
      if(action==='auto'){autoPanel=!autoPanel;render();return;}
      if(action==='auto-cancel'){autoPanel=false;render();return;}
      if(action==='auto-apply'){const proposed=arrangeRoom(items,{...autoFilters,base:scene});if(!count(proposed))throw new Error('没有符合条件的收藏，请调整筛选后再布置');autoUndo=structuredClone(scene);scene=proposed;selected=scene.furniture[0].id;filters.kind=scene.furniture[0].kind;dirty=true;message='';autoPanel=false;render();return;}
      if(action==='auto-undo'){if(autoUndo){scene=autoUndo;autoUndo=null;selected=scene.furniture[0]?.id;filters.kind=scene.furniture[0]?.kind||'';dirty=!sameScene(scene,saved.scene);render();}return;}
      if(action==='more'){pickerLimit+=30;picker();return;}
      if(target.dataset.roomTheme){scene.theme=target.dataset.roomTheme;mark();render();return;}

      if(action==='edit'){if(editing){await save();if(dirty)return;editing=false;editBaseline=null;}else beginEdit();render();return;}
      if(action==='edit-cancel'){if(editBaseline)scene=structuredClone(editBaseline);editBaseline=null;editing=false;selected=fixtureKey(selected)||scene.furniture.some(f=>f.id===selected)?selected:scene.furniture[0]?.id;dirty=!sameScene(scene,saved.scene);autoUndo=null;message='已取消本次编辑';render();return;}
      if(action?.startsWith('nudge-')){const direction=action.slice(6),key=fixtureKey(selected);
        if(key){const p=fixturePosition(scene,key);if(attemptPlacement(selected,{x:Math.round((p.x+(direction==='left'?-.05:direction==='right'?.05:0))*100)/100,z:Math.round((p.z+(direction==='up'?-.05:direction==='down'?.05:0))*100)/100})){mark();render();}}
        else if(f){const x=Math.max(20,Math.min(1004-f.width,f.x+(direction==='left'?-5:direction==='right'?5:0))),y=Math.max(40,Math.min(f.kind==='books'?330:410,f.y+(direction==='up'?-5:direction==='down'?5:0)));if(attemptPlacement(selected,{x,y})){mark();render();}}
        return;
      }
      if(action==='reset-placement'){const key=fixtureKey(selected),original=key?fixturePosition(editBaseline||scene,key):editBaseline?.furniture.find(entry=>entry.id===selected);if(original&&attemptPlacement(selected,key?original:{x:original.x,y:original.y,width:original.width})){mark();render();}return;}
      if(target.dataset.roomAction==='save')return await save();
      if(target.dataset.roomAction==='export')return await exportRoom();
      if(target.dataset.roomAction==='remove-furniture'){scene.furniture=scene.furniture.filter(entry=>entry.id!==selected);selected=scene.furniture[0]?.id;filters.kind=scene.furniture[0]?.kind||'';}
      if(target.dataset.roomAdd){if(scene.furniture.length>=12)throw new Error('最多放置 12 件家具');selected=crypto.randomUUID();scene.furniture.push({id:selected,kind:target.dataset.roomAdd,x:100,y:180,width:240,items:[]});filters.kind=target.dataset.roomAdd;}
      if(target.dataset.roomPick){const capacity=roomCapacity(f.kind);if(!index.has(target.dataset.roomPick)||f.items.includes(target.dataset.roomPick))return;if(f.items.length>=capacity)throw new Error(`这件家具最多陈列 ${capacity} 件收藏，可再添加一件家具`);f.items.push(target.dataset.roomPick);}
      if(target.dataset.roomRemove!==undefined)f.items.splice(Number(target.dataset.roomRemove),1);
      if(target.dataset.roomMove!==undefined){const i=Number(target.dataset.roomMove);if(i>0)[f.items[i-1],f.items[i]]=[f.items[i],f.items[i-1]];}
      if(target.dataset.roomDown!==undefined){const i=Number(target.dataset.roomDown);if(i<f.items.length-1)[f.items[i+1],f.items[i]]=[f.items[i],f.items[i+1]];}
      dirty=true;message='';autoUndo=null;render();
    }catch(error){status(error.message);notify(error.message,true);}
  });
  const leave=event=>{if(dirty&&root.isConnected){event.preventDefault();event.returnValue='';}};
  window.addEventListener('beforeunload',leave);
  const observer=new MutationObserver(()=>{if(!root.isConnected){view3d?.dispose();view3d=null;document.removeEventListener('fullscreenchange',fullscreenChange);document.removeEventListener('keydown',escapeFullscreen);restoreOutsideFocus();document.body.classList.remove('room-is-fullscreen');if(immersive&&document.fullscreenElement)document.exitFullscreen().catch(()=>{});window.removeEventListener('beforeunload',leave);observer.disconnect();}});observer.observe(root.parentNode,{childList:true});
  root.roomHasChanges=()=>dirty;
  render();
}
