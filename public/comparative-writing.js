import {escapeHtml as e} from './document-format.js';

// The named field is part of the existing private draft, including when this add-on is stopped.
export function mountComparison(form,{items,selected=[],enabled=false}) {
  let field=form.elements.discussionTargets;
  if(!field){field=document.createElement('input');field.type='hidden';field.name='discussionTargets';field.value=JSON.stringify(selected);form.append(field);}
  const read=()=>{try{const ids=JSON.parse(field.value);return Array.isArray(ids)?ids:[];}catch{return [];}};
  const works=new Map(items.filter(i=>i.id!==form.dataset.id&&i.type!=='liucang-questions/question').map(i=>[i.id,i]));
  const section=document.createElement('details');section.className='comparison-fold';
  section.innerHTML='<summary>讨论的作品 <span data-comparison-count></span></summary><div class="comparison-content"><p class="muted">可跨书籍、电影等类型关联，最多 20 部。正文引用仍由你自己决定。</p><ol data-comparison-selected></ol><div data-comparison-picker><label>查找讨论对象<input type="search" placeholder="名称、作者或版本…" data-comparison-search></label><div class="comparison-results" data-comparison-results></div></div><p data-comparison-status role="status"></p></div>';
  form.querySelector('.manuscript-settings').after(section);
  function render(){
    section.hidden=form.elements.type.value!=='liucang-essays/essay'||(!enabled&&!read().length);
    const ids=read();section.querySelector('[data-comparison-count]').textContent=ids.length?`· ${ids.length} 部`:'';
    section.querySelector('[data-comparison-selected]').innerHTML=ids.map((id,index)=>{const item=works.get(id);return `<li><div><strong>${e(item?.title||'作品已不在收藏中')}</strong><p>${e([item?.category,item?.fields?.author||item?.fields?.director,item?.fields?.edition||item?.fields?.year].filter(Boolean).join(' · '))}</p></div>${enabled?`<div><button type="button" class="button quiet" data-compare-up="${index}" aria-label="上移 ${e(item?.title)}" ${index?'':'disabled'}>↑</button><button type="button" class="button quiet" data-compare-remove="${index}" aria-label="移除 ${e(item?.title)}">移除</button></div>`:''}</li>`;}).join('')||'<li class="muted">尚未关联作品。</li>';
    section.querySelector('[data-comparison-picker]').hidden=!enabled;
    section.querySelector('[data-comparison-status]').textContent=enabled?'':'扩展已停用，已有关系保留。重新启用后可调整。';
    if(!enabled)return;
    const q=section.querySelector('input[type="search"]').value.trim().toLocaleLowerCase();
    const rows=[...works.values()].filter(i=>!ids.includes(i.id)&&[i.title,...Object.values(i.fields||{})].join(' ').toLocaleLowerCase().includes(q));
    section.querySelector('[data-comparison-results]').innerHTML=rows.slice(0,12).map(i=>`<button type="button" class="comparison-result" data-compare-add="${i.id}" ${ids.length>=20?'disabled':''}><strong>${e(i.title)}</strong><span>${e([i.category,i.fields?.author||i.fields?.director,i.fields?.edition||i.fields?.year].filter(Boolean).join(' · '))}</span><span>＋ 关联</span></button>`).join('')+(rows.length>12?'<p class="muted">还有更多作品，请输入关键词缩小范围。</p>':!rows.length?'<p class="muted">没有其他匹配作品。</p>':'');
  }
  section.addEventListener('input',render);
  section.addEventListener('click',event=>{
    const b=event.target.closest('button');if(!b||!enabled)return;const ids=read();
    if(b.dataset.compareAdd&&ids.length<20&&!ids.includes(b.dataset.compareAdd))ids.push(b.dataset.compareAdd);
    else if(b.hasAttribute('data-compare-remove'))ids.splice(Number(b.dataset.compareRemove),1);
    else if(b.hasAttribute('data-compare-up')){const i=Number(b.dataset.compareUp);if(i>0)[ids[i-1],ids[i]]=[ids[i],ids[i-1]];}
    else return;
    field.value=JSON.stringify(ids);render();form.writingDraft?.schedule();
  });
  form.refreshComparison=render;render();
}
