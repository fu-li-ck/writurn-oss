import { pageTitle } from './presentation-ui.js';
import {escapeHtml as e,renderDocument} from './document-format.js';

const button=(text,action,attrs='')=>`<button type="button" class="button secondary" data-question-action="${action}" ${attrs}>${text}</button>`;
export async function mountQuestions(host,{items,enabled,request,onNew,onEdit,onOpen,onWrite,onVersion,notify}) {
  const questions=items.filter(i=>i.type==='liucang-questions/question').sort((a,b)=>b.updated.localeCompare(a.updated));
  const requested=new URLSearchParams(location.search).get('id');
  let selected=questions.find(q=>q.id===requested)?.id||questions[0]?.id,detail,busy=false,searchTicket=0,loadTicket=0,passageTicket=0,offset=0,query='',results=[],total=0;
  host.className='question-workspace';
  host.innerHTML=`${pageTitle('问题页', '按问题汇集段落、作品和写作线索。', enabled ? button('提出一个问题', 'new') : '')}${!enabled?'<p class="writing-notice">问题页扩展未启用。已有整理可继续查看；到插件中心启用后可添加与调整。</p>':''}<div class="question-layout"><aside class="question-index"><label>查找问题<input type="search" data-question-filter placeholder="问题标题…"></label><nav aria-label="我的问题" data-question-index></nav></aside><section class="question-paper" data-question-detail aria-live="polite"></section></div>`;
  const paper=host.querySelector('[data-question-detail]');
  const currentRefs=()=>detail?.materials.map(({target,passageKey,note},i)=>({target,passageKey,note:paper.querySelector(`[data-question-note="${i}"]`)?.value??note}))||[];
  host.dataset.leaveGuard='';
  host.hasUnsavedChanges=()=>busy||currentRefs().some((ref,i)=>ref.note!==detail.materials[i].note);
  const canDiscard=()=>!host.hasUnsavedChanges()||(!busy&&window.confirm('关联理由尚未保存，仍然离开并放弃本次修改？'));
  function index(q=''){host.querySelector('[data-question-index]').innerHTML=questions.filter(i=>i.title.toLocaleLowerCase().includes(q)).map(i=>`<button type="button" data-question-action="select" data-id="${i.id}" aria-current="${i.id===selected?'page':'false'}"><strong>${e(i.title)}</strong><span>${new Date(i.updated).toLocaleDateString('zh-CN')}</span></button>`).join('')||'<p class="muted">还没有匹配的问题。</p>';}
  async function load(){
    index();if(!questions.some(q=>q.id===selected)){paper.innerHTML='<div class="writing-empty"><h2>先留下一个值得追问的问题。</h2><p>材料可以晚些加入，理解也可以继续改写。</p></div>';return;}
    const id=selected,ticket=++loadTicket;++searchTicket;++passageTicket;detail=undefined;paper.innerHTML='<p role="status">正在读取问题…</p>';
    try{const r=await request('/api/questions/'+id);if(!host.isConnected||ticket!==loadTicket)return;detail=r.question;render();}
    catch(error){if(host.isConnected&&ticket===loadTicket)paper.innerHTML=`<p class="form-error">${e(error.message)}</p>${button('重新读取','reload')}`;}
  }
  function render(){
    paper.innerHTML=`<header class="question-paper-heading"><div><span class="eyebrow">一个尚可继续的问题 · 仅自己可见</span><h2>${e(detail.title)}</h2></div><div>${enabled?button('编辑当前理解','edit'):''}${button('带材料起稿','write')}</div></header><section><h3>当前理解</h3><article class="detail-text formatted-text">${detail.body?renderDocument(detail.body,detail.bodyFormat):'<p class="muted">还没有写下当前理解。先放入一份材料，也是一种开始。</p>'}</article></section><section class="question-materials"><div class="related-heading"><h3>材料与线索 <small>${detail.materials.length}</small></h3>${enabled?button('加入材料','picker'):''}</div><p class="muted">材料保留在原处；这里记录它与问题的关系。显示的是来源的当前文字。</p><div data-question-picker hidden></div><ol class="question-material-list">${detail.materials.map((m,i)=>`<li><header><div><span class="eyebrow">${e(m.category)}${m.passage?' · '+e(m.passage.label):' · 整份材料'}</span><h4>${e(m.title)}</h4><p class="muted">${e(m.metadata)}</p></div>${button('打开来源','open',`data-id="${m.target}"`)}</header>${m.missing?'<p class="form-error">原片段已变化或移除，未自动替换为其他文字。</p>':m.passage?`<p class="question-locator">${e([m.passage.bibliography,m.passage.locator].filter(Boolean).join(' · '))}</p><details><summary>阅读材料片段</summary><div class="question-passage">${e(m.passage.text)}</div></details>`:''}<p class="question-reason">${e(m.note||'尚未填写关联理由。')}</p>${enabled?`<details><summary>整理这条线索</summary><label>为什么与这个问题有关？<textarea data-question-note="${i}" maxlength="1000" rows="3">${e(m.note)}</textarea></label><div class="question-row-actions">${button('保存理由','note',`data-index="${i}"`)}${button('上移','up',`data-index="${i}" ${i?'':'disabled'}`)}${button('移除','remove',`data-index="${i}"`)}</div></details>`:''}</li>`).join('')||'<li class="writing-empty">可以加入书籍、电影、文章，也可以选中一条书摘或观影笔记。</li>'}</ol><p data-question-status role="status"></p>${button('重新读取最新内容','reload')}</section>`;
  }
  async function save(refs){
    if(busy)return;busy=true;const controls=[...paper.querySelectorAll('button,input,textarea')].map(b=>[b,b.disabled]);controls.forEach(([b])=>b.disabled=true);
    const status=paper.querySelector('[data-question-status]');status.textContent='正在保存材料整理…';
    try {const r=await request('/api/questions/'+detail.id,'PUT',{expectedContentVersion:detail.contentVersion,materials:refs});if(!host.isConnected)return;detail=r.question;onVersion(detail);render();notify('材料整理已保存');}
    catch(error){status.textContent=error.message;notify(error.message,true);}
    finally{busy=false;for(const [b,disabled] of controls)if(b.isConnected)b.disabled=disabled;}
  }
  host.addEventListener('input',event=>{
    if(!event.target.matches('[data-question-note]'))return;
    const status=paper.querySelector('[data-question-status]');
    if(status)status.textContent=host.hasUnsavedChanges()?'关联理由尚未保存。保存任一理由或调整材料时，会一起保存当前填写的理由。':'';
  });
  async function search(more=false){
    const picker=paper.querySelector('[data-question-picker]'),ticket=++searchTicket;
    const input=picker.querySelector('input');if(!input)return;
    const nextQuery=input.value.trim();if(query!==nextQuery)more=false;
    query=nextQuery;const next=more?offset+results.length:0;
    if(!more){++passageTicket;results=[];offset=0;picker.querySelector('[data-question-search-results]').innerHTML='';picker.querySelector('[data-question-passages]').replaceChildren();}
    picker.querySelector('[data-question-search-status]').textContent='正在查找…';
    try{const r=await request('/api/writing-materials?'+new URLSearchParams({query,offset:String(next),limit:'20',exclude:detail.id}));if(ticket!==searchTicket||!host.isConnected||!picker.isConnected)return;results=more?[...results,...r.results]:r.results;total=r.total;
      picker.querySelector('[data-question-search-results]').innerHTML=results.map((r,i)=>`<article class="question-search-result"><div><strong>${e(r.title)}</strong><p>${e([r.category,r.metadata,r.label,r.locator].filter(Boolean).join(' · '))}</p>${r.snippet?`<p>${e(r.snippet)}</p>`:''}</div><div>${button('整份加入','add',`data-result="${i}" data-whole="true"`)}${r.key?button('选取片段','passages',`data-result="${i}"`):''}</div></article>`).join('')||'<p class="muted">没有找到匹配材料。</p>';
      picker.querySelector('[data-question-search-status]').textContent=`已显示 ${results.length} / ${total} 条结果`;
      picker.querySelector('[data-question-more]').hidden=results.length>=total;
    }catch(error){if(ticket===searchTicket&&picker.isConnected)picker.querySelector('[data-question-search-status]').textContent=error.message;}
  }
  host.querySelector('[data-question-filter]').addEventListener('input',event=>index(event.target.value.trim().toLocaleLowerCase()));
  host.addEventListener('click',async event=>{
    const b=event.target.closest('[data-question-action]');if(!b||busy)return;
    try{
      const a=b.dataset.questionAction;
      if(['new','select','reload','edit','open','write'].includes(a)&&!canDiscard())return;
      if(a==='select'){selected=b.dataset.id;history.replaceState(history.state,'','/questions?id='+selected);return await load();}
      if(a==='reload')return await load();
      if(['new','edit','open','write'].includes(a)){
        if(host.hasUnsavedChanges())render();
        busy=true;b.disabled=true;
        try{return await (a==='new'?onNew():a==='edit'?onEdit(detail.id):a==='open'?onOpen(b.dataset.id):onWrite(detail));}
        finally{busy=false;if(b.isConnected)b.disabled=false;}
      }
      if(a==='picker'){
        const p=paper.querySelector('[data-question-picker]');p.hidden=!p.hidden;if(p.innerHTML)return;
        p.innerHTML=`<label>搜索收藏与完整笔记<input type="search" placeholder="名称、概念、原文关键词…" maxlength="200"></label>${button('查找材料','search')}<p data-question-search-status role="status"></p><div data-question-search-results></div>${button('查看更多','more','data-question-more hidden')}<div data-question-passages></div>`;
        p.querySelector('input').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();void search();}});return await search();
      }
      if(a==='search'||a==='more')return await search(a==='more');
      if(a==='passages'){
        const source=results[Number(b.dataset.result)],ticket=++passageTicket;
        const panel=paper.querySelector('[data-question-passages]');panel.textContent='正在读取材料片段…';delete panel.material;
        let r;
        try{r=await request('/api/writing-materials/'+source.id+'?exclude='+detail.id);}
        catch(error){if(panel.isConnected&&ticket===passageTicket){panel.textContent=error.message+'。可再次点击「选取片段」重试。';notify(error.message,true);}return;}
        if(!b.isConnected||ticket!==passageTicket)return;
        const p=paper.querySelector('[data-question-passages]');p.innerHTML=`<h4>${e(r.material.title)} · 选择具体片段</h4>`+r.material.passages.map((m,i)=>`<article class="question-search-result"><div><strong>${e(m.label)}</strong><p>${e(m.locator)}</p><p>${e(m.text.slice(0,350))}${m.text.length>350?'…':''}</p></div>${button('加入这段','add-passage',`data-passage="${i}"`)}</article>`).join('');p.material=r.material;p.scrollIntoView({block:'nearest'});return;
      }
      const refs=currentRefs();
      if(a==='add'||a==='add-passage'){
        const p=paper.querySelector('[data-question-passages]')?.material;
        const source=a==='add'?results[Number(b.dataset.result)]:p,passageKey=a==='add'?'':p.passages[Number(b.dataset.passage)].key,target=a==='add'?source.id:p.id;
        if(refs.some(r=>r.target===target&&r.passageKey===passageKey))return notify('这条材料已经在问题页中');
        refs.push({target,passageKey,note:''});return await save(refs);
      }
      const i=Number(b.dataset.index);
      if(a==='note'){refs[i].note=paper.querySelector(`[data-question-note="${i}"]`).value;return await save(refs);}
      if(a==='remove'){refs.splice(i,1);return await save(refs);}
      if(a==='up'&&i>0){[refs[i-1],refs[i]]=[refs[i],refs[i-1]];return await save(refs);}
    }catch(error){notify(error.message,true);}
  });
  await load();
}
