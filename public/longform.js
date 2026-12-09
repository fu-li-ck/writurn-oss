import {escapeHtml as e,MARKDOWN,setDocumentColumns,documentExcerpt} from './document-format.js';
import { PROJECT, CHAPTER } from './export-entry.js';
import { pageTitle } from './presentation-ui.js';
export { PROJECT, CHAPTER };
export const orderedChapters=(items,project)=>items.filter(x=>x.type===CHAPTER&&x.fields.project===project).sort((a,b)=>(Number(a.fields.position)||0)-(Number(b.fields.position)||0)||a.created.localeCompare(b.created)||a.id.localeCompare(b.id));
export const chapterCharacters=item=>[...documentExcerpt(item.body||'',item.bodyFormat).replace(/\s|[#*`=$]/g,'')].length;
export function compileLongform(project,chapters){return '# '+project.title+'\n\n'+chapters.map(chapter=>'## '+chapter.title+'\n\n'+setDocumentColumns(chapter.body||'',1)).join('\n\n');}
const button=(label,action,id='',extra='')=>`<button type="button" class="button secondary" data-lf="${action}" data-id="${e(id)}" ${extra}>${label}</button>`;
const stages={outline:'构思',draft:'初稿',revision:'修订',complete:'定稿'};
export async function mountLongform(host,{items,enabled,account,request,onEnable,onEdit,onRestore,onRefresh,notify}) {
  let selected='',query='',drafts=[],busy=false,reloadTicket=0;const formValues=new Map();try{selected=localStorage.getItem('liucang-longform:'+account)||'';}catch{}
  const formKey=form=>form.dataset.lfForm==='project'?'project':'chapter:'+selected;
  host.dataset.leaveGuard='';
  host.hasUnsavedChanges=()=>busy||[...formValues.values()].some(values=>Object.values(values).some(value=>String(value).trim()));
  function lock(){busy=true;const controls=[...host.querySelectorAll('button,input,select')].map(el=>[el,el.disabled]);for(const [el] of controls)el.disabled=true;return ()=>{busy=false;for(const [el,disabled] of controls)if(el.isConnected)el.disabled=disabled;};}
  async function reload(){const ticket=++reloadTicket;const [result,saved]=await Promise.all([request('/api/items'),request('/api/writing-drafts')]);if(!host.isConnected||ticket!==reloadTicket)return;items=result.items;onRefresh(items);drafts=saved.drafts;draw();}
  const select=id=>{selected=id;try{localStorage.setItem('liucang-longform:'+account,id);}catch{}draw();};
  function draw(){
    if(!host.isConnected)return;
    if (!enabled) {
      host.innerHTML = pageTitle('长篇著作', '按著作组织卷部、章节和草稿。', button('安装并启用长篇著作', 'enable'));
      return;
    }
    const projects=items.filter(x=>x.type===PROJECT),project=projects.find(x=>x.id===selected)||projects[0];if(project)selected=project.id;
    const chapters=project?orderedChapters(items,project.id):[],total=chapters.reduce((sum,x)=>sum+chapterCharacters(x),0),goal=Number(project?.fields.goal)||0;
    host.innerHTML=`${pageTitle('长篇著作', `${projects.length} 部著作`)}
      <details class="longform-create" ${projects.length?'':'open'}><summary>新建著作</summary><form data-lf-form="project"><label>著作名称<input name="title" maxlength="150" required></label><label>体裁<input name="genre" maxlength="100" placeholder="论著、小说、散文集…"></label><label>参考总字数（可选）<input name="goal" type="number" min="0" max="100000000"></label><button class="button primary" type="submit">创建著作</button></form></details>
      <div class="longform-layout"><aside class="longform-projects" aria-label="我的著作">${projects.map(x=>`<button data-lf="select" data-id="${x.id}" aria-pressed="${project?.id===x.id}"><strong>${e(x.title)}</strong><small>${x.fields.stage==='archived'?'已归档':x.fields.stage==='complete'?'已完成':'写作中'} · ${orderedChapters(items,x.id).length} 章</small></button>`).join('')||'<p class="muted">先为这份书稿取个名字。</p>'}</aside><section class="longform-manuscript">${project?`<header class="longform-book"><span>${e(project.fields.genre||'书稿')}</span><h2>${e(project.title)}</h2><p>${chapters.length} 章 · 约 ${total.toLocaleString()} 字${goal?' / 参考 '+goal.toLocaleString()+' 字':''}</p>${goal?`<progress max="${goal}" value="${Math.min(total,goal)}" aria-label="已保存字数进度"></progress>`:''}<div>${button('计划与著作设置','edit',project.id)} ${button('导出全稿 Markdown','export',project.id)} ${button('全稿 Word','word',project.id)}</div><p class="muted">统计与全稿导出使用已保存章节；未提交文字保留在草稿中。</p></header>
      <form data-lf-form="chapter" class="longform-create-chapter"><label>新章节<input name="title" maxlength="150" required placeholder="为下一章命名…"></label><label>卷／部分<input name="part" maxlength="100" placeholder="可选，如 第一部"></label><button class="button primary" type="submit">创建并写作</button></form>
      <details class="longform-copy"><summary>从已有文稿复制一章</summary><label>原文稿<select data-lf-copy><option value="">选择随笔文稿…</option>${items.filter(x=>x.type==='liucang-essays/essay').map(x=>`<option value="${x.id}">${e(x.title)}</option>`).join('')}</select></label>${button('复制为新章节','copy')}<p class="muted">保留原文，章节副本独立编辑。</p></details>
      <label class="longform-search">查找章节<input data-lf-search type="search" value="${e(query)}" placeholder="章节名、正文、卷部…"></label>
      <div class="longform-chapters">${chapters.filter(x=>[x.title,x.fields.part,x.body].join(' ').toLowerCase().includes(query.toLowerCase())).map(chapter=>{const draft=drafts.filter(d=>d.item===chapter.id).sort((a,b)=>b.updated.localeCompare(a.updated))[0];return `<article class="longform-chapter"><span class="folio-number">${String(chapters.indexOf(chapter)+1).padStart(2,'0')}</span><div><small>${e(chapter.fields.part||'未分卷')} · ${stages[chapter.fields.stage]||'初稿'}${draft?' · 有未提交草稿':''}</small><h3><a href="/items/${chapter.id}" data-lf="read" data-id="${chapter.id}">${e(chapter.title)}</a></h3><p>约 ${chapterCharacters(chapter).toLocaleString()} 字</p><label>修订状态<select data-lf-stage="${chapter.id}">${Object.entries(stages).map(([id,name])=>`<option value="${id}" ${(chapter.fields.stage||'draft')===id?'selected':''}>${name}</option>`).join('')}</select></label>${projects.length>1?`<label>所属著作<select data-lf-project="${chapter.id}">${projects.map(p=>`<option value="${p.id}" ${p.id===selected?'selected':''}>${e(p.title)}</option>`).join('')}</select></label>`:''}</div><div class="longform-row-actions">${button(draft?'恢复最近草稿':'继续写作',draft?'restore':'edit',draft?draft.id:chapter.id)}${draft?button('编辑已保存版','edit',chapter.id):''}${button('上移','up',chapter.id,chapters.indexOf(chapter)===0?'disabled':'')}${button('下移','down',chapter.id,chapters.indexOf(chapter)===chapters.length-1?'disabled':'')}</div></article>`;}).join('')||`<div class="writing-empty"><h3>${query?'没有匹配的章节':'从第一章开始。'}</h3><p>章节各自保存，公式、链接与草稿沿用共享写作室。</p></div>`}</div>`:'<div class="writing-empty">新建一部著作，组织属于自己的长篇。</div>'}</section></div>`;
    for(const form of host.querySelectorAll('[data-lf-form]'))for(const [name,value] of Object.entries(formValues.get(formKey(form))||{}))if(form.elements.namedItem(name))form.elements.namedItem(name).value=value;
  }
  async function createChapter(project,title,part,source){const chapters=orderedChapters(items,project.id);const {item}=await request('/api/items','POST',{type:CHAPTER,title,body:source?.body||'',bodyFormat:source?.bodyFormat||MARKDOWN,fields:{project:project.id,part,position:Math.max(0,...chapters.map(x=>Number(x.fields.position)||0))+1,stage:'draft'}});if(!source)formValues.delete('chapter:'+project.id);await reload();if(host.isConnected)await onEdit(item.id);}
  host.onclick=async event=>{const target=event.target.closest('[data-lf]');if(!target)return;event.preventDefault();if(target.disabled||busy)return;const unlock=lock();try{const {lf:action,id}=target.dataset,project=items.find(x=>x.id===selected);
    if(action==='enable'){await onEnable();enabled=true;await reload();}
    if(action==='select')select(id);
    if(action==='edit'||action==='read')await onEdit(id,action==='read');
    if(action==='restore')await onRestore(id);
    if(action==='copy'){const original=items.find(x=>x.id===host.querySelector('[data-lf-copy]').value);if(!original)throw Error('请先选择文稿');await createChapter(project,original.title,'',original);}
    if(action==='export'){const text=compileLongform(project,orderedChapters(items,project.id)),url=URL.createObjectURL(new Blob([text],{type:'text/markdown;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=project.title.replace(/[\\/:*?"<>|]/g,'-')+'.md';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
    if(action==='word'){notify('正在生成全稿 Word…');const {createWordDocument}=await import('./document-word.js');const body=compileLongform(project,orderedChapters(items,project.id)),result=await createWordDocument({title:project.title,body,format:MARKDOWN}),url=URL.createObjectURL(result.blob),a=document.createElement('a');a.href=url;a.download=project.title.replace(/[\\/:*?"<>|]/g,'-')+'.docx';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);notify('全稿 Word 已生成。'+result.warnings.join(''));}
    if(action==='up'||action==='down'){const chapters=orderedChapters(items,selected),index=chapters.findIndex(x=>x.id===id),next=index+(action==='up'?-1:1);if(next<0||next>=chapters.length)return;[chapters[index],chapters[next]]=[chapters[next],chapters[index]];await request('/api/longform/reorder','POST',{project:selected,order:chapters.map(x=>({id:x.id,updated:x.updated}))});await reload();}
  }catch(error){notify(error.message,true);}finally{unlock();}};
  host.onsubmit=async event=>{const form=event.target;if(!form.dataset.lfForm)return;event.preventDefault();if(busy)return;const values=new FormData(form),unlock=lock();try{if(form.dataset.lfForm==='project'){const {item}=await request('/api/items','POST',{type:PROJECT,title:values.get('title'),body:'',bodyFormat:MARKDOWN,fields:{genre:values.get('genre'),goal:values.get('goal')?Number(values.get('goal')):0,stage:'active'}});formValues.delete('project');selected=item.id;await reload();select(item.id);}else await createChapter(items.find(x=>x.id===selected),values.get('title'),values.get('part'));}catch(error){notify(error.message,true);}finally{unlock();}};
  host.onchange=async event=>{
    const target=event.target;if(!target.matches('[data-lf-project],[data-lf-stage]')||busy)return;
    const moving=target.matches('[data-lf-project]'),item=items.find(x=>x.id===(moving?target.dataset.lfProject:target.dataset.lfStage)),value=target.value,unlock=lock();
    try{await request('/api/items/'+item.id,'PATCH',{expectedUpdated:item.updated,fieldChanges:moving?{project:value,position:Math.max(0,...orderedChapters(items,value).map(x=>Number(x.fields.position)||0))+1}:{stage:value}});await reload();}
    catch(error){notify(error.message,true);target.value=moving?item.fields.project:item.fields.stage||'draft';}finally{unlock();}
  };
  host.oninput=event=>{
    const form=event.target.closest('[data-lf-form]');if(form)formValues.set(formKey(form),Object.fromEntries(new FormData(form)));
    if(!event.target.matches('[data-lf-search]')||event.isComposing)return;const position=event.target.selectionStart;query=event.target.value;draw();const input=host.querySelector('[data-lf-search]');input.focus();input.setSelectionRange(position,position);
  };
  host.oncompositionend=event=>{if(event.target.matches('[data-lf-search]'))host.oninput(event);};
  draw();if(enabled)try{await reload();}catch(error){notify('著作加载失败：'+error.message,true);}
}
