import { documentLinks, escapeHtml as esc, makeDocumentLink } from './document-format.js';
import { materialCitation, materialRanges, highlightMaterial } from './writing-materials.js';

export function mountWritingMaterials(form, {request,insert,notify,locate,itemLink = (id,title) => makeDocumentLink(title,'/items/'+id)}) {
  const panel=form.querySelector('[data-materials]');
  if(panel.dataset.ready)return;
  panel.dataset.ready='true';
  const input=panel.querySelector('input'),scope=panel.querySelector('[data-material-scope]'),output=panel.querySelector('[data-material-results]'),pins=panel.querySelector('[data-material-pins]');
  const pinned=new Map(),positions=new Map(),sourceDrafts=new Map();
  let selected,passages=[],generation=0,controller,timer,total=0,rows=[],query='',searchScope='all',startingMaterial,listScroll=0,loaded=false,view='list',sourceEditor,sourceSaving=false,resultsDirty=false;
  function rememberCaret(event) {
    const source=event.target;
    if(source!==form.elements.body&&!source.matches('.live-source'))return;
    form.materialCaret=source.selectionEnd+(source.matches('.live-source')?Number(source.closest('.live-block').dataset.start):0);
  }
  for(const type of ['input','keyup','pointerup','focusout'])form.addEventListener(type,rememberCaret);
  function rememberSourceDraft() {
    if(!sourceEditor)return;
    const host=output.querySelector('[data-source-editor]');if(!host)return;
    const draft=sourceDrafts.get(sourceEditor.id);
    draft.chapter=host.querySelector('[data-source-chapter]').value;draft.page=host.querySelector('[data-source-page]').value;
  }
  function rememberReading() {
    rememberSourceDraft();
    if(!selected||view!=='reading')return;
    positions.set(selected.id,{scroll:output.scrollTop,entries:[...output.querySelectorAll('[data-passage-key]')].map(node=>{
      const source=node.querySelector('textarea[readonly]');return {key:node.dataset.passageKey,open:node.open,scroll:source.scrollTop,start:source.selectionStart,end:source.selectionEnd,text:source.value};
    })});
  }
  function renderPins() {
    pins.hidden=!pinned.size;
    pins.innerHTML='<span>手边材料 · 本次写作</span>'+[...pinned].map(([id,title])=>`<div class="material-pin"><button type="button" data-material-id="${esc(id)}" ${selected?.id===id?'aria-current="true"':''}>${esc(title)}</button><button type="button" data-material-unpin="${esc(id)}" aria-label="移除固定材料：${esc(title)}">×</button></div>`).join('');
  }
  const preference=()=>[form.elements.reviewTarget?.value,...documentLinks(form.elements.body.value,form.elements.bodyFormat.value).map(link=>link.id)].filter(Boolean).slice(0,20).join(',');
  function renderList() {
    selected=undefined;passages=[];sourceEditor=undefined;view='list';
    output.innerHTML=`<p class="material-count" role="status">${query||searchScope!=='all'?'找到 '+total+' 处素材':'共 '+total+' 份收藏'}</p>`+rows.map((row,index)=>`<button type="button" class="material-choice" data-material-result="${index}"><strong>${highlightMaterial(row.title,query)}</strong><small>${highlightMaterial([row.parent?.title,row.label,row.locator,row.metadata].filter(Boolean).join(' · '),query)}</small>${row.snippet?`<span class="material-snippet">${highlightMaterial(row.snippet,query)}</span>`:''}</button>`).join('')+(!rows.length?'<p class="muted">没有找到素材。试试原文里的一两个词，或更换素材范围。</p>':'')+(rows.length<total?'<button type="button" class="button secondary" data-material-more>查看更多素材</button>':'');
    output.scrollTop=listScroll;renderPins();
  }
  async function list(more=false,preserve=false) {
    clearTimeout(timer);rememberReading();selected=undefined;passages=[];sourceEditor=undefined;view='loading';
    const ticket=++generation;controller?.abort();controller=new AbortController();
    const needle=input.value.trim(),filter=scope.value,append=more&&needle===query&&filter===searchScope;
    const scroll=preserve||append?listScroll:0;
    output.setAttribute('aria-busy','true');
    if(!append)output.innerHTML='<p role="status">正在查找素材…</p>';
    else output.querySelector('[data-material-more]')?.setAttribute('disabled','');
    renderPins();
    try {
      const params=new URLSearchParams({query:needle,scope:filter,offset:String(append?rows.length:0),exclude:form.dataset.id||'',preferred:preference()});
      const result=await request('/api/writing-materials?'+params,'GET',undefined,controller.signal);
      if(ticket!==generation||!panel.isConnected)return;
      query=needle;searchScope=filter;rows=append?[...rows,...result.results]:result.results;total=result.total;loaded=true;resultsDirty=false;listScroll=scroll;renderList();
    } catch(error) {
      if(ticket!==generation||!panel.isConnected)return;
      if(loaded)renderList();else{view='list';output.innerHTML='';}
      output.insertAdjacentHTML('afterbegin',`<div class="material-error"><p role="alert">${esc(error.message)}${loaded?' · 下方保留上次结果':''}</p><button type="button" class="button quiet" data-material-search-retry="${append?'more':'new'}">重试查找</button></div>`);
    } finally {if(ticket===generation)output.removeAttribute('aria-busy');}
  }
  const passageNode=index=>[...output.querySelectorAll('[data-passage-key]')].find(node=>node.dataset.passageKey===passages[index]?.key);
  function hitControls(entry,index) {
    const ranges=materialRanges(entry.text,query);
    return ranges.length?`<div class="material-hits"><button type="button" class="button quiet" data-material-locate="${index}" data-hit-step="-1" aria-label="上一处命中：${esc(entry.label)}">←</button><output data-hit-count role="status">${ranges.length===200?'前 ':''}${ranges.length} 处命中</output><button type="button" class="button quiet" data-material-locate="${index}" data-hit-step="1" aria-label="下一处命中：${esc(entry.label)}">→</button></div>`:'';
  }
  async function open(id,key='') {
    clearTimeout(timer);rememberReading();if(view==='list')listScroll=output.scrollTop;
    selected=undefined;passages=[];sourceEditor=undefined;view='loading';renderPins();
    const ticket=++generation;controller?.abort();controller=new AbortController();
    output.innerHTML='<p role="status">正在读取完整素材…</p>';output.setAttribute('aria-busy','true');
    try {
      const {material}=await request('/api/writing-materials/'+id+'?exclude='+encodeURIComponent(form.dataset.id||''),'GET',undefined,controller.signal);
      if(ticket!==generation||!panel.isConnected)return;
      selected=material;passages=material.passages;view='reading';
      output.innerHTML=`<button type="button" class="button quiet" data-material-back>‹ 返回搜索结果</button><h4>${esc(material.title)}</h4>${material.metadata?`<p class="material-metadata">${esc(material.metadata)}</p>`:''}<div class="material-actions"><button type="button" class="button secondary" data-material-pin>${pinned.has(id)?'取消固定':'固定在手边'}</button><a href="/items/${esc(id)}" target="_blank" rel="noopener">查看原条目 ↗</a><button type="button" class="button quiet" data-material-link>插入链接</button></div>`+
        passages.map((entry,index)=>`<details class="material-passage" data-passage-key="${esc(entry.key)}" ${entry.key===key||(!key&&index===0)?'open':''}><summary>${esc(entry.label)}</summary><p class="material-provenance">${esc([entry.parent?.title,entry.bibliography,entry.locator].filter(Boolean).join(' · ')||'尚无章节或页码，可补充出处。')}</p>${material.sources?.[entry.id]?`<button type="button" class="button quiet" data-material-source="${index}">${sourceDrafts.has(entry.id)?'继续补充出处':'补充章节与页码'}</button><div data-source-host></div>`:''}<label>全文与上下文<textarea readonly rows="8" aria-label="${esc(entry.label)}，可选取部分文字">${esc(entry.text)}</textarea></label>${hitControls(entry,index)}<button type="button" class="button quiet" data-material-quote="${index}">引用选文或整段</button></details>`).join('')+(!passages.length?'<p class="muted">这份收藏还没有笔记或摘要，可先插入收藏链接。</p>':'');
      renderPins();output.scrollTop=0;
      const saved=positions.get(id);
      if(!key&&saved) {
        for(const state of saved.entries) {
          const node=[...output.querySelectorAll('[data-passage-key]')].find(node=>node.dataset.passageKey===state.key);if(!node)continue;
          node.open=state.open;const source=node.querySelector('textarea[readonly]');
          if(source.value===state.text){source.setSelectionRange(state.start,state.end);source.scrollTop=state.scroll;}
        }
        output.scrollTop=saved.scroll;
      } else if(key) {
        const index=passages.findIndex(entry=>entry.key===key);
        if(index>=0)locatePassage(index,0);else {passageNode(0)?.setAttribute('open','');notify('原材料已有变化，已读取最新内容。');}
      }
    } catch(error) {
      if(ticket!==generation||!panel.isConnected)return;
      selected=undefined;passages=[];view='error';
      output.innerHTML=`<p role="alert">${esc(error.message)}</p><button type="button" class="button quiet" data-material-retry="${esc(id)}" data-retry-key="${esc(key)}">重试读取</button><button type="button" class="button quiet" data-material-back>返回搜索结果</button>`;
    } finally {if(ticket===generation)output.removeAttribute('aria-busy');}
  }
  function locatePassage(index,step) {
    const entry=passages[index],node=passageNode(index);if(!node)return;
    const source=node.querySelector('textarea[readonly]'),ranges=materialRanges(entry.text,query);node.open=true;
    let current=ranges.findIndex(range=>range.start===source.selectionStart&&range.end===source.selectionEnd);
    const next=step===0?0:current>=0?(current+step+ranges.length)%ranges.length:step<0?ranges.length-1:ranges.findIndex(range=>range.start>=source.selectionEnd);
    const position=next<0?0:next,range=ranges[position];node.scrollIntoView({block:'nearest'});
    if(range){source.focus({preventScroll:true});source.setSelectionRange(range.start,range.end);locate(source,range.start);node.querySelector('[data-hit-count]').textContent=`${position+1} / ${ranges.length}${ranges.length===200?'（前 200 处）':''}`;}
  }
  function renderSourceEditor(index) {
    rememberSourceDraft();output.querySelector('[data-source-editor]')?.remove();
    const entry=passages[index],source=selected.sources?.[entry.id];if(!source)return;
    if(!sourceDrafts.has(entry.id))sourceDrafts.set(entry.id,{...source,error:'',conflict:false});
    const draft=sourceDrafts.get(entry.id);sourceEditor={id:entry.id,index};
    passageNode(index).querySelector('[data-source-host]').innerHTML=`<section data-source-editor class="material-source-editor" aria-label="补充素材出处"><label>章节<input data-source-chapter maxlength="150" value="${esc(draft.chapter)}"></label><label>页码或位置<input data-source-page maxlength="80" value="${esc(draft.page)}" placeholder="例如 42–43，或电子书位置"></label>${draft.latest?`<p class="muted">最新出处：${esc(draft.latest)}。你的输入已保留，请核对后保存。</p>`:''}<p data-source-error role="alert">${esc(draft.error||'')}</p><div class="material-actions"><button type="button" class="button secondary" data-source-save>保存出处</button><button type="button" class="button quiet" data-source-cancel>取消补充</button>${draft.conflict?'<button type="button" class="button quiet" data-source-reload>读取最新出处</button>':''}</div><p class="muted">保存到原阅读记录；未保存的补充仅保留在本次窗口。</p></section>`;
    passageNode(index).querySelector('[data-source-chapter]').focus({preventScroll:true});
  }
  async function saveSource(reload=false) {
    rememberSourceDraft();const editor={...sourceEditor},draft=sourceDrafts.get(editor.id),materialId=selected.id;
    const controls=[...panel.querySelectorAll('input,select,button')].map(node=>[node,node.disabled]);controls.forEach(([node])=>node.disabled=true);sourceSaving=true;
    try {
      if(reload) {
        const {material}=await request('/api/writing-materials/'+editor.id);
        const current=material.sources?.[editor.id];if(!current)throw new Error('原阅读记录已不存在，请重新查找。');
        draft.version=current.version;draft.latest=[current.chapter,current.page].filter(Boolean).join(' · ')||'未填写';draft.error='';draft.conflict=false;
        renderSourceEditor(editor.index);
      } else {
        await request('/api/writing-materials/'+editor.id+'/source','PATCH',{chapter:draft.chapter,page:draft.page,version:draft.version});
        sourceDrafts.delete(editor.id);sourceEditor=undefined;resultsDirty=true;await open(materialId);notify('出处已保存；后续引用将使用新出处');
      }
    } catch(error) {
      if(!panel.isConnected)return;
      draft.error=error.message;draft.conflict=error.status===409;renderSourceEditor(editor.index);
    } finally {sourceSaving=false;controls.forEach(([node,disabled])=>node.disabled=disabled);}
  }
  async function back() {
    clearTimeout(timer);rememberReading();++generation;controller?.abort();output.removeAttribute('aria-busy');input.value=query;scope.value=searchScope;
    if(!loaded||resultsDirty)return list(false,true);renderList();
  }
  form.useWritingMaterials=items=>{
    for(const item of items.slice(0,6))pinned.set(item.id,item.title);
    renderPins();form.querySelector('#writing-outline').open=true;
    if(panel.open){if(items[0])void open(items[0].id);}
    else {startingMaterial=items[0]?.id;panel.open=true;}
  };
  form.showWritingMaterial=id=>{startingMaterial=id;if(panel.parentElement.open)panel.open=true;};
  panel.addEventListener('toggle',()=>{
    if(!panel.open)return;
    if(startingMaterial){const id=startingMaterial;startingMaterial=undefined;void open(id);}
    else if(!loaded&&!selected)void list();
  });
  input.addEventListener('input',()=>{if(sourceSaving)return;++generation;controller?.abort();clearTimeout(timer);timer=setTimeout(()=>void list(),250);});
  input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();clearTimeout(timer);void list();}});
  scope.addEventListener('change',()=>void list());
  panel.addEventListener('keydown',event=>{
    if(event.key==='Enter'&&event.target.matches('[data-source-editor] input')){event.preventDefault();if(!sourceSaving)void saveSource();}
    if(event.key==='Escape'&&event.target.closest('[data-source-editor]')){event.preventDefault();event.stopPropagation();if(!sourceSaving){sourceDrafts.delete(sourceEditor.id);output.querySelector('[data-source-editor]').remove();sourceEditor=undefined;}}
  });
  panel.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button||sourceSaving)return;
    if(button.hasAttribute('data-material-clear')){input.value='';return void list();}
    if(button.hasAttribute('data-material-back'))return void back();
    if(button.hasAttribute('data-material-search-retry'))return void list(button.dataset.materialSearchRetry==='more',true);
    if(button.hasAttribute('data-material-more')){listScroll=output.scrollTop;return void list(true);}
    if(button.dataset.materialUnpin){pinned.delete(button.dataset.materialUnpin);renderPins();if(selected)output.querySelector('[data-material-pin]').textContent=pinned.has(selected.id)?'取消固定':'固定在手边';return;}
    if(button.dataset.materialRetry)return void open(button.dataset.materialRetry,button.dataset.retryKey);
    if(button.dataset.materialId)return void open(button.dataset.materialId);
    if(button.hasAttribute('data-material-result')){const row=rows[Number(button.dataset.materialResult)];if(row)return void open(row.id,row.key);}
    if(!selected)return;
    if(button.hasAttribute('data-material-source'))return renderSourceEditor(Number(button.dataset.materialSource));
    if(button.hasAttribute('data-source-save'))return void saveSource();
    if(button.hasAttribute('data-source-reload'))return void saveSource(true);
    if(button.hasAttribute('data-source-cancel')){sourceDrafts.delete(sourceEditor.id);output.querySelector('[data-source-editor]').remove();sourceEditor=undefined;return;}
    if(button.hasAttribute('data-material-pin')) {
      if(pinned.has(selected.id))pinned.delete(selected.id);
      else {if(pinned.size>=6)return notify('手边最多固定 6 份材料，请先移除一份。',true);pinned.set(selected.id,selected.title);}
      renderPins();button.textContent=pinned.has(selected.id)?'取消固定':'固定在手边';return;
    }
    if(button.hasAttribute('data-material-locate'))return locatePassage(Number(button.dataset.materialLocate),Number(button.dataset.hitStep));
    try {
      if(button.hasAttribute('data-material-link'))insert(itemLink(selected.id, selected.title));
      if(button.hasAttribute('data-material-quote')) {
        const entry=passages[Number(button.dataset.materialQuote)],source=button.closest('[data-passage-key]').querySelector('textarea[readonly]');
        const quote=source.value.slice(source.selectionStart,source.selectionEnd)||source.value;
        insert(materialCitation(entry,quote,form.elements.bodyFormat.value));notify('已引用文字与出处');
      }
    } catch(error){notify(error.message,true);}
  });
  form.refreshMaterials=()=>{if(panel.open&&!selected)void list();};
}
