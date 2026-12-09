export { materialPassages } from './writing-materials.js';
export { mountWritingMaterials } from './writing-material-panel.js';

export function mountWritingResume(form,{account,onResume}) {
  const button=form.querySelector('[data-writing-resume]');if(!button||form.writingResumeReady)return;
  form.writingResumeReady=true;
  const key=()=>form.dataset.id?'liucang-writing-position:'+account+':'+form.dataset.id:'';
  const read=()=>{try{const value=JSON.parse(localStorage.getItem(key()));return Number.isInteger(value?.position)?Math.min(form.elements.body.value.length,Math.max(0,value.position)):0;}catch{return 0;}};
  button.hidden=!read();button.onclick=()=>onResume(read());
  function remember(event){const target=event.target;if(target!==form.elements.body&&!target.matches('.live-source'))return;const position=target.selectionStart+(target.matches('.live-source')?Number(target.closest('.live-block').dataset.start):0);try{if(key()){localStorage.setItem(key(),JSON.stringify({position}));button.hidden=!position;}}catch{}}
  for(const type of ['keyup','pointerup','input','focusout'])form.addEventListener(type,remember);
}

export function mountWritingLayout(form,{account,onResize,onMove}) {
  if(form.writingLayout)return;
  const outline=form.querySelector('#writing-outline'),layout=outline.parentElement;
  const key='liucang-outline-width:'+account;
  const defaultWidth=240;
  let width=defaultWidth;
  try{width=Number(localStorage.getItem(key))||defaultWidth;}catch{}
  const set=value=>{const anchor=onResize('before');width=Math.round(Math.max(140,Math.min(360,layout.clientWidth*.4,value)));layout.style.setProperty('--outline-width',width+'px');handle.setAttribute('aria-valuenow',String(width));onResize(anchor);};
  const handle=document.createElement('div');handle.className='outline-resize-handle';handle.tabIndex=0;handle.setAttribute('role','separator');handle.setAttribute('aria-orientation','vertical');handle.setAttribute('aria-label','调整文稿大纲宽度');handle.setAttribute('aria-valuemin','140');handle.setAttribute('aria-valuemax','360');handle.title='拖动调整宽度；方向键微调，双击恢复';outline.append(handle);
  let drag;
  const persist=()=>{try{localStorage.setItem(key,String(width));}catch{}};
  handle.onpointerdown=event=>{event.preventDefault();drag={x:event.clientX,width};handle.setPointerCapture(event.pointerId);};
  handle.onpointermove=event=>{if(drag)set(drag.width+event.clientX-drag.x);};
  handle.onpointerup=handle.onpointercancel=()=>{drag=null;persist();};
  handle.ondblclick=()=>{set(defaultWidth);persist();};
  handle.onkeydown=event=>{if(['ArrowLeft','ArrowRight','Home'].includes(event.key)){event.preventDefault();set(event.key==='Home'?defaultWidth:width+(event.key==='ArrowLeft'?-10:10));persist();}};
  outline.addEventListener('dragstart',event=>{const item=event.target.closest('[data-action="outline-jump"]');if(!item)return;event.dataTransfer.setData('text/x-liucang-section',item.dataset.offset);event.dataTransfer.effectAllowed='move';});
  outline.addEventListener('dragover',event=>{if(event.dataTransfer.types.includes('text/x-liucang-section')){event.preventDefault();event.dataTransfer.dropEffect='move';}});
  outline.addEventListener('drop',event=>{const item=event.target.closest('[data-action="outline-jump"]');if(!item||!event.dataTransfer.types.includes('text/x-liucang-section'))return;event.preventDefault();event.stopPropagation();onMove(Number(event.dataTransfer.getData('text/x-liucang-section')),Number(item.dataset.offset),event.clientY>item.getBoundingClientRect().top+item.clientHeight/2);});
  outline.addEventListener('keydown',event=>{const item=event.target.closest('[data-action="outline-jump"]');if(!item||!event.altKey||!['ArrowUp','ArrowDown'].includes(event.key))return;const items=[...outline.querySelectorAll('[data-action="outline-jump"]')],target=items[items.indexOf(item)+(event.key==='ArrowUp'?-1:1)];if(target){event.preventDefault();onMove(Number(item.dataset.offset),Number(target.dataset.offset),event.key==='ArrowDown');}});
  form.writingLayout=true;set(width);
}

export function mountWritingDisplay(form,account) {
  if(form.writingDisplayReady)return;
  const key='liucang-writing-display:'+account,dialog=form.closest('dialog');
  const select = form.querySelector('[data-writing-palette]');
  const apply=mode=>{
    select.value = [...select.options].some(option => option.value === mode) ? mode : 'theme';
    dialog.dataset.writingDisplay=select.value;
  };
  let saved='theme';try{saved=localStorage.getItem(key)||'theme';}catch{}apply(saved);
  select.addEventListener('change',()=>{apply(select.value);try{localStorage.setItem(key,select.value);}catch{}});
  form.writingDisplayReady=true;
}

export function mountWritingToolbar(form, account) {
  const dialog = form.closest('dialog');
  const toggle = form.querySelector('[data-writing-pin]');
  const label = toggle.closest('label');
  const heading = dialog.querySelector('.dialog-heading');
  const key = 'liucang-writing-toolbar-pin:' + account;
  const measure = () => {
    form.style.setProperty('--pinned-tools-top', heading.getBoundingClientRect().height + 'px');
  };
  const observer = new ResizeObserver(measure);
  const apply = () => {
    form.toggleAttribute('data-writing-tools-pinned', toggle.checked);
    observer.disconnect();
    if (!toggle.checked) return;
    measure();
    observer.observe(heading);
  };
  try { toggle.checked = localStorage.getItem(key) === '1'; } catch {}
  label.hidden = false;
  apply();
  const change = () => {
    apply();
    try { localStorage.setItem(key, toggle.checked ? '1' : '0'); } catch {}
  };
  toggle.addEventListener('change', change);
  return () => {
    observer.disconnect();
    toggle.removeEventListener('change', change);
    form.removeAttribute('data-writing-tools-pinned');
    form.style.removeProperty('--pinned-tools-top');
    label.hidden = true;
  };
}
