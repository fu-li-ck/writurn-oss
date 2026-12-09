import { validateScene, paint } from './presentation-scene.js';

export function mountPresentation(root, entry, {data, images={}, onOpen=()=>{}, onFailure=()=>{}, verify=async()=>{}}) {
  const frame=document.createElement('iframe'); frame.hidden=true;frame.title='交互展示计算线程';frame.sandbox='allow-scripts';frame.src='/presentation-sandbox.html';
  const canvas=root.querySelector('[data-extension-canvas]');
  const fallback=root.querySelector('[data-extension-fallback]');
  const status=root.querySelector('[data-extension-status]');
  const pause=root.querySelector('[data-extension-pause]');
  const token=crypto.randomUUID(); const motion=matchMedia('(prefers-reduced-motion: reduce)');
  let disposed=false,failed=false,busy=false,seq=0,state=null,animate=false,timer,watchdog,dispatchTimer,lastDispatch=0,paused=motion.matches,visible=true,booted=false,queued;
  const stats={frames:0,totalMs:0,maxMs:0,paused}; let started=0;
  root.presentationStats=()=>({...stats,active:!disposed&&!failed,paused:paused||document.hidden||!visible});
  const clear=()=>{clearTimeout(timer);clearTimeout(watchdog);clearTimeout(dispatchTimer);};
  const dispose=()=>{
    if(disposed)return;disposed=true;clear();removeEventListener('message',receive);document.removeEventListener('visibilitychange',resume);document.removeEventListener('presentation-surface-change',resume);motion.removeEventListener('change',reduce);
    clearInterval(verification);observer.disconnect();resize.disconnect();frame.contentWindow?.postMessage({type:'dispose'},'*');frame.remove();pause.removeEventListener('click',toggle);canvas.replaceChildren();canvas.hidden=true;fallback.hidden=false;
  };
  const fail=message=>{if(disposed||failed)return;failed=true;dispose();status.textContent=`${message} · 已恢复内置显示`;pause.hidden=true;onFailure(message);};
  const send=(event)=>{
    if(disposed||failed||!booted)return;
    if(busy){if(event.type!=='tick')queued=event;return;}
    const delay=1000/entry.fps-(performance.now()-lastDispatch);
    if(delay>0){
      if(event.type!=='tick'||!queued)queued=event;
      if(!dispatchTimer)dispatchTimer=setTimeout(()=>{dispatchTimer=undefined;const next=queued;queued=undefined;if(next)send(next);},delay);
      return;
    }
    clearTimeout(timer);
    busy=true;seq++;started=performance.now();lastDispatch=started;
    watchdog=setTimeout(()=>fail('扩展无响应'),2200);
    frame.contentWindow.postMessage({type:'event',token,seq,input:{apiVersion:1,event,state,data,viewport:{width:canvas.clientWidth,height:canvas.clientHeight},motion:!paused&&!motion.matches}},'*');
  };
  const foreground=()=>!document.hidden&&visible&&(!document.querySelector('dialog[open]')||Boolean(root.closest('dialog')));
  const schedule=()=>{clearTimeout(timer);if(animate&&!paused&&foreground())timer=setTimeout(()=>{if(foreground())send({type:'tick',dt:1/entry.fps});},1000/entry.fps);};
  const render=value=>{
    const scene=validateScene(value,(data.items||[]).map(item=>item.id));state=scene.state;animate=scene.animate;
    const ns='http://www.w3.org/2000/svg';const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox',`0 0 1000 ${scene.height}`);svg.setAttribute('role','group');svg.setAttribute('aria-label',entry.name);svg.style.background=paint(scene.background);
    for(const node of scene.nodes){
      const el=document.createElementNS(ns,node.kind==='circle'?'circle':node.kind==='line'?'line':node.kind==='image'?'image':node.kind==='text'?'text':'rect');
      const attrs={fill:paint(node.fill),stroke:paint(node.stroke),opacity:node.opacity,transform:`rotate(${node.rotate} ${node.x} ${node.y})`};
      if(node.kind==='circle')Object.assign(attrs,{cx:node.x,cy:node.y,r:node.radius});
      else Object.assign(attrs,{x:node.x,y:node.y});
      if(node.kind==='rect'||node.kind==='image')Object.assign(attrs,{width:node.width,height:node.height});
      if(node.kind==='rect')Object.assign(attrs,{rx:node.radius});
      if(node.kind==='line')Object.assign(attrs,{x1:node.x,y1:node.y,x2:node.x2,y2:node.y2});
      if(node.kind==='text'){attrs['font-size']=node.size;el.style.fontFamily=node.font==='sans'?'var(--ui-font)':'Georgia, var(--serif)';if(node.font==='italic')el.style.fontStyle='italic';el.textContent=node.text;}
      if(node.kind==='image'){if(!images[node.imageId])throw new Error('扩展引用的图片不可用');el.setAttribute('href',images[node.imageId]);}
      for(const [key,value]of Object.entries(attrs))el.setAttribute(key,String(value));
      if(node.action||node.itemId){el.setAttribute('role','button');el.setAttribute('tabindex','0');el.setAttribute('aria-label',node.label||node.text||'打开');
        const activate=()=>{if(node.itemId)onOpen(node.itemId);else send({type:'activate',action:node.action});};
        el.addEventListener('click',activate);el.addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();activate();}});
      }
      svg.append(el);
    }
    // Retain keyboard focus on the same accessible action across animation frames.
    const focus=canvas.contains(document.activeElement)?document.activeElement?.getAttribute('aria-label'):null;
    canvas.replaceChildren(svg);if(focus)[...svg.querySelectorAll('[tabindex]')].find(el=>el.getAttribute('aria-label')===focus)?.focus({preventScroll:true});
    fallback.hidden=true;canvas.hidden=false;status.textContent=paused?'动效已暂停':data.truncated?'扩展只读取前 8 万字符，可恢复内置阅读完整原文':`正在使用 ${entry.name}`;
    stats.frames++;const elapsed=performance.now()-started;stats.totalMs+=elapsed;stats.maxMs=Math.max(stats.maxMs,elapsed);
    schedule();
  };
  const receive=event=>{
    if(event.source!==frame.contentWindow||disposed)return;const message=event.data;
    if(message?.type==='boot'){frame.contentWindow.postMessage({type:'init',token,code:entry.code},'*');}
    if(message?.token!==token)return;
    if(message.type==='error')return fail(String(message.message||'扩展失败').slice(0,200));
    if(message.type==='ready'&&!booted){clearTimeout(watchdog);booted=true;return send({type:'start'});}
    if(message.type==='frame'&&busy&&message.seq===seq){busy=false;clearTimeout(watchdog);try{render(message.value);if(queued){const next=queued;queued=undefined;send(next);}}catch(error){fail(error.message);}}
  };
  const resume=()=>{if(!foreground()){clearTimeout(timer);return;}if(booted&&!busy)send({type:'resume'});};
  const toggle=()=>{paused=!paused;pause.textContent=paused?'恢复动效':'暂停动效';pause.setAttribute('aria-pressed',String(paused));clearTimeout(timer);send({type:'motion'});};
  const reduce=()=>{if(motion.matches&&!paused)toggle();};
  const observer=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;resume();});
  let lastWidth=-1;
  const resize=new ResizeObserver(()=>{const width=canvas.clientWidth;if(width===lastWidth)return;lastWidth=width;if(booted)send({type:'resize'});});
  let checking=false;
  const verification=setInterval(async()=>{if(disposed||checking)return;checking=true;try{await verify();}catch{fail('扩展选择、版本或权限已变化');}finally{checking=false;}},3000);
  pause.hidden=false;pause.textContent=paused?'恢复动效':'暂停动效';pause.addEventListener('click',toggle);
  document.addEventListener('visibilitychange',resume);document.addEventListener('presentation-surface-change',resume);motion.addEventListener('change',reduce);addEventListener('message',receive);
  observer.observe(root);resize.observe(canvas);watchdog=setTimeout(()=>fail('扩展启动失败'),4000);root.append(frame);
  root.presentationDispose=dispose;
  return dispose;
}
