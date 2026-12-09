// Sandboxed preload exposes no Node or IPC API to page scripts.
const {ipcRenderer}=require('electron');
window.addEventListener('DOMContentLoaded',()=>{
  let scheduled=false,previous='';
  const probe=document.createElement('span');
  probe.style.cssText='position:fixed;visibility:hidden;pointer-events:none';
  const hex=color=>{
    probe.style.color=color;
    const rgb=getComputedStyle(probe).color.match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/);
    return rgb?'#'+rgb.slice(1).map(n=>Number(n).toString(16).padStart(2,'0')).join(''):null;
  };
  function update(){
    scheduled=false;if(!document.body)return;
    document.body.append(probe);
    const panel=document.querySelector('dialog[open].writer,dialog[open].inspector');
    const color=hex(panel?'var(--surface, #ffffff)':'var(--background, #f6f5f0)'),symbolColor=hex('var(--text, #292b27)');probe.remove();
    const signature=color+symbolColor;
    if(color&&symbolColor&&signature!==previous){previous=signature;ipcRenderer.send('huiwrite:window-colors',{color,symbolColor});}
  }
  const schedule=()=>{if(!scheduled){scheduled=true;requestAnimationFrame(update);}};
  new MutationObserver(schedule).observe(document.documentElement,{attributes:true,attributeFilter:['style','class','data-theme']});
  new MutationObserver(schedule).observe(document.body,{subtree:true,attributes:true,attributeFilter:['open','class']});
  schedule();
});
