import test from 'node:test';
import assert from 'node:assert/strict';
import {mountQuestions} from '../public/questions.js';
import {mountLongform,PROJECT,CHAPTER} from '../public/longform.js';
import {mountResearch} from '../public/writing-workspace.js';
import {workspaceHost,WorkspaceFormData} from './helpers/workspace-dom.mjs';

const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const material=(target,note)=>({target,passageKey:'',note,title:target,category:'书籍',metadata:''});
const question=(id,materials=[])=>({id,type:'liucang-questions/question',title:id,updated:'2026-11-30',contentVersion:'v1',body:'',materials});
function globals(t){
  const originals=Object.fromEntries(['location','history','window','localStorage','FormData'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  Object.assign(globalThis,{location:{search:''},history:{replaceState(){}},window:{confirm:()=>true},localStorage:{getItem(){return null;},setItem(){}},FormData:WorkspaceFormData});
  t.after(()=>{for(const [key,descriptor] of Object.entries(originals))if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];});
}
const questionOptions=(items,request)=>({items,enabled:true,request,onNew(){},onEdit(){},onOpen(){},onWrite(){},onVersion(){},notify(){}});

test('reordering question materials saves every unfinished reason and clears the dirty state',async t=>{
  globals(t);const host=workspaceHost();let detail=question('q',[material('a','旧甲'),material('b','旧乙')]),sent;
  await mountQuestions(host,questionOptions([detail],async(_path,method,body)=>{if(method==='PUT'){sent=body;detail={...detail,contentVersion:'v2',materials:body.materials};}return {question:detail};}));
  host.querySelector('[data-question-note="0"]').value='新的甲';host.querySelector('[data-question-note="1"]').value='新的乙';
  assert.equal(host.hasUnsavedChanges(),true);
  await host.dispatch('click',host.querySelector('[data-question-action="up"][data-index="1"]'));
  assert.deepEqual(sent.materials.map(m=>[m.target,m.note]),[['b','新的乙'],['a','新的甲']]);
  assert.equal(sent.expectedContentVersion,'v1');assert.equal(host.hasUnsavedChanges(),false);
  assert.equal(host.querySelector('[data-question-action="up"][data-index="0"]').disabled,true);
});

test('failed question saves retain reasons and selection changes honor the leave guard',async t=>{
  globals(t);const host=workspaceHost(),detail=question('q',[material('a','旧甲')]);
  await mountQuestions(host,questionOptions([detail,question('other')],async(_path,method)=>{if(method==='PUT')throw Error('已有更新');return {question:detail};}));
  host.querySelector('[data-question-note="0"]').value='尚未保存';
  await host.dispatch('click',host.querySelector('[data-question-action="note"]'));
  assert.equal(host.querySelector('[data-question-note="0"]').value,'尚未保存');assert.equal(host.hasUnsavedChanges(),true);
  assert.equal(host.querySelector('[data-question-action="note"]').disabled,false);
  window.confirm=()=>false;await host.dispatch('click',host.querySelector('[data-question-action="select"][data-id="other"]'));
  assert.equal(host.querySelector('[data-question-note="0"]').value,'尚未保存');
});

test('question navigation ignores late loads, including failures',async t=>{
  globals(t);const host=workspaceHost(),a=deferred(),b=deferred();
  const mounted=mountQuestions(host,questionOptions([question('a'),question('b')],path=>path.endsWith('/a')?a.promise:b.promise));
  const switched=host.dispatch('click',host.querySelector('[data-question-action="select"][data-id="b"]'));
  b.resolve({question:question('b')});await switched;a.reject(Error('过期失败'));await mounted;
  assert.equal(host.querySelector('h2').textContent,'b');assert.ok(!host.textContent.includes('过期失败'));
});

test('longform search and chapter mutations preserve an unfinished chapter title and serialize writes',async t=>{
  globals(t);const host=workspaceHost(),items=[{id:'p',type:PROJECT,title:'书稿',fields:{},updated:'v1'}, {id:'c',type:CHAPTER,title:'一',fields:{project:'p',position:1},body:'正文',created:'2026-11-30',updated:'v1'}];
  const patch=deferred();let writes=0;
  await mountLongform(host,{items,enabled:true,account:'owner',request:async(path,method)=>{if(method==='PATCH'){writes++;await patch.promise;}return path==='/api/writing-drafts'?{drafts:[]}:{items};},onRefresh(){},onEdit(){},notify(){}});
  let input=host.querySelector('[data-lf-form="chapter"]').elements.namedItem('title');input.value='未完成的新章';await host.dispatch('input',input);
  const search=host.querySelector('[data-lf-search]');search.value='一';search.selectionStart=1;await host.dispatch('input',search);
  assert.equal(host.querySelector('[data-lf-form="chapter"]').elements.namedItem('title').value,'未完成的新章');
  const select=host.querySelector('[data-lf-stage]');select.value='revision';const first=host.dispatch('change',select);await host.dispatch('change',select);
  assert.equal(writes,1);assert.equal(select.disabled,true);patch.resolve();await first;
  assert.equal(host.querySelector('[data-lf-form="chapter"]').elements.namedItem('title').value,'未完成的新章');
});

test('research retains successful results on failure and ignores an obsolete response',async t=>{
  globals(t);const host=workspaceHost(),old=deferred(),newer=deferred();let count=0;
  mountResearch(host,{request:async()=>{count++;if(count===1)return {results:[{title:'保留的资料',source:'https://example.org',provider:'Crossref'}],page:1,more:true};if(count===2)throw Error('暂时断网');return count===3?old.promise:newer.promise;},notify(){}});
  const form=host.querySelector('[data-research-form="papers"]');await host.dispatch('submit',form);await host.dispatch('submit',form);
  assert.ok(host.querySelector('[data-research-results]').textContent.includes('保留的资料'));
  const first=host.dispatch('submit',form),second=host.dispatch('submit',form);
  newer.resolve({results:[{title:'最新资料',source:'https://example.org'}],page:1,more:false});await second;
  old.resolve({results:[{title:'过期资料',source:'https://example.org'}],page:1,more:false});await first;
  assert.ok(host.querySelector('[data-research-results]').textContent.includes('最新资料'));assert.ok(!host.textContent.includes('过期资料'));
});
