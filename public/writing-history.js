import {escapeHtml as esc,renderDocument,DOCUMENT_FORMATS} from './document-format.js';

export function mountWritingHistory(form,{request,onLoad,notify}) {
  const panel=form.querySelector('[data-history-panel]');if(!panel||panel.dataset.ready)return;
  panel.dataset.ready='true';let versions=[],current='',total=0,selected,turn=0;
  const displayDate=value=>new Date(value).toLocaleString('zh-CN',{hour12:false});
  function render() {
    panel.innerHTML=`<div class="writing-heading"><h3>文稿历史版本</h3><button type="button" class="button quiet" data-history-close>收起</button></div><p class="muted">记录正式保存的标题与正文。取用旧稿先放入当前草稿，核对后再保存；原历史保留。</p><button type="button" class="button quiet" data-history-archive>下载全部历史</button><div class="history-versions">${versions.map((row,index)=>`<button type="button" class="button secondary" data-history-version="${index}" aria-pressed="${selected?.id===row.id}"><time>${esc(displayDate(row.saved))}</time><span>${esc(row.title)} · ${row.characters} 字符${row.id===current?' · 当前已保存':''}</span></button>`).join('')}</div>${versions.length<total?'<button type="button" class="button quiet" data-history-more>更早的版本</button>':''}<div data-history-content></div>`;
    if(selected)renderVersion();
  }
  function renderVersion() {
    const content=panel.querySelector('[data-history-content]');
    const supported=Object.hasOwn(DOCUMENT_FORMATS,selected.bodyFormat);
    content.innerHTML=`<div class="history-comparison"><section><h4>当时版本 · ${esc(displayDate(selected.saved))}</h4><strong>${esc(selected.title)}</strong><div class="detail-text formatted-text">${renderDocument(selected.body,selected.bodyFormat)||'<p class="muted">空正文</p>'}</div></section><section><h4>当前草稿 · 此刻</h4><strong>${esc(form.elements.title.value)}</strong><div class="detail-text formatted-text">${renderDocument(form.elements.body.value,form.elements.bodyFormat.value)||'<p class="muted">空正文</p>'}</div></section></div><div class="material-actions"><button type="button" class="button secondary" data-history-compare>更新草稿对照</button><button type="button" class="button primary" data-history-load ${supported?'':'disabled'}>取此版本到草稿</button><button type="button" class="button quiet" data-history-download>下载此版本</button></div><p class="muted">只取回标题、正文和格式；作品归属、出处、标签与分享范围保持当前设置。取回前，当前内容会另存草稿副本。</p>`;
  }
  async function list(more=false) {
    const ticket=++turn,offset=more?versions.length:0;
    if(!more)panel.innerHTML='<p role="status">正在读取历史版本…</p>';
    try {
      const data=await request('/api/items/'+form.dataset.id+'/history?offset='+offset);
      if(ticket!==turn||!panel.isConnected)return;
      versions=more?[...versions,...data.versions]:data.versions;current=data.current;total=data.total;selected=undefined;render();
    } catch(error){if(ticket===turn&&panel.isConnected){if(versions.length)render();panel.insertAdjacentHTML('afterbegin',`<p role="alert">${esc(error.message)}</p><button type="button" class="button quiet" data-history-retry>重试读取</button>`);}}
  }
  form.openWritingHistory=()=>{panel.hidden=false;void list();};
  panel.addEventListener('click',async event=>{
    const button=event.target.closest('button');if(!button)return;
    if(button.hasAttribute('data-history-close')){++turn;panel.hidden=true;return;}
    if(button.hasAttribute('data-history-retry'))return void list();
    if(button.hasAttribute('data-history-more'))return void list(true);
    try {
      if(button.hasAttribute('data-history-archive')) {
        const data=await request('/api/items/'+form.dataset.id+'/history/archive'),url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='回写-全部文稿历史.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      }
      if(button.hasAttribute('data-history-version')) {
        const row=versions[Number(button.dataset.historyVersion)],ticket=++turn;button.disabled=true;
        const data=await request('/api/items/'+form.dataset.id+'/history/'+row.id);
        if(ticket!==turn||!panel.isConnected)return;selected=data.version;render();
      }
      if(button.hasAttribute('data-history-compare'))renderVersion();
      if(button.hasAttribute('data-history-download')) {
        const blob=new Blob([JSON.stringify({version:1,kind:'huiwrite-writing-version',...selected},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='回写-文稿版本.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      }
      if(button.hasAttribute('data-history-load')) {
        const version=selected;button.disabled=true;form.inert=true;
        try {await form.writingDraft?.save();await form.writingDraft?.fork();onLoad(version);await form.writingDraft?.save();renderVersion();notify('旧稿已放入草稿；取回前的内容已保留为独立副本');}
        finally{form.inert=false;}
      }
    }catch(error){notify(error.message,true);}finally{if(button.isConnected)button.disabled=false;}
  });
}
