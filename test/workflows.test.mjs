import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { PALETTES } from '../public/preferences.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const official = name => JSON.parse(readFileSync(new URL(`../plugins/${name}.json`, import.meta.url), 'utf8'));

async function start(t) {
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/server.mjs'], {
    cwd: root, env: { ...process.env, LIUCANG_DB: ':memory:', LIUCANG_HOST: '127.0.0.1', LIUCANG_ALLOWED_HOSTS: '127.0.0.1',
      LIUCANG_PORT: '0', LIUCANG_SECURE_COOKIE: '0', LIUCANG_TMDB_READ_TOKEN: '' }, windowsHide: true,
  });
  child.stderr.resume();
  const closed = once(child, 'close');
  t.after(async () => { child.kill(); await closed; });
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', code => reject(new Error(`Test server exited with ${code}`)));
    child.stdout.setEncoding('utf8');
    let output = '';
    child.stdout.on('data', value => {
      output += value;
      const match = /http:\/\/127\.0\.0\.1:\d+/.exec(output);
      if (match) resolve(match[0]);
    });
  });
}

function client(base, initialCookie = '') {
  let cookie = initialCookie;
  const call = async (path, method = 'GET', data, expected = 200, token) => {
    const response = await fetch(base + path, { method, headers: {
      ...(data === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    }, body: data === undefined ? undefined : JSON.stringify(data), signal: AbortSignal.timeout(5000) });
    cookie = response.headers.get('Set-Cookie')?.split(';')[0] ?? cookie;
    const text = await response.text();
    assert.equal(response.status, expected, `${method} ${path}: ${response.status} ${text.slice(0, 300)}`);
    return JSON.parse(text);
  };
  call.onAnotherDevice = () => client(base, cookie);
  call.download = path => fetch(base + path, { headers: { Cookie: cookie }, signal: AbortSignal.timeout(5000) });
  return call;
}

const register = async (call, handle) => (await call('/api/session', 'POST', { action: 'register', handle, password: 'test-passphrase-only' }, 201)).user;
const create = async (call, body) => (await call('/api/items', 'POST', body, 201)).item;
const install = (call, id) => call(`/api/plugins/catalog/${id}`, 'POST', {withCompanions:true}, 201);
const owns = async (call, id) => (await call('/api/items')).items.find(item => item.id === id);

test('every shipped package participates in the same isolated account lifecycle, including legacy writing', async t => {
  const base = await start(t), a = client(base), other = client(base);
  await register(a, 'catalog-author'); await register(other, 'catalog-reader');
  const { catalog, officialIds } = await a('/api/plugins');
  assert.equal(catalog.length, 23);
  assert.ok(!catalog.some(p => p.id === 'liucang-writing') && officialIds.includes('liucang-writing'));
  const initial = await other('/api/plugins/runtime');
  const revision = (await a('/api/plugins/liucang-books/companions')).revision;
  await a('/api/plugins/catalog/liucang-films', 'POST', {}, 201);
  await a('/api/plugins/catalog/liucang-books', 'POST', {revision,withCompanions:true}, 409);
  assert.equal((await a('/api/plugins')).plugins.length, 1);
  for (const id of officialIds.filter(id => id !== 'liucang-films'))
    await a('/api/plugins/catalog/' + id, 'POST', {}, 201);
  assert.equal((await a('/api/plugins')).catalog.find(p=>p.id==='liucang-writing').legacy,true);
  assert.ok(!(await other('/api/plugins')).catalog.some(p=>p.legacy));
  const item = await create(a, { title:'保留的书', type:'liucang-books/book', body:'我的原文', fields:{author:'原作者'} });
  const saved = await owns(a,item.id);
  const baseline = await a('/api/plugins/runtime');
  assert.deepEqual(new Set(baseline.plugins.map(p => p.plugin)),new Set(officialIds));
  assert.ok(baseline.plugins.every(p => p.status === 'ready'));
  const related = (await a('/api/plugins/liucang-douban/companions')).related;
  assert.ok(['liucang-books','liucang-films','liucang-music'].every(id => related.some(p => p.id === id && !p.required)));
  for (const id of officialIds) {
    const plan = await a('/api/plugins/plan','POST',{pluginId:id,enabled:false});
    await a('/api/plugins/' + id,'PATCH',{enabled:false,revision:plan.revision});
    const runtime = await a('/api/plugins/runtime');
    assert.equal(runtime.plugins.find(p => p.plugin === id).status,'disabled',id);
    assert.ok(runtime.contributions.filter(c => c.plugin === id).every(c => !c.enabled),id);
    if (id === 'liucang-books') assert.equal((await owns(a,item.id)).body,saved.body);
    await a('/api/plugins/' + id,'PATCH',{enabled:true,revision:runtime.revision});
  }
  assert.deepEqual(await a('/api/plugins/runtime'),baseline);
  assert.deepEqual(await owns(a,item.id),saved);
  assert.deepEqual(await other('/api/plugins/runtime'),initial);
});

test('question pages collect cross-type sources and exact passages privately with opt-in, concurrency and stopped read access',async t=>{
  const base=await start(t),a=client(base),b=client(base),anonymous=client(base);
  await register(a,'question-author');await register(b,'question-other');
  for(const id of ['liucang-books','liucang-films','liucang-articles'])await a('/api/plugins/catalog/'+id,'POST',undefined,201);
  assert.ok(!(await a('/api/plugins')).plugins.some(p=>['liucang-questions','liucang-comparative-writing'].includes(p.id)));
  await a('/api/items','POST',{title:'不能建立问题',type:'liucang-questions/question'},400);
  await a('/api/plugins/catalog/liucang-questions','POST',undefined,201);
  const book=await create(a,{title:'同名书',type:'liucang-books/book',fields:{edition:'甲版'}}),other=await create(a,{title:'同名书',type:'liucang-books/book',fields:{edition:'乙版'}});
  const film=await create(a,{title:'同名电影',type:'liucang-films/film'}),article=await create(a,{title:'一篇资料',type:'liucang-articles/article'});
  const note=await a(`/api/books/${book.id}/reading-writings`,'POST',{title:'旧批注',kind:'thought',body:'当时的判断',bodyFormat:'plain@1',chapter:'第三章',page:'37',quote:'待解释的原文'},201);
  const q=await create(a,{title:'为什么重复会改变理解？',type:'liucang-questions/question',body:'先保持这个问题开放。',bodyFormat:'markdown@1'});
  const path='/api/questions/'+q.id;
  const refs=[{target:book.id,note:'文本中的重复'},{target:film.id,note:'影像中的重复'},{target:article.id,note:'另一种解释'},{target:note.id,passageKey:note.id+':quote',note:'具体证据'}];
  let view=(await a(path,'PUT',{expectedContentVersion:q.contentVersion,materials:refs})).question;
  assert.equal(view.materials.length,4);assert.equal(view.materials[3].passage.text,'待解释的原文');assert.ok(view.materials[3].passage.locator.includes('37'));assert.ok(view.materials[3].passage.bibliography.includes('甲版'));
  assert.ok(!view.materials.some(m=>m.target===other.id));
  assert.equal((await a('/api/items/'+book.id+'/links')).questionPages[0].id,q.id);
  assert.equal((await a('/api/items/'+note.id+'/links')).questionPages[0].id,q.id);
  await a(path,'PUT',{expectedContentVersion:q.contentVersion,materials:[]},409);
  await a('/api/items/'+q.id,'PATCH',{body:'不能覆盖材料整理',expectedContentVersion:q.contentVersion},409);
  await b(path,'GET',undefined,404);await anonymous(path,'GET',undefined,401);await anonymous('/api/items/'+q.id+'/read','GET',undefined,404);
  await a('/api/items/'+q.id,'PATCH',{visibility:'public'},400);await a('/api/items/'+q.id+'/shares','POST',{},409);
  await a(path,'PUT',{expectedContentVersion:view.contentVersion,materials:[refs[0],refs[0]]},400);
  const foreign=await create(b,{title:'他人的材料'});await a(path,'PUT',{expectedContentVersion:view.contentVersion,materials:[{target:foreign.id}]},400);
  await a(`/api/reading-writings/${note.id}`,'PATCH',{quote:''});
  view=(await a(path)).question;assert.equal(view.materials[3].missing,true);
  view=(await a(path,'PUT',{expectedContentVersion:view.contentVersion,materials:[...view.materials].reverse()})).question;
  assert.equal(view.materials[0].target,note.id);assert.equal(view.materials[0].missing,true);
  await a('/api/plugins/liucang-questions','PATCH',{enabled:false});assert.equal((await a(path)).question.materials.length,4);
  await a(path,'PUT',{expectedContentVersion:view.contentVersion,materials:[]},409);await a('/api/items/'+q.id,'PATCH',{body:'停用不能写'},409);
  const archive=await a('/api/library/relations?reading=1');assert.equal(archive.questionMaterials.length,4);
  await a('/api/items/'+film.id,'DELETE');assert.equal((await a(path)).question.materials.length,3);
});

test('comparative writing preserves ordered works, private drafts, single-work reviews and existing links when stopped',async t=>{
  const base=await start(t),a=client(base),b=client(base),anonymous=client(base);
  await register(a,'comparison-author');await register(b,'comparison-other');
  for(const id of ['liucang-books','liucang-films','liucang-essays'])await a('/api/plugins/catalog/'+id,'POST',undefined,201);
  const book=await create(a,{title:'书甲',type:'liucang-books/book'}),film=await create(a,{title:'电影乙',type:'liucang-films/film'});
  await a('/api/items','POST',{title:'未启用的比较',type:'liucang-essays/essay',discussionTargets:[book.id]},409);
  await a('/api/plugins/catalog/liucang-comparative-writing','POST',undefined,201);
  const essay=await create(a,{title:'两种重复',type:'liucang-essays/essay',body:'从差异提出判断。',fields:{kind:'article'},discussionTargets:[film.id,book.id],visibility:'public'});
  assert.deepEqual(essay.discussionTargets,[film.id,book.id]);
  assert.deepEqual((await a('/api/items/'+essay.id+'/links')).discussionWorks.map(i=>i.id),[film.id,book.id]);
  assert.equal((await a('/api/items/'+book.id+'/links')).discussedBy[0].id,essay.id);
  assert.deepEqual((await anonymous('/api/items/'+essay.id+'/read')).item.discussionTargets,[]);
  assert.deepEqual((await b('/api/items/'+essay.id+'/read')).item.discussionTargets,[]);
  const review=await create(a,{title:'单部书评仍然成立',type:'liucang-essays/essay',fields:{kind:'book-review'},reviewTarget:book.id,discussionTargets:[book.id,film.id]});
  assert.equal(review.reviewTarget,book.id);assert.equal(review.discussionTargets.length,2);
  await a('/api/items/'+essay.id,'PATCH',{discussionTargets:[book.id,book.id]},400);
  await a('/api/items/'+essay.id,'PATCH',{discussionTargets:[essay.id]},400);
  const foreign=await create(b,{title:'别人作品'});await a('/api/items/'+essay.id,'PATCH',{discussionTargets:[foreign.id]},400);
  await a('/api/items/'+essay.id,'PATCH',{discussionTargets:Array.from({length:21},(_,i)=>String(i))},400);
  const changed=(await a('/api/items/'+essay.id,'PATCH',{expectedContentVersion:essay.contentVersion,discussionTargets:[book.id,film.id]})).item;
  await a('/api/items/'+essay.id,'PATCH',{expectedContentVersion:essay.contentVersion,body:'不能覆盖',discussionTargets:[]},409);
  const draftId=crypto.randomUUID(),values={title:'尚未完成的比较',body:'还在思考',bodyFormat:'markdown@1',type:'liucang-essays/essay',discussionTargets:JSON.stringify([book.id,film.id]),questionContext:JSON.stringify({id:book.id,materials:[{id:book.id,title:book.title}]})};
  await a('/api/writing-drafts/'+draftId,'PUT',{revision:0,payload:{form:'item',item:essay.id,book:'',values}});
  assert.deepEqual(JSON.parse((await a('/api/writing-drafts/'+draftId)).draft.payload.values.discussionTargets),[book.id,film.id]);
  await a('/api/plugins/liucang-comparative-writing','PATCH',{enabled:false});
  const saved=(await a('/api/items/'+essay.id,'PATCH',{body:'扩展停用后仍能修改正文',expectedContentVersion:changed.contentVersion})).item;
  assert.deepEqual(saved.discussionTargets,[book.id,film.id]);await a('/api/items/'+essay.id,'PATCH',{discussionTargets:[]},409);
  assert.equal((await a('/api/library/relations?reading=1')).writingDiscussions.length,4);
  await a('/api/items/'+film.id,'DELETE');assert.deepEqual((await owns(a,essay.id)).discussionTargets,[book.id]);
  await a('/api/plugins/liucang-comparative-writing','PATCH',{enabled:true});
  await a('/api/items/'+essay.id,'PATCH',{discussionTargets:[]});assert.equal((await a('/api/items/'+book.id+'/links')).discussedBy.length,1);
});
const friends = async (a, b, owner, guest) => {
  await a('/api/people', 'POST', { handle: guest.handle }, 201);
  await b(`/api/people/${owner.id}`, 'PATCH');
};

test('material search locates full notes, originals and viewings with private pagination and edition provenance',async t=>{
  const base=await start(t),a=client(base),b=client(base),anonymous=client(base);
  await Promise.all([register(a,'material-writer'),register(b,'material-outsider')]);
  await install(a,'liucang-books');await install(a,'liucang-films');
  const book=await create(a,{title:'同名作品',type:'liucang-books/book',fields:{author:'某作者',edition:'甲版'},body:'书的正文'});
  const other=await create(a,{title:'同名作品',type:'liucang-books/book',fields:{edition:'乙版'}});
  const long='开篇'.repeat(300)+'重新理解人物的判断';
  const note=await a(`/api/books/${book.id}/reading-writings`,'POST',{title:'阅读想法',kind:'thought',body:long,bodyFormat:'plain@1',chapter:'第二章',page:'42–43',quote:'同一个问题有不同的理解'},201);
  const film=await create(a,{title:'回望银幕',type:'liucang-films/film'});
  await a(`/api/films/${film.id}/viewings`,'POST',{date:'2026-11-29',venue:'放映厅',edition:'修复版',note:'镜头里的反复出现'},201);
  const results=await a('/api/writing-materials?query='+encodeURIComponent('人物 判断'));
  assert.equal(results.total,1);assert.equal(results.results[0].id,note.id);assert.ok(results.results[0].snippet.includes('判断'));assert.equal(results.results[0].parent.id,book.id);
  const detail=(await a('/api/writing-materials/'+note.id)).material;
  assert.equal(detail.passages[0].text,long);assert.ok(detail.passages[0].bibliography.includes('甲版'));assert.ok(detail.passages[0].locator.includes('42–43'));
  assert.equal((await a('/api/writing-materials/'+book.id)).material.passages.find(p=>p.id===note.id).text,long);
  assert.ok(!(await a('/api/writing-materials/'+other.id)).material.passages.some(p=>p.id===note.id));
  assert.equal((await a('/api/writing-materials?query='+encodeURIComponent('不同的理解'))).results[0].key,note.id+':quote');
  assert.equal((await a('/api/writing-materials?query='+encodeURIComponent('反复出现'))).results[0].id,film.id);
  assert.equal((await a('/api/writing-materials?query='+encodeURIComponent('判断')+'&exclude='+note.id)).total,0);
  const first=await a('/api/writing-materials?limit=1'),second=await a('/api/writing-materials?limit=1&offset=1');assert.notEqual(first.results[0].id,second.results[0].id);
  assert.equal((await b('/api/writing-materials?query='+encodeURIComponent('理解'))).total,0);
  await b('/api/writing-materials/'+note.id,'GET',undefined,404);await anonymous('/api/writing-materials','GET',undefined,401);
  await a('/api/writing-materials?limit=999','GET',undefined,400);
  await a(`/api/reading-writings/${note.id}`,'PATCH',{page:'88',body:'修改后的判断'});
  const context=(await a(`/api/items/${note.id}/read`)).readingContext;assert.equal(context.chapter,'第二章');assert.equal(context.quote,'同一个问题有不同的理解');assert.equal(context.kind,'thought');assert.equal(context.page,'88');
  await a(`/api/reading-writings/${note.id}`,'PATCH',{chapter:'超'.repeat(151),body:'不能覆盖'},400);
  assert.equal((await a(`/api/items/${note.id}/read`)).item.body,'修改后的判断');
  const draft=crypto.randomUUID();await a('/api/writing-drafts/'+draft,'PUT',{revision:0,payload:{form:'reading-writing',item:note.id,book:book.id,values:{title:'草稿',body:'待写',bodyFormat:'plain@1',chapter:'第三章',page:'99',quote:'原'.repeat(4000)}}});
  assert.equal((await a('/api/writing-drafts/'+draft)).draft.payload.values.quote.length,4000);
});

test('material scopes and source-only edits preserve full originals, reject conflicts and isolate owners',async t=>{
  const base=await start(t),a=client(base),b=client(base);
  await Promise.all([register(a,'source-writer'),register(b,'source-stranger')]);await install(a,'liucang-books');await install(a,'liucang-films');
  const book=await create(a,{title:'同题',type:'liucang-books/book',body:'旧理解'});
  const note=await a(`/api/books/${book.id}/reading-writings`,'POST',{title:'思考',kind:'thought',body:'自己的理解',bodyFormat:'plain@1',chapter:'第一章',quote:'原文里的理解'},201);
  await create(a,{title:'引用记录',type:'liucang-books/book',body:'这篇文字曾提到思考'});
  assert.equal((await a('/api/writing-materials?query='+encodeURIComponent('思考'))).results[0].id,note.id);
  const film=await create(a,{title:'同题',type:'liucang-films/film'});
  await a(`/api/films/${film.id}/viewings`,'POST',{date:'2026-11-29',note:'观影时的理解'},201);
  const query=scope=>a('/api/writing-materials?query='+encodeURIComponent('理解')+'&scope='+scope);
  assert.deepEqual((await query('original')).results.map(r=>r.key),[note.id+':quote']);
  assert.equal((await query('notes')).total,2);assert.equal((await query('viewing')).total,1);
  await a('/api/writing-materials?scope=unsafe','GET',undefined,400);
  const initial=(await a('/api/writing-materials/'+book.id)).material.sources[note.id];assert.equal(initial.chapter,'第一章');
  const path='/api/writing-materials/'+note.id+'/source';
  const result=await a(path,'PATCH',{...initial,chapter:'第二章',page:'12–13'});assert.notEqual(result.source.version,initial.version);
  const saved=await a('/api/items/'+note.id+'/read');assert.equal(saved.item.body,'自己的理解');assert.equal(saved.readingContext.quote,'原文里的理解');assert.equal(saved.readingContext.kind,'thought');assert.equal(saved.readingContext.page,'12–13');
  await a(path,'PATCH',{...initial,page:'不能覆盖'},409);
  await b(path,'PATCH',{...initial,page:'非法'},404);
  await a(path,'PATCH',{...result.source,body:'不能改正文'},400);
  await a(path,'PATCH',{...result.source,chapter:'过'.repeat(151)},400);
  assert.equal((await a('/api/items/'+note.id+'/read')).readingContext.chapter,'第二章');
  assert.equal((await a('/api/items/'+note.id+'/read')).item.body,'自己的理解');
  // Imported kind, quote and source-specific fields survive a location-only edit.
  const imported={provider:'weread',externalId:'source-1',bookId:'book:test',bookTitle:'原版书',title:'导入想法',body:'导入正文',writingKind:'thought',chapter:'旧章节',quote:'导入原句'};
  await a('/api/imports/writings/commit','POST',{records:[imported]},201);
  const entry=(await a('/api/reading-writings')).writings.find(row=>row.title===imported.title);
  const source=(await a('/api/writing-materials/'+entry.id)).material.sources[entry.id];
  await a('/api/writing-materials/'+entry.id+'/source','PATCH',{...source,page:'34'});
  const context=(await a('/api/items/'+entry.id+'/read')).readingContext;assert.equal(context.kind,'thought');assert.equal(context.quote,'导入原句');assert.equal(context.bookTitle,'原版书');assert.equal(context.page,'34');
});

test('history is opt-in, records formal changes, protects old drafts and keeps snapshots private',async t=>{
  const base=await start(t),a=client(base),b=client(base);await Promise.all([register(a,'history-writer'),register(b,'history-other')]);
  await a('/api/plugins/catalog/liucang-essays','POST',undefined,201);
  assert.deepEqual((await a('/api/plugins')).plugins.map(p=>p.id),['liucang-essays']);
  const item=await create(a,{type:'liucang-essays/essay',title:'第一稿',body:'最初的判断',bodyFormat:'markdown@1',fields:{kind:'article'}});
  const path='/api/items/'+item.id+'/history';await a(path,'GET',undefined,409);
  await a('/api/items/'+item.id,'PATCH',{body:'安装前的最后理解'});
  await a('/api/plugins/catalog/liucang-writing-history','POST',undefined,201);
  const before=await owns(a,item.id);
  const next=(await a('/api/items/'+item.id,'PATCH',{title:'第二稿',body:'经过阅读后的新判断',expectedContentVersion:before.contentVersion})).item;
  let list=await a(path);assert.equal(list.total,2);
  const old=(await a(path+'/'+list.versions.at(-1).id)).version;assert.equal(old.body,'安装前的最后理解');assert.equal(old.title,'第一稿');
  await a('/api/items/'+item.id,'PATCH',{body:'不能覆盖',expectedContentVersion:before.contentVersion},409);
  await a('/api/items/'+item.id,'PATCH',{body:next.body});assert.equal((await a(path)).total,2);
  const restored=(await a('/api/items/'+item.id,'PATCH',{title:old.title,body:old.body,expectedContentVersion:(await owns(a,item.id)).contentVersion})).item;
  assert.equal((await a(path)).total,3);assert.equal(restored.visibility,'private');
  assert.equal((await a(path+'/archive')).versions.length,3);
  await a('/api/plugins/liucang-writing-history','PATCH',{enabled:false});await a('/api/items/'+item.id,'PATCH',{body:'停用期间的修改'});await a(path,'GET',undefined,409);
  await a('/api/plugins/liucang-writing-history','PATCH',{enabled:true});
  assert.equal((await a(path)).total,4);assert.equal((await a(path+'/'+old.id)).version.body,old.body);
  await a('/api/plugins/catalog/liucang-writing-history','POST',undefined,409);
  await b('/api/plugins/catalog/liucang-writing-history','POST',undefined,201);await b(path,'GET',undefined,404);await b(path+'/'+old.id,'GET',undefined,404);
});

test('later addenda append without rewriting old judgments, retain anchors and round-trip private drafts',async t=>{
  const base=await start(t),a=client(base),b=client(base);await Promise.all([register(a,'later-writer'),register(b,'later-other')]);
  await a('/api/plugins/catalog/liucang-books','POST',undefined,201);assert.equal((await a('/api/plugins')).plugins.length,1);
  const book=await create(a,{title:'重读之书',type:'liucang-books/book'});
  const note=await a('/api/books/'+book.id+'/reading-writings','POST',{title:'原来的判断',kind:'thought',body:'我当时认同这个人物',bodyFormat:'plain@1',chapter:'第一章',quote:'原书的一段话'},201);
  const path='/api/reading-writings/'+note.id+'/addenda',anchor=await a(path),key=crypto.randomUUID();
  await a(path,'POST',{id:key,body:'现在我有所保留',anchorVersion:anchor.anchorVersion},409);
  await a('/api/plugins/catalog/liucang-reading-addenda','POST',undefined,201);
  await a(path,'POST',{id:key,body:'现在我有所保留',anchorVersion:anchor.anchorVersion},201);
  await a(path,'POST',{id:key,body:'现在我有所保留',anchorVersion:anchor.anchorVersion},201);
  const entries=(await a(path)).addenda;assert.equal(entries.length,1);assert.equal(entries[0].anchorBody,'我当时认同这个人物');assert.equal(entries[0].anchorContext.quote,'原书的一段话');assert.ok(entries[0].created);
  assert.equal((await a('/api/items/'+note.id+'/read')).item.body,'我当时认同这个人物');
  await a('/api/reading-writings/'+note.id,'PATCH',{body:'重新修订了原批注'});
  await a(path,'POST',{id:crypto.randomUUID(),body:'以旧稿为准的过期回应',anchorVersion:anchor.anchorVersion},409);
  assert.equal((await a(path)).addenda[0].anchorBody,'我当时认同这个人物');
  assert.equal((await a('/api/writing-materials?query='+encodeURIComponent('现在我有所保留'))).results[0].label.startsWith('后来补记'),true);
  const draft=crypto.randomUUID();await a('/api/writing-drafts/'+draft,'PUT',{revision:0,payload:{form:'reading-addendum',item:note.id,book:book.id,values:{title:'后来补记',body:'尚未写完的理解',bodyFormat:'plain@1',addendumKey:crypto.randomUUID(),anchorVersion:(await a(path)).anchorVersion}}});
  assert.equal((await a('/api/writing-drafts/'+draft)).draft.payload.values.body,'尚未写完的理解');
  await a('/api/plugins/liucang-reading-addenda','PATCH',{enabled:false});assert.equal((await a(path)).addenda.length,1);
  await a(path,'POST',{id:crypto.randomUUID(),body:'停用不能追加',anchorVersion:(await a(path)).anchorVersion},409);
  await b(path,'GET',undefined,404);const exported=await a('/api/library/relations?reading=1');assert.equal(exported.readingAddenda.length,1);
});

test('plugin runtime endpoints, semantic companion installs and revision-safe activation remain account-local', async t=>{
  const base=await start(t),a=client(base),b=client(base);
  await Promise.all([register(a,'runtime-author'),register(b,'runtime-reader')]);
  const draft=JSON.parse(readFileSync(new URL('../examples/personal-film-notes.json',import.meta.url),'utf8'));
  await a('/api/plugins','POST',draft,201);
  const item=await create(a,{type:'personal-film-notes/screening',title:'完全合成的电影',body:'原有笔记',fields:{maker:'虚构导演',year:2026,judgement:'return'}});
  const preview=await a('/api/plugins/validate','POST',{draft:{...draft,id:'another-custom'}});
  assert.equal(preview.runtime.plugins.find(p=>p.plugin==='another-custom').status,'ready');
  assert(preview.diagnostics.some(d=>d.code==='optional-dependency-unavailable'));
  const plan=await a('/api/plugins/personal-film-notes/companions');
  assert.deepEqual(plan.install.map(p=>p.id),['liucang-documents','liucang-douban']);
  assert.equal((await a('/api/plugins')).plugins.length,1);
  await a('/api/plugins/personal-film-notes/companions','POST',{revision:plan.revision});
  await a('/api/plugins/personal-film-notes/companions','POST',{revision:plan.revision},409);
  const runtime=await a('/api/plugins/runtime');assert.equal(runtime.plugins.length,3);
  assert.equal(runtime.contributions.some(c=>Object.hasOwn(c,'code')),false);
  assert.deepEqual((await b('/api/plugins/runtime')).plugins,[]);
  await b('/api/plugins/personal-film-notes/companions','GET',undefined,404);
  const script={manifestVersion:2,id:'depends-on-search',name:'依赖搜索',version:'1.0.0',requires:[{contract:'host.capability@1',capability:'douban'}],contributes:[{contract:'utility.script@1',id:'run',name:'运行',code:'return input;'}]};
  await a('/api/plugins','POST',script,201);
  const off=await a('/api/plugins/plan','POST',{pluginId:'liucang-douban',enabled:false});assert.deepEqual(off.blocked,['depends-on-search']);
  await a('/api/plugins/liucang-documents','PATCH',{enabled:false});
  await a('/api/plugins/liucang-douban','PATCH',{enabled:false,revision:off.revision},409);
  const fresh=await a('/api/plugins/plan','POST',{pluginId:'liucang-douban',enabled:false});
  await a('/api/plugins/liucang-douban','PATCH',{enabled:false,revision:fresh.revision});
  await a('/api/tools/prepare','POST',{key:'depends-on-search/run'},409);
  assert.equal((await a('/api/plugins/runtime')).plugins.find(p=>p.plugin===draft.id).status,'ready');
  assert.equal((await owns(a,item.id)).body,'原有笔记');
  const suggestions=await a('/api/plugins/personal-film-notes/companions');assert.equal(suggestions.install.length,0);assert.equal(suggestions.existing.filter(p=>!p.enabled).length,2);
  assert.equal((await a('/api/plugins/contracts')).rules.contractVersions,'exact');
  for(const path of ['/plugin-dependencies.js','/plugin-companions.js','/plugin-variants.js','/plugin-contracts.js','/plugin-inspector.js','/plugin-matching.js','/examples/personal-film-notes.json'])assert.equal((await fetch(base+path)).status,200,path);
});

test('optional tools respect account boundaries, local imports and dependency lifecycle', async t => {
  const base = await start(t);
  const a = client(base), b = client(base);
  await Promise.all([register(a, 'capability-author'), register(b, 'capability-other')]);
  await a('/api/plugins/catalog/liucang-books', 'POST', { withCompanions: false }, 201);
  assert.deepEqual((await a('/api/plugins')).plugins.map(entry => entry.id), ['liucang-books']);
  const blocked = await a('/api/catalog/search', 'POST', { type: 'liucang-books/book', provider: 'douban', query: '书' }, 409);
  assert.equal(blocked.requiredPlugin, 'liucang-douban');
  await install(a, 'liucang-douban');
  await a('/api/plugins/liucang-douban', 'PATCH', { enabled: false });
  await install(a, 'liucang-films');
  assert.equal((await a('/api/plugins')).plugins.find(entry => entry.id === 'liucang-douban').enabled, false);
  assert.deepEqual((await b('/api/plugins')).plugins, []);
  const record = { externalId: '801', title: '保留原文', note: '第一版笔记', status: 'done' };
  await a('/api/imports/commit', 'POST', { kind: 'book', provider: 'douban', records: [record] }, 201);
  const book = (await a('/api/items')).items.find(item => item.title === record.title);
  await a(`/api/items/${book.id}`, 'PATCH', { body: '修改后的私人笔记', fieldChanges: { rating: 's' } });
  await a('/api/imports/commit', 'POST', { kind: 'book', provider: 'douban', records: [{ ...record, note: '不能覆盖' }] }, 201);
  const saved = await owns(a, book.id);
  assert.equal(saved.body, '修改后的私人笔记');
  assert.equal(saved.fields.rating, 's');
  assert.equal((await a('/api/items')).items.filter(item => item.title === record.title).length, 1);
  await a('/api/imports/enrich', 'POST', { kind: 'book', ids: [book.id], lookup: true }, 409);
  await a('/api/plugins/liucang-ticket-ocr', 'PATCH', { enabled: false });
  await a('/api/tickets/ocr', 'POST', {}, 409);
  await a('/api/imports/preview', 'POST', { kind: 'book', provider: 'reading', apiKey: 'test-placeholder-not-a-key' }, 409);
  const tool = { manifestVersion: 2, id: 'private-tool', name: '私人工具', version: '1.0.0',
    requires: [{ contract: 'host.capability@1', plugin: 'liucang-douban' }],
    contributes: [{ contract: 'utility.script@1', id: 'run', name: '转换', code: 'return input.toUpperCase();' }] };
  await a('/api/plugins', 'POST', tool, 201);
  await a('/api/tools/prepare', 'POST', { key: 'private-tool/run' }, 409);
  await a('/api/plugins/liucang-douban', 'PATCH', { enabled: true });
  assert.equal((await a('/api/tools/prepare', 'POST', { key: 'private-tool/run' })).tool.code, tool.contributes[0].code);
  await b('/api/tools/prepare', 'POST', { key: 'private-tool/run' }, 409);
  await a('/api/plugins/private-tool', 'PATCH', { enabled: false });
  await a('/api/tools/prepare', 'POST', { key: 'private-tool/run' }, 409);
  const sandbox = await fetch(base + '/tool-sandbox.html');
  assert.equal(sandbox.status, 200);
  assert.match(sandbox.headers.get('content-security-policy'), /sandbox allow-scripts/);
  assert.match(sandbox.headers.get('content-security-policy'), /connect-src 'none'/);
  assert.doesNotMatch(sandbox.headers.get('content-security-policy'), /allow-same-origin/);
});

test('import sources render from saved metadata and old records can backfill without changing personal fields', async t => {
  const base = await start(t);
  const a = client(base);
  const b = client(base);
  await Promise.all([register(a, 'import-original'), register(b, 'import-other')]);
  await Promise.all([install(a, 'liucang-books'), install(b, 'liucang-books')]);
  const book = await create(a, { title: '留在本地的书', type: 'liucang-books/book', body: '我的笔记', fields: { author: '我的版本作者', rating: 'a' },
    catalogRef: { provider: 'douban', id: '42', title: '豆瓣版', facts: { creator: '资料库作者', edition: '出版社' } } });
  const sources = (await a(`/api/items/${book.id}/links`)).catalogRefs;
  assert.equal(sources[0].url, 'https://book.douban.com/subject/42/');
  assert.deepEqual(sources[0].facts, { creator: '资料库作者', edition: '出版社' });
  await a('/api/imports/commit', 'POST', { provider: 'weread', kind: 'book', records: [{ title: '旧书架', externalId: 'book:124',
    source: 'https://weread.qq.com/web/reader/example', status: 'active', note: '自己的书评', creator: '保留作者' }] }, 201);
  const imported = (await a('/api/imports/enrich?kind=book')).entries[0];
  assert.equal(imported.provider, 'weread');
  assert.deepEqual((await b('/api/imports/enrich?kind=book')).entries, []);
  assert.deepEqual(await b('/api/imports/enrich', 'POST', { kind: 'book', ids: [imported.id], lookup: false }), { checked: 0, updated: 0, coversAdded: 0, coversMissing: 0 });
  assert.deepEqual(await a('/api/imports/enrich', 'POST', { kind: 'book', ids: [imported.id], lookup: false }), { checked: 1, updated: 0, coversAdded: 0, coversMissing: 1 });
  const after = await owns(a, imported.id);
  assert.equal(after.body, '自己的书评');
  assert.equal(after.fields.author, '保留作者');
  assert.equal(after.status, 'active');
  const chosen = { provider: 'douban', id: '91', title: '所选书籍版本', facts: { isbn: '9780140328721', creator: '资料库作者' } };
  const selected = (await a(`/api/items/${imported.id}`, 'PATCH', { catalogBlankOnly: true, catalogRefs: [chosen],
    fieldChanges: { author: '资料库作者', isbn: '9780140328721', rating: 's' }, body: '不走正文编辑' })).item;
  assert.equal(selected.body, '自己的书评');
  assert.equal(selected.fields.author, '保留作者');
  assert.equal(selected.fields.isbn, '9780140328721');
  assert.equal(selected.fields.rating, undefined);
  const wrong = { ...chosen, id: '92', facts: { isbn: '9787100171144' } };
  await a(`/api/items/${imported.id}`, 'PATCH', { catalogBlankOnly: true, catalogRefs: [wrong] }, 409);
});

test('reading records stay inside exact book editions, preserve edits and remain private', async t => {
  const base = await start(t);
  const a = client(base);
  const b = client(base);
  await Promise.all([register(a, 'writing-owner'), register(b, 'writing-other')]);
  await Promise.all([install(a, 'liucang-books'), install(b, 'liucang-books')]);
  const type = 'liucang-books/book';
  const note = { provider: 'weread', externalId: '100', bookId: 'book:7', bookTitle: '同名书', title: '想法', body: '原来写的想法', date: '2026-01-01' };
  const review = { provider: 'douban', externalId: '100', bookId: '60', bookTitle: '同名书', title: '我的长评', body: '原来写的长评' };
  const save = (call, records) => call('/api/imports/writings/commit', 'POST', { records }, 201);
  assert.deepEqual(await save(a, [note, review]), { imported: 2, duplicates: 0 });
  assert.deepEqual((await a('/api/items')).items, []);
  assert.equal((await a('/api/items')).unassignedReadingCount, 2);
  assert.ok(!(await a('/api/plugins')).plugins.some(plugin => plugin.id === 'liucang-essays'));
  const saved = (await a('/api/reading-writings')).writings.find(item => item.title === review.title);
  const links = (call, item) => call(`/api/items/${item.id}/links`);
  const read = (call, item) => call(`/api/items/${item.id}/read`);
  assert.equal((await read(a, saved)).item.source, 'https://book.douban.com/review/100/');
  assert.deepEqual((await links(a, saved)).writtenFor, []);
  const local = await create(a, { title: '同名书', type, body: '本地笔记', fields: { rating: 'a' },
    catalogRef: { provider: 'douban', id: '60', title: '同名书' } });
  const unrelated = await create(a, { title: '同名书', type, catalogRef: { provider: 'douban', id: '61', title: '同名书' } });
  assert.deepEqual((await links(a, local)).writings.map(item => item.id), [saved.id]);
  assert.deepEqual((await links(a, saved)).writtenFor.map(item => item.id), [local.id]);
  assert.deepEqual((await links(a, unrelated)).writings, []);
  await a('/api/imports/commit', 'POST', { provider: 'weread', kind: 'book', records: [{ title: '微信读书版本', externalId: 'book:7', note: '原有内容' }] }, 201);
  const wereadBook = (await a('/api/items')).items.find(item => item.title === '微信读书版本');
  assert.deepEqual((await links(a, wereadBook)).writings.map(item => item.title), [note.title]);
  await a(`/api/reading-writings/${saved.id}`, 'PATCH', { body: '编辑后的长评' });
  assert.deepEqual(await save(a, [review, note]), { imported: 0, duplicates: 2 });
  assert.equal((await read(a, saved)).item.body, '编辑后的长评');
  assert.equal((await a('/api/items')).unassignedReadingCount, 0);
  assert.equal((await owns(a, local.id)).body, '本地笔记');
  assert.equal((await owns(a, local.id)).fields.rating, 'a');
  const bBook = await create(b, { title: local.title, type, catalogRef: { provider: 'douban', id: '60', title: '同名书' } });
  assert.deepEqual((await links(b, bBook)).writings, []);
  await b(`/api/items/${saved.id}/links`, 'GET', undefined, 404);
  await b(`/api/items/${saved.id}/read`, 'GET', undefined, 404);
  await a(`/api/reading-writings/${saved.id}`, 'PUT', { book: bBook.id }, 404);
  await a(`/api/items/${saved.id}/shares`, 'POST', {}, 409);
  await a(`/api/reading-writings/${saved.id}`, 'PUT', { book: unrelated.id });
  assert.deepEqual((await links(a, local)).writings, []);
  assert.deepEqual((await links(a, saved)).writtenFor.map(item => item.id), [unrelated.id]);
  const ownReview = await a(`/api/books/${local.id}/reading-writings`, 'POST', {
    title: '新写书评', kind: 'review', body: '本地书评正文', bodyFormat: 'markdown@1',
  }, 201);
  assert.equal((await read(a, ownReview)).readingContext.kind, 'review');
  assert.deepEqual((await links(a, local)).writings.map(item => item.id), [ownReview.id]);
  await install(a, 'liucang-essays');
  const essay = await create(a, { title: '独立随笔', type: 'liucang-essays/essay',
    bodyFormat: 'markdown@1', body: `读过[这本书](/items/${local.id})之后想到的事。` });
  assert.ok(await owns(a, essay.id));
  assert.equal(await owns(a, saved.id), undefined);
  assert.deepEqual((await links(a, essay)).outgoing.map(link => link.id), [local.id]);
  const graph = await a('/api/library/relations?reading=1');
  assert.equal(graph.readingWritings.length, 3);
  assert.ok(graph.readingLinks.some(link => link.book === unrelated.id && link.writing === saved.id));
  await a(`/api/items/${local.id}`, 'DELETE');
  assert.deepEqual((await a('/api/reading-writings')).writings.map(item => item.id), [ownReview.id]);
  assert.deepEqual(await save(b, [review]), { imported: 1, duplicates: 0 });
  assert.equal((await links(b, bBook)).writings.length, 1);
});

test('adding a catalog book opens the known edition without changing its notes or rating', async t => {
  const a = client(await start(t));
  await register(a, 'catalog-book-owner');
  await install(a, 'liucang-books');
  const type = 'liucang-books/book';
  const record = { provider: 'douban', id: '60', title: '版本测试', facts: { isbn: '9780140328721', creator: '作者', edition: '旧版' } };
  const original = await create(a, { title: record.title, type, fields: { isbn: '0140328726', rating: 'a' }, body: '保留笔记', status: 'done' });
  const add = (reference, expected) => a('/api/books/from-catalog', 'POST', { reference, status: 'queued' }, expected);
  assert.deepEqual(await add(record, 200), { id: original.id, existing: true });
  assert.deepEqual(await add(record, 200), { id: original.id, existing: true });
  const saved = await owns(a, original.id);
  assert.deepEqual([saved.body, saved.fields.rating, saved.status], ['保留笔记', 'a', 'done']);
  assert.deepEqual((await a(`/api/items/${original.id}/links`)).catalogRefs.map(ref => ref.id), ['60']);
  const newVersion = { ...record, id: '61', facts: { ...record.facts, isbn: '9780142410318', edition: '新版' } };
  const added = await add(newVersion, 201);
  assert.equal(added.existing, false);
  const edition = await owns(a, added.id);
  assert.deepEqual([edition.fields.edition, edition.fields.author, edition.status, edition.source], ['新版', '作者', 'queued', 'https://book.douban.com/subject/61/']);
  await add({ ...newVersion, id: '60' }, 409);
});

test('movie import and rewatch history preserve the catalog identity and separate personal notes from Douban marks', async t => {
  const base = await start(t);
  const a = client(base);
  const b = client(base);
  await Promise.all([register(a, 'film-owner'), register(b, 'film-other')]);
  await install(a, 'liucang-films');
  const { catalogProviders } = await a('/api/plugins');
  assert.deepEqual(catalogProviders.film.map(([id]) => id), ['douban']);
  const reference = { provider: 'douban', id: '111', title: '同名电影', facts: { year: 1998, creator: '导演', genres: '剧情', edition: '公开片长' } };
  const { id } = await a('/api/films/from-catalog', 'POST', { reference, status: 'queued', tags: ['悬疑', '导演回顾展'] }, 201);
  await a(`/api/items/${id}`, 'PATCH', { body: '我的影评', fieldChanges: { rating: 's', watched: '2024-05-03', cut: '修复版' } });
  assert.deepEqual(await a('/api/films/from-catalog', 'POST', { reference, status: 'done' }), { id, existing: true });
  const batch = { kind: 'film', provider: 'douban', records: [{ title: reference.title, source: 'https://movie.douban.com/subject/111/', status: 'done',
    date: '2026-07-07', rating: 3, note: '豆瓣短评' }, { title: reference.title, source: 'https://movie.douban.com/subject/112/',
    status: 'done', date: '2026-07-07', rating: 4, note: '另一部短评', details: '2025 / 剧情', year: 2025 }] };
  const result = await a('/api/imports/commit', 'POST', batch, 201);
  assert.deepEqual(result, { imported: 1, skipped: 0, duplicates: 0, associated: 1 });
  const item = await owns(a, id);
  assert.deepEqual([item.body, item.status, item.fields.watched, item.fields.cut, item.fields.rating, item.tags],
    ['我的影评', 'queued', '2024-05-03', '修复版', 's', ['悬疑', '导演回顾展']]);
  const film = (await a('/api/items')).items.find(row => row.id !== id);
  assert.equal(film.fields['release-year'], 2025);
  assert.equal(film.fields.cut, undefined);
  assert.equal(film.fields.watched, undefined);
  assert.equal(film.body, '');
  assert.equal((await a(`/api/items/${film.id}/links`)).origins[0].readingContext.shortNote, '另一部短评');
  const links = await a(`/api/items/${id}/links`);
  assert.deepEqual(links.origins[0].readingContext, { shortNote: '豆瓣短评', date: '2026-07-07', status: 'done' });
  assert.equal(links.catalogRefs[0].facts.genres, '剧情');
  assert.equal((await a('/api/imports/commit', 'POST', batch, 201)).duplicates, 2);
  const watching = `/api/films/${id}/viewings`;
  const venue = { date: '2025-11-10', venue: '资料馆', edition: '胶片', note: '现场笔记' };
  const first = await a(watching, 'POST', venue, 201);
  assert.deepEqual(await a(watching, 'POST', venue, 201), first);
  await b(watching, 'POST', venue, 404);
  const second = await a(watching, 'POST', { date: '2026-02-19' }, 201);
  await a(`${watching}/${second.id}`, 'PATCH', { date: '2026-02-22' });
  assert.deepEqual((await a(`/api/items/${id}/links`)).viewings.map(row => row.date), ['2026-02-22', '2025-11-10']);
  assert.equal((await owns(a, id)).status, 'done');
  assert.equal((await owns(a, id)).fields.watched, '2024-05-03');
  assert.equal((await a('/api/library/relations?reading=1')).filmViewings.length, 2);
  assert.deepEqual((await b('/api/library/relations?reading=1')).filmViewings, []);
});

test('cinema tickets retain original bytes and a private template snapshot independently for each viewing', async t => {
  const base = await start(t);
  const a = client(base);
  const b = client(base);
  await Promise.all([register(a, 'ticket-owner'), register(b, 'ticket-other')]);
  await install(a, 'liucang-films');
  const { id } = await create(a, { type: 'liucang-films/film', title: '风的来处', visibility: 'public' });
  const draft = { version: 1, name: '胶片夜', heading: '资料馆纪念', layout: 'program', fields: ['seat', 'date'],
    paper: '#183037', ink: '#fff2d9', accent: '#f1b879' };
  const { template } = await a('/api/ticket-templates', 'POST', draft, 201);
  assert.deepEqual((await b('/api/ticket-templates')).templates, []);
  await b(`/api/ticket-templates/${template.id}`, 'PATCH', draft, 404);
  await a('/api/ticket-templates', 'POST', { ...draft, fields: ['seat', 'seat'] }, 400);

  const original = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg==', 'base64');
  const path = `/api/films/${id}/viewings`;
  const first = { date: '2026-02-01', venue: '资料馆', note: '第一次', ticket: {
    seat: '6 排 8 座', time: '19:30', templateId: template.id,
    image: `data:image/png;base64,${original.toString('base64')}`, imageName: '放映票.png',
  } };
  const saved = await a(path, 'POST', first, 201);
  assert.deepEqual(await a(path, 'POST', first, 201), saved);
  await a(path, 'POST', { ...first, ticket: { ...first.ticket, seat: '1 排 2 座' } }, 409);
  const second = await a(path, 'POST', { date: '2026-02-15', ticket: { hall: '3 号厅', templateId: 'cinema' } }, 201);
  await a(`/api/ticket-templates/${template.id}`, 'PATCH', { ...draft, heading: '新版' });
  await a(`/api/ticket-templates/${template.id}`, 'DELETE');
  await a(`${path}/${saved.id}`, 'PATCH', { ...first, note: '首次放映', ticket: { seat: '6 排 8 座', time: '19:30' } });
  const history = (await a(`/api/items/${id}/links`)).viewings;
  assert.deepEqual(history.map(row => [row.id, row.ticket.hasOriginal, row.ticket.template.heading]),
    [[second.id, false, '电影票'], [saved.id, true, '资料馆纪念']]);
  assert.deepEqual(history[1].ticket.template.fields, ['seat', 'date']);
  const picture = `${path}/${saved.id}/ticket/original`;
  const response = await a.download(`${picture}?download`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/png');
  assert.match(response.headers.get('content-disposition'), /attachment;.*\.png$/);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), original);
  assert.equal((await b.download(picture)).status, 404);
  await a(`${path}/${saved.id}`, 'DELETE');
  assert.equal((await a.download(picture)).status, 404);
});

test('edition groups preserve separate book records and imports deduplicate by source and ISBN', async t => {
  const base = await start(t);
  const a = client(base);
  const b = client(base);
  await Promise.all([register(a, 'edition-owner'), register(b, 'edition-other')]);
  await Promise.all([install(a, 'liucang-books'), install(b, 'liucang-books')]);
  const type = 'liucang-books/book';
  const first = await create(a, { type, title: '同一作品', body: '第一版笔记', status: 'done', fields: { isbn: '0-14-032872-6', author: '[英]示例作者', rating: 'a' },
    catalogRef: { provider: 'douban', id: '42', title: '书籍页面', facts: { isbn: '9780140328721' } } });
  const stranger = await create(b, { type, title: '别人的版本', fields: { isbn: '9780140328721' } });
  const records = [{ title: '来自已关联的豆瓣条目', externalId: '42', status: 'done' },
    { title: '同一 ISBN', externalId: '43', isbn: '9780140328721', status: 'done', note: '原平台的单独短评' },
    { title: '同一作品', externalId: '44', isbn: '9787100171144', creator: '示例作者', status: 'done', note: '另一版笔记' }];
  const batch = { provider: 'douban', kind: 'book', records };
  const preview = await a('/api/imports/preview', 'POST', batch);
  assert.deepEqual(preview.entries.map(entry => entry.state), ['associate', 'associate', 'ready']);
  assert.match(preview.entries[1].detail, /ISBN 相同/);
  assert.equal(preview.entries[2].similar[0].reason, 'ISBN 不同');
  assert.deepEqual(await a('/api/imports/commit', 'POST', batch, 201), { imported: 1, skipped: 0, duplicates: 0, associated: 2 });
  assert.deepEqual(await a('/api/imports/commit', 'POST', batch, 201), { imported: 0, skipped: 3, duplicates: 3 });
  const sources = await a(`/api/items/${first.id}/links`);
  assert.ok(sources.origins.some(origin => origin.readingContext?.shortNote === '原平台的单独短评'));
  const library = await a('/api/items');
  const second = library.items.find(item => item.id !== first.id);
  const route = `/api/items/${first.id}/editions`;
  await a(route, 'PUT', { primary: first.id, members: [first.id, stranger.id], expected: [first.id] }, 404);
  const grouped = await a(route, 'PUT', { primary: second.id, members: [first.id, second.id], expected: [first.id] });
  assert.deepEqual(grouped.editionGroups, [{ primary: second.id, members: [second.id, first.id] }]);
  assert.deepEqual((await b('/api/items')).editionGroups, []);
  await a(route, 'PUT', { primary: first.id, members: [first.id, second.id], expected: [first.id] }, 409);
  assert.equal((await owns(a, first.id)).body, '第一版笔记');
  assert.equal((await owns(a, first.id)).fields.rating, 'a');
  assert.equal((await owns(a, second.id)).body, '另一版笔记');
  assert.deepEqual(await a(route, 'PUT', { primary: first.id, members: [first.id], expected: [second.id, first.id] }), { editionGroups: [] });
  await a(route, 'PUT', { primary: first.id, members: [first.id, second.id], expected: [first.id] });
  await a(`/api/items/${first.id}`, 'DELETE');
  const afterDelete = await a('/api/items');
  assert.deepEqual(afterDelete.editionGroups, []);
  assert.equal(afterDelete.items[0].id, second.id);
});

test('book groups are private, linkable and retain stable links as membership or title changes', async t => {
  const base = await start(t);
  const owner = client(base);
  const outsider = client(base);
  await Promise.all([register(owner, 'groups-owner'), register(outsider, 'groups-other')]);
  await Promise.all([install(owner, 'liucang-books'), install(outsider, 'liucang-books'), install(owner, 'liucang-sharing')]);
  const type = 'liucang-books/book';
  const one = await create(owner, { type, title: '甲书', body: '私人读书笔记' });
  const two = await create(owner, { type, title: '乙书' });
  const other = await create(outsider, { type, title: '他人的书' });
  const newGroup = (call, title, members, expected = 201) => call('/api/book-groups', 'POST', { title, members }, expected);
  await newGroup(owner, '越权', [other.id], 404);
  const first = await newGroup(owner, '主题一', [one.id, two.id]);
  const second = await newGroup(owner, '主题二', [one.id]);
  const groupRoute = `/api/book-groups/${first.id}`;
  const link = `/items/${first.id}`;
  const readerRoute = `/api${link}/read`;
  const source = await create(owner, { title: '正文引用', visibility: 'public', body: `参见[第一组](${link})。` });
  assert.equal((await owner(`/api${link}/links`)).incoming[0].id, source.id);
  assert.deepEqual((await owner(readerRoute)).groupBooks.map(book => book.id), [one.id, two.id]);
  await outsider(readerRoute, 'GET', undefined, 404);
  assert.deepEqual((await outsider('/api/items')).bookGroups, []);
  const publicBody = (await outsider(`/api/items/${source.id}/read`)).item.body;
  assert.ok(publicBody.includes('第一组') && !publicBody.includes(first.id));
  await owner(`/api${link}/shares`, 'POST', {}, 409);
  await owner(`/api${link}`, 'PATCH', { visibility: 'public' }, 409);
  await outsider(groupRoute, 'PUT', { title: '越权修改', members: [], revision: 1 }, 404);
  await owner(groupRoute, 'PUT', { title: '改过名字', members: [two.id], revision: 1 });
  await owner(groupRoute, 'PUT', { title: '过期编辑', members: [], revision: 1 }, 409);
  assert.equal((await owner(readerRoute)).item.title, '改过名字');
  assert.deepEqual((await owner(readerRoute)).groupBooks.map(book => book.id), [two.id]);
  assert.ok((await owner(`/api/items/${source.id}/read`)).item.body.includes(link));
  await owner(`/api${link}`, 'DELETE');
  assert.equal((await owns(owner, one.id)).body, '私人读书笔记');
  assert.ok(await owns(owner, two.id));
  assert.deepEqual((await owner('/api/items')).bookGroups, [{ id: second.id, revision: 1, members: [one.id] }]);
  await owner(readerRoute, 'GET', undefined, 404);
});
const custom = {
  manifestVersion: 2, id: 'field-notebook', name: '观影与城市札记', version: '1.0.0',
  contributes: [
    { contract: 'collection.type@1', id: 'study', name: '放映研究',
      writing: { contract: 'document.editor@1', label: '现场与文本', placeholder: '写下细读与现场记录' },
      fields: [
        { id: 'filmmaker', name: '导演', kind: 'text' }, { id: 'run', name: '发行与场次版本', kind: 'text' },
        { id: 'original', name: '作品年份', kind: 'number' }, { id: 'site', name: '放映地点', kind: 'text' },
        { id: 'priority', name: '回看意愿', kind: 'select', role: 'ranking', options: [{ id: 'revisit', name: '要再看' }, { id: 'archive', name: '留存' }] },
      ], catalog: { kind: 'film', fields: { creator: 'filmmaker', edition: 'run', year: 'original' } } },
    { contract: 'document.editor@1', id: 'reflection', name: '讨论模板', formats: ['markdown@1'], defaultFormat: 'markdown@1', snippets: [
      { id: 'observation', name: '观察段', before: '\n## 观察\n' },
    ] },
    { contract: 'appearance.theme@1', id: 'paper', name: '读书会夜纸', colors: { accent: '#264654' } },
  ],
};

test('appearance and saved shelves follow the account and preserve unavailable plugin preferences', async t => {
  const base = await start(t);
  const author = client(base);
  const reader = client(base);
  const anonymous = client(base);
  await Promise.all([register(author, 'shelf-author'), register(reader, 'shelf-reader')]);
  await anonymous('/api/preferences', 'GET', undefined, 401);
  await author('/api/plugins', 'POST', custom, 201);
  const ranking = JSON.parse(readFileSync(new URL('../examples/shared-ranking.json', import.meta.url), 'utf8'));
  const group = (await author('/api/plugins/validate', 'POST', { draft: ranking })).bindings.find(binding => binding.type === 'field-notebook/study');
  await author('/api/plugins', 'POST', ranking, 201);
  const pluginGroup = `plugin:${group.provider}:field-notebook/study`;
  const registeredType = 'type:field-notebook/study';
  const basicCategory = 'category:放映研究';
  const reading = { size: 'large', spacing: 'loose', measure: 'wide' };
  const theme = 'field-notebook/paper';
  await author('/api/appearance', 'PATCH', { theme, reading });
  await author('/api/appearance', 'PATCH', { theme: 'night', reading: { ...reading, size: 'arbitrary' } }, 400);
  assert.equal((await author('/api/bootstrap')).user.theme, theme);
  const item = await create(author, { title: '公开的放映笔记', type: 'field-notebook/study', body: '留下一点笔记', visibility: 'public' });
  await create(author, { title: '同名通用分类', category: '放映研究' });
  const save = (call, scope, changes, expected = 200) => call('/api/shelf-preferences', 'PATCH', { scope, changes }, expected);
  await save(author, 'all', { layout: 'list' });
  await save(author, registeredType, { group: pluginGroup, fields: ['field:site', 'tags'] });
  await save(author, basicCategory, { group: 'status', fields: [] });
  await save(author, basicCategory, { fields: ['field:site'] }, 400);
  await save(reader, registeredType, { layout: 'poster' }, 404);
  const anotherDevice = client(base);
  await anotherDevice('/api/session', 'POST', { action: 'login', handle: 'shelf-author', password: 'test-passphrase-only' });
  await Promise.all([save(author, registeredType, { sort: 'title' }), save(anotherDevice, registeredType, { layout: 'poster' })]);
  const before = await anotherDevice('/api/preferences');
  assert.deepEqual(before.reading, reading);
  assert.deepEqual(before.shelfPreferences[registeredType], { group: pluginGroup, fields: ['field:site', 'tags'], sort: 'title', layout: 'poster' });

  await author('/api/plugins/field-notebook', 'PATCH', { enabled: false });
  const readingWithThemeMissing = await author(`/api/items/${item.id}/read`);
  assert.equal(readingWithThemeMissing.reader.colors.accent, PALETTES[''].colors.accent);
  assert.deepEqual(readingWithThemeMissing.reader.reading, reading);
  await author('/api/appearance', 'PATCH', { theme, reading: { ...reading, measure: 'narrow' } });
  await save(author, registeredType, { group: pluginGroup, fields: ['field:site', 'tags', 'recorded'] });
  await author('/api/plugins/field-notebook', 'PATCH', { enabled: true });
  assert.equal((await author(`/api/items/${item.id}/read`)).reader.colors.accent, '#264654');
  assert.equal((await anonymous(`/api/items/${item.id}/read`)).reader, undefined);
  const share = await author(`/api/items/${item.id}/shares`, 'POST', {}, 201);
  await reader('/api/appearance', 'PATCH', { theme: 'night', reading: { ...reading, size: 'small' } });
  const received = await reader(`/api/shared/${share.id}`);
  assert.equal(received.reader.colors.background, '#181e1b');
  assert.equal(received.reader.reading.size, 'small');
  assert.deepEqual((await reader('/api/preferences')).shelfPreferences, {});
  await author('/api/shelf-preferences', 'PATCH', { scope: registeredType, changes: { columns: '7' } }, 400);
  await save(author, registeredType, { density: 'spacious', frame: 'square', columns: '4', titleSize: 'large' });
  const replaced = await author('/api/shelf-preferences', 'PATCH', { scope: registeredType, replace: true, changes: { density: 'compact' } });
  assert.deepEqual(replaced.settings, { density: 'compact' });
  await save(author, registeredType, null);
  assert.deepEqual((await anotherDevice('/api/preferences')).shelfPreferences, { all: { layout: 'list' }, [basicCategory]: { group: 'status', fields: [] } });
});

test('guest starts with an empty collection and document previews only read the uploaded content', async t => {
  const base = await start(t);
  const guest = client(base);
  await guest('/api/session', 'POST', { action: 'guest' }, 201);
  assert.deepEqual((await guest('/api/items')).items, []);
  assert.deepEqual((await guest('/api/plugins')).plugins, []);
  const session = await fetch(base + '/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"action":"guest"}' });
  const cookie = session.headers.get('set-cookie').split(';')[0];
  const upload = (kind, body, cookieHeader = cookie) => fetch(`${base}/api/documents/preview?kind=${kind}`, {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream', Cookie: cookieHeader }, body, signal: AbortSignal.timeout(5000),
  });
  const preview = await upload('md', Buffer.from('# 已有文稿\r\n\r\n一段中文'));
  assert.equal(preview.status, 200);
  assert.deepEqual(await preview.json(), { body: '# 已有文稿\n\n一段中文', format: 'markdown@1', title:'已有文稿', warnings: [],images:[] });
  assert.equal((await upload('pdf', Buffer.from('not a PDF'))).status, 409);
  await install(client(base, cookie), 'liucang-documents');
  assert.equal((await upload('pdf', Buffer.from('not a PDF'))).status, 422);
  assert.equal((await upload('doc', Buffer.from('outdated'))).status, 415);
  assert.equal((await upload('txt', Buffer.from('private'), '')).status, 401);
  assert.deepEqual((await client(base, cookie)('/api/items')).items, []);
});

test('page selections check installed layout targets and stay private to the selecting account', async t => {
  const base = await start(t);
  const author = client(base);
  const reader = client(base);
  await Promise.all([register(author, 'layout-author'), register(reader, 'layout-reader')]);
  const scope = 'library:liucang-films/film';
  const layout = 'layout-test/film-page';
  const draft = { manifestVersion: 2, id: 'layout-test', name: '布局测试', version: '1.0.0', contributes: [
    { contract: 'appearance.layout@1', id: 'film-page', name: '电影布局测试', target: { surface: 'library', type: 'liucang-films/film' },
      tree: { kind: 'repeat', source: 'items', item: { kind: 'text', bind: 'field:director' } } },
  ] };
  const { bindings } = await author('/api/plugins/validate', 'POST', { draft, includeBundled: true });
  assert.ok(bindings.some(entry => entry.provider === layout && entry.comparisonOnly));
  await author('/api/plugins', 'POST', draft, 201);
  const choose = (call, scope, layout, expected = 200) => call('/api/layout-preferences', 'PATCH', { scope, layout }, expected);
  await choose(author, scope, layout, 404);
  await install(author, 'liucang-films');
  await choose(author, 'people', layout, 400);
  await choose(author, 'library', layout, 400);
  await choose(author, scope, layout);
  assert.deepEqual((await author.onAnotherDevice()('/api/preferences')).layoutPreferences, { [scope]: layout });
  assert.deepEqual((await reader('/api/preferences')).layoutPreferences, {});
  await choose(reader, 'people', layout, 400);
  await author('/api/plugins/liucang-films', 'PATCH', { enabled: false });
  await choose(author, scope, layout, 400);
  assert.equal((await author('/api/preferences')).layoutPreferences[scope], layout);
  await author('/api/plugins/liucang-films', 'PATCH', { enabled: true });
  await choose(author, scope, '');
  assert.equal((await author('/api/preferences')).layoutPreferences[scope], '');
  await choose(author, scope, null);
  assert.deepEqual((await author('/api/preferences')).layoutPreferences, {});
});

test('round one: heavy author, friend and stranger exercise mixed sources and custom plugins', { timeout: 20000 }, async t => {
  const base = await start(t);
  const a = client(base);
  const b = client(base);
  const c = client(base);
  const [author, reader] = await Promise.all([register(a, 'field-author'), register(b, 'book-reader'), register(c, 'outsider')]);
  await Promise.all([install(a, 'liucang-books'), install(a, 'liucang-films'), install(a, 'liucang-music'), install(a, 'liucang-sharing'), install(b, 'liucang-essays')]);

  const invalid = structuredClone(custom);
  invalid.contributes[0].catalog.fields.year = 'priority';
  const bad = await a('/api/plugins/validate', 'POST', { draft: invalid, includeBundled: true });
  assert.equal(bad.compatible, false);
  assert.equal(bad.diagnostics[0].path, '/draft/contributes/0/catalog/fields/year');
  const report = await a('/api/plugins/validate', 'POST', { draft: custom, references: [official('writing-tools')], includeBundled: true });
  assert.equal(report.compatible, true);
  assert.ok(report.bindings.some(binding => binding.provider === 'field-notebook/reflection' && binding.type === 'liucang-films/film'));
  const { plugin } = await a('/api/plugins', 'POST', custom, 201);
  await a('/api/editor-preferences', 'PATCH', { scope: 'field-notebook/study', editor: 'field-notebook/reflection' });
  const ranking = JSON.parse(readFileSync(new URL('../examples/shared-ranking.json', import.meta.url), 'utf8'));
  const views = await a('/api/plugins/validate', 'POST', { draft: ranking });
  assert.ok(views.bindings.some(binding => binding.type === 'field-notebook/study' && binding.field === 'priority'));
  await a('/api/plugins', 'POST', ranking, 201);
  const films = { kind: 'film', provider: 'douban', records: [{ title: '豆瓣观影记录', source: 'https://movie.douban.com/subject/3541415/', rating: 5, status: 'done' }] };
  const devices = a.onAnotherDevice();
  const repeated = await Promise.all([a('/api/imports/commit', 'POST', films, 201), devices('/api/imports/commit', 'POST', films, 201)]);
  assert.deepEqual(repeated.map(result => result.imported).sort(), [0, 1]);
  const reel = (await a('/api/items')).items.find(item => item.category === '电影');
  assert.equal((await a(`/api/items/${reel.id}/links`)).origins[0].rating, 5);

  const study = await create(a, { title: '线下放映手记', type: 'field-notebook/study', body: '## 公共段落\n自己的观察', bodyFormat: 'markdown@1',
    source: 'https://example.org/reading-group', fields: { site: '社区放映室', priority: 'revisit' }, catalogRefs: [
      { provider: 'congress', id: '2024601032', title: 'Inception 馆藏版' },
      { provider: 'movielens', id: '79132', title: 'Inception 作品条目' },
    ] });
  const book = await create(a, { title: '电影与城市笔记', type: 'liucang-books/book', catalogRefs: [
    { provider: 'congress', id: '2016367147', title: '馆藏比较版' }, { provider: 'openlibrary', id: 'OL123M', title: '文献条目' },
  ] });
  const album = await create(a, { title: '现场声音档案', type: 'liucang-music/music', catalogRef: { provider: 'applemusic', id: 'JP:11:12', title: '台本曲目测试对象' } });
  await a(`/api/items/${study.id}/catalog-reference`, 'POST', { url: 'https://example.org/interview#transcript', title: '导演访谈' }, 201);
  await a(`/api/items/${study.id}/links`, 'POST', { target: book.id, label: '对照评论的出处' }, 201);
  await a(`/api/items/${study.id}/links`, 'POST', { target: album.id, label: '同场播放的片尾曲' }, 201);
  await a(`/api/items/${study.id}/links`, 'POST', { target: reel.id, label: '历史观影标记' }, 201);
  await a(`/api/items/${study.id}/links`, 'POST', { target: album.id }, 201);
  const graph = await a('/api/library/relations');
  assert.equal(graph.links.length, 3);
  assert.equal(graph.catalogRefs.filter(ref => ref.item === study.id).length, 3);
  assert.equal((await a(`/api/items/${album.id}/links`)).incoming[0].label, '同场播放的片尾曲');
  await b(`/api/items/${study.id}/links`, 'GET', undefined, 404);
  await b(`/api/items/${study.id}/catalog-reference`, 'POST', { url: 'https://example.org/unauthorized' }, 404);

  await devices(`/api/items/${study.id}`, 'PATCH', { fieldChanges: { priority: 'archive' }, body: '## 现场记录\n已补公开部分' });
  await a(`/api/items/${study.id}`, 'PATCH', { fieldChanges: { filmmaker: '克里斯托弗·诺兰' }, catalogRefs: [{ provider: 'congress', id: '2024601032', title: '同一版重复应用' }] });
  const updated = await owns(a, study.id);
  assert.equal(updated.body, '## 现场记录\n已补公开部分');
  assert.equal(updated.fields.priority, 'archive');
  assert.equal((await a(`/api/items/${study.id}/links`)).catalogRefs.length, 3);

  await friends(a, b, author, reader);
  const chosen = await a(`/api/items/${study.id}/shares`, 'POST', { recipient: reader.id, card: { parts: ['body', 'fields'], message: '周六一起讨论？' } }, 201);
  const limited = await a(`/api/items/${study.id}/shares`, 'POST', { card: { parts: [], message: '只发标题' } }, 201);
  const delivered = await b(`/api/shared/${chosen.id}`);
  assert.equal(delivered.item.body, updated.body);
  assert.equal(delivered.message, '周六一起讨论？');
  assert.ok(delivered.item.displayFields.some(field => field.label === '回看意愿' && field.text === '留存'));
  assert.equal('catalogRefs' in delivered.item || 'links' in delivered.item, false);
  assert.equal(delivered.item.source, '');
  await c(`/api/shared/${chosen.id}`, 'GET', undefined, 404);
  assert.equal((await c(`/api/shared/${limited.id}`)).item.body, '');
  await a(`/api/plugins/${plugin.id}`, 'PATCH', { enabled: false });
  assert.equal((await b(`/api/shared/${chosen.id}`)).item.body, updated.body);
  assert.equal((await a('/api/plugins')).editorPreferences['field-notebook/study'], 'field-notebook/reflection');
  await a(`/api/items/${study.id}`, 'PATCH', { body: '后来补的私人笔记' });
  assert.equal((await b(`/api/shared/${chosen.id}`)).item.body, updated.body);
  await b(`/api/people/${author.id}`, 'DELETE');
  await friends(a, b, author, reader);
  await b(`/api/shared/${chosen.id}`, 'GET', undefined, 404);
  await a(`/api/shares/${limited.id}`, 'DELETE');
  await c(`/api/shared/${limited.id}`, 'GET', undefined, 404);
});

test('round two: installation upgrades, stale edits and atomic attachments under independent sessions', { timeout: 16000 }, async t => {
  const base = await start(t);
  const a = client(base);
  const b = client(base);
  await Promise.all([register(a, 'revision-owner'), register(b, 'another-owner')]);
  const { plugin } = await a('/api/plugins', 'POST', custom, 201);
  const same = a.onAnotherDevice();
  const before = await create(a, { title: '保留原字段', type: 'field-notebook/study', fields: { site: '社区活动室', priority: 'revisit' } });
  await a('/api/items', 'POST', { title: '必须整体回滚', type: 'field-notebook/study', catalogRefs: [
    { provider: 'congress', id: '2024601032', title: '合法参考' }, { provider: 'openlibrary', id: 'OL123M', title: '不适用的书籍' },
  ] }, 400);
  assert.equal((await a('/api/items')).items.length, 1);
  const incompatible = structuredClone(custom);
  incompatible.contributes[0].fields = incompatible.contributes[0].fields.filter(field => field.id !== 'site');
  const block = await a(`/api/plugins/${plugin.id}`, 'PUT', { draft: incompatible, revision: plugin.revision }, 409);
  assert.ok(block.diagnostics.some(issue => issue.code === 'stored-data-incompatible'));
  const good = { ...custom, version: '1.0.1', description: '补充作者说明' };
  await same(`/api/plugins/${plugin.id}`, 'PUT', { draft: good, revision: plugin.revision });
  await a(`/api/plugins/${plugin.id}`, 'PUT', { draft: custom, revision: plugin.revision }, 409);
  await b(`/api/plugins/${plugin.id}`, 'PUT', { draft: custom, revision: plugin.revision }, 404);
  assert.equal((await owns(a, before.id)).fields.site, '社区活动室');
  assert.deepEqual((await b('/api/library/relations')).catalogRefs, []);
});

test('round three: a dense private collection graph across multiple users and repeated writes', { timeout: 18000 }, async t => {
  const base = await start(t);
  const users = [client(base), client(base), client(base)];
  await Promise.all(users.map((user, index) => register(user, `dense-writer-${index}`)));
  await Promise.all(users.map(user => install(user, 'liucang-books')));
  const shelves = await Promise.all(users.map(async (user, group) => {
    const items = [];
    for (let offset = 0; offset < 4; offset++) {
      items.push(...await Promise.all(Array.from({ length: 4 }, (_, slot) => create(user, {
        title: `书架 ${group} 记录 ${offset * 4 + slot}`, type: 'liucang-books/book',
        catalogRefs: offset === 0 && slot === 0 ? Array.from({ length: 12 }, (_, n) => ({ provider: 'openlibrary', id: `OL${100 + n}M`, title: `研究版本 ${n}` })) : [],
      }))));
    }
    for (let index = 0; index < items.length; index++) {
      const item = items[index];
      await Promise.all([1, 3, 7].map(step => user(`/api/items/${item.id}/links`, 'POST', { target: items[(index + step) % items.length].id, label: `交叉引用 ${step}` }, 201)));
    }
    return items;
  }));
  for (const [group, user] of users.entries()) {
    const ids = new Set(shelves[group].map(item => item.id));
    const { links, catalogRefs } = await user('/api/library/relations');
    assert.equal(links.length, 48);
    assert.equal(catalogRefs.length, 12);
    assert.ok(links.every(link => ids.has(link.source) && ids.has(link.target)));
    assert.ok(catalogRefs.every(ref => ids.has(ref.item)));
    await user(`/api/items/${shelves[group][0].id}`, 'DELETE');
    const after = await user('/api/library/relations');
    assert.equal(after.links.length, 42);
    assert.equal(after.catalogRefs.length, 0);
  }
});

test('body references update backlinks and respect current target access even in snapshot shares', { timeout: 16000 }, async t => {
  const base = await start(t);
  const author = client(base);
  const friend = client(base);
  const reader = client(base);
  const [alice, bob] = await Promise.all([register(author, 'citation-author'), register(friend, 'citation-friend')]);
  await install(author, 'liucang-sharing');
  await friends(author, friend, alice, bob);
  const privateTarget = await create(author, { title: '私人读书笔记' });
  const friendly = await create(author, { title: '好友可读的片单', visibility: 'friends' });
  const publicTarget = await create(author, { title: '公开随笔', visibility: 'public' });
  const path = item => `/items/${item.id}`;
  const source = await create(author, { title: '书影对照', visibility: 'friends', bodyFormat: 'markdown@1',
    body: `我联想到[旧笔记](${path(privateTarget)})和[片单](${path(friendly)})，再看[公开文章](${path(publicTarget)})。\n` +
      `[重复提及](${path(privateTarget)})与[访谈](https://example.org/talk)。` });
  const graph = await author(`/api/items/${source.id}/links`);
  assert.equal(graph.outgoing.length, 3);
  assert.ok(graph.outgoing.every(link => link.kind === 'body'));
  assert.deepEqual(graph.external, [{ url: 'https://example.org/talk', label: '访谈' }]);
  assert.equal((await author(`/api/items/${privateTarget.id}/links`)).incoming[0].label, '旧笔记');

  const share = await author(`/api/items/${source.id}/shares`, 'POST', { card: { parts: ['body'] } }, 201);
  const publicView = (await reader(`/api/shared/${share.id}`)).item.body;
  assert.ok(!publicView.includes(privateTarget.id) && !publicView.includes(friendly.id));
  assert.ok(publicView.includes(publicTarget.id) && publicView.includes('旧笔记') && publicView.includes('访谈'));
  const friendView = (await friend(`/api/shared/${share.id}`)).item.body;
  assert.ok(friendView.includes(friendly.id) && !friendView.includes(privateTarget.id));
  const shelf = (await friend(`/api/people/${alice.id}/items`)).items.find(item => item.id === source.id);
  assert.ok(shelf && !shelf.body.includes(privateTarget.id));
  await reader(`/api/items/${friendly.id}/read`, 'GET', undefined, 404);
  assert.equal((await friend(`/api/items/${friendly.id}/read`)).item.title, '好友可读的片单');
  assert.equal((await author(`/api/items/${privateTarget.id}/read`)).item.title, '私人读书笔记');
  await friend(`/api/items/${privateTarget.id}/read`, 'GET', undefined, 404);

  await author(`/api/items/${publicTarget.id}`, 'PATCH', { title: '已改标题', visibility: 'private' });
  const later = (await reader(`/api/shared/${share.id}`)).item.body;
  assert.ok(!later.includes(publicTarget.id) && later.includes('公开文章'));
  await author(`/api/items/${source.id}`, 'PATCH', { body: '撤掉了收藏引用，[访谈](https://example.org/talk)。' });
  assert.equal((await author(`/api/items/${source.id}/links`)).outgoing.length, 0);
  assert.equal((await author(`/api/items/${privateTarget.id}/links`)).incoming.length, 0);
});

test('shared presentation assets, docs and new theme preferences survive an API round-trip', async t => {
  const base = await start(t);
  for (const path of ['/', '/docs', '/presentation.css', '/collection-presentation.js']) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200, path);
    const content = await response.text();
    assert.ok(content.length > 100, path);
    if (path.endsWith('.js')) assert.match(response.headers.get('content-type'), /javascript/);
  }
  const author = client(base);
  await register(author, 'presentation-reader');
  await install(author, 'liucang-books');
  for (const layout of ['editorial', 'grid']) {
    await author('/api/shelf-preferences', 'PATCH', { scope: 'type:liucang-books/book', changes: { layout } });
    assert.equal((await author('/api/preferences')).shelfPreferences['type:liucang-books/book'].layout, layout);
  }
  const theme = { manifestVersion: 2, id: 'custom-ui', name: '自制外观', version: '1.0.0', contributes: [
    { contract: 'appearance.theme@1', id: 'night', name: '夜纸', colors: { accent: '#d4c4a0', muted: '#a0a0a0', background: '#151515', surface: '#242424', text: '#eeeeee' },
      style: { font: 'sans', heading: 'serif', radius: 2, controlHeight: 44 } },
  ] };
  await author('/api/plugins', 'POST', theme, 201);
  await author('/api/appearance', 'PATCH', { theme: 'custom-ui/night', reading: { size: 'standard', spacing: 'standard', measure: 'standard' } });
  const book = await create(author, { title: '验收书籍', type: 'liucang-books/book', visibility: 'public' });
  const reading = await author(`/api/items/${book.id}/read`);
  assert.equal(reading.reader.style.radius, 2);
  assert.equal(reading.reader.colors.muted, '#a0a0a0');
  await author('/api/appearance', 'PATCH', { theme: '', reading: { size: 'standard', spacing: 'standard', measure: 'standard' } });
  const reset = await author(`/api/items/${book.id}/read`);
  assert.equal(reset.reader.colors.muted, undefined);
  assert.equal(reset.reader.style.radius, 5);
});

test('writing drafts are private, conflict-safe and independent of research capability; article imports deduplicate', async t => {
  const base=await start(t), a=client(base), b=client(base);
  await register(a,'writer-a'); await register(b,'writer-b');
  await install(a,'liucang-essays');
  const specs=(await a('/api/plugins')).plugins;
  assert.equal(specs.find(p=>p.id==='liucang-essays').version,'1.3.0');
  assert(!specs.some(p=>p.id==='liucang-articles'));
  assert(!specs.some(p=>p.id==='liucang-research'));
  await install(a,'liucang-articles');
  assert((await a('/api/plugins')).plugins.some(p=>p.id==='liucang-research'));
  await a('/api/plugins/liucang-essays','PATCH',{enabled:false});
  const article={title:'Study of reading',source:'https://doi.org/10.1234/EXAMPLE',fields:{kind:'paper',author:'Example author',year:2024,doi:'10.1234/EXAMPLE',abstract:'Original abstract'}};
  const first=await a('/api/research/collect','POST',article,201);
  await a(`/api/items/${first.item.id}`,'PATCH',{body:'My own notes'});
  const repeated=await a('/api/research/collect','POST',{...article,fields:{...article.fields,doi:'https://doi.org/10.1234/example'}});
  assert.equal(repeated.existing,true); assert.equal(repeated.item.id,first.item.id); assert.equal(repeated.item.body,'My own notes');
  assert.equal(first.item.visibility,'private');
  assert.equal(first.item.type,'liucang-articles/article');
  await a('/api/plugins/liucang-articles','PATCH',{enabled:false});
  await a('/api/plugins/liucang-essays','PATCH',{enabled:true});
  const independentEssay=await create(a,{title:'Independent writing',type:'liucang-essays/essay',body:'Own thoughts'});
  assert.equal(independentEssay.type,'liucang-essays/essay');
  await b(`/api/items/${first.item.id}/read`,'GET',undefined,404);
  const id='11111111-1111-4111-8111-111111111111';
  const payload={form:'item',item:'',book:'',values:{title:'Draft only',body:'Private unfinished text',bodyFormat:'markdown@1',type:'liucang-essays/essay','ext-kind':'research-note'}};
  const saved=await a(`/api/writing-drafts/${id}`,'PUT',{revision:0,payload});
  assert.equal(saved.draft.revision,1);
  assert.equal((await a('/api/writing-drafts')).drafts.length,1);
  assert.equal((await a('/api/items')).items.length,2);
  assert.equal((await b('/api/writing-drafts')).drafts.length,0);
  await b(`/api/writing-drafts/${id}`,'GET',undefined,404);
  await b(`/api/writing-drafts/${id}`,'PUT',{revision:0,payload},409);
  await a(`/api/writing-drafts/${id}`,'PUT',{revision:0,payload},409);
  const updated=await a.onAnotherDevice()(`/api/writing-drafts/${id}`,'PUT',{revision:1,payload:{...payload,values:{...payload.values,body:'Newer text'}}});
  assert.equal(updated.draft.revision,2);
  await a(`/api/writing-drafts/${id}?revision=1`,'DELETE',undefined,409);
  assert.equal((await a(`/api/writing-drafts/${id}`)).draft.payload.values.body,'Newer text');
  await a('/api/plugins/liucang-research','PATCH',{enabled:false});
  await a('/api/research/search?query=x','GET',undefined,409);
  await a('/api/research/metadata','POST',{url:'https://example.org'},409);
  assert.equal((await a(`/api/writing-drafts/${id}`)).draft.revision,2);
  await a(`/api/writing-drafts/${id}?revision=2`,'DELETE');
  assert.equal((await a('/api/writing-drafts')).drafts.length,0);
  for(const path of ['/writing','/articles','/docs','/writing-workspace.js','/writing-workspace.css','/writing-drafts.js']) assert.equal((await fetch(base+path)).status,200,path);
});

test('typed reviews have exactly one owned matching work and move atomically between work details', async t => {
  const base=await start(t), a=client(base), b=client(base);
  await register(a,'review-author'); await register(b,'review-other');
  for(const plugin of ['liucang-essays','liucang-books','liucang-films','liucang-music']) await install(a,plugin);
  await install(b,'liucang-books');
  const book=await create(a,{type:'liucang-books/book',title:'同名书',fields:{edition:'版本一'}});
  const otherBook=await create(a,{type:'liucang-books/book',title:'同名书',fields:{edition:'版本二'}});
  const film=await create(a,{type:'liucang-films/film',title:'电影'});
  const music=await create(a,{type:'liucang-music/music',title:'音乐'});
  const foreignBook=await create(b,{type:'liucang-books/book',title:'另一账户私密书籍'});
  const content={type:'liucang-essays/essay',title:'我的书评',fields:{kind:'book-review'},body:'评论正文',bodyFormat:'markdown@1'};
  await a('/api/items','POST',content,400);
  for(const reviewTarget of [film.id,foreignBook.id,[book.id,otherBook.id],'missing']) await a('/api/items','POST',{...content,reviewTarget},400);
  const review=await create(a,{...content,reviewTarget:book.id});
  assert.equal(review.reviewTarget,book.id);
  assert.deepEqual((await a(`/api/items/${book.id}/links`)).reviews.map(r=>r.id),[review.id]);
  assert.equal((await a(`/api/items/${review.id}/links`)).reviewedWork.id,book.id);
  await a(`/api/items/${review.id}`,'PATCH',{title:'should not save',reviewTarget:film.id},400);
  assert.equal((await owns(a,review.id)).title,'我的书评');
  await a(`/api/items/${review.id}`,'PATCH',{reviewTarget:otherBook.id});
  assert.equal((await a(`/api/items/${book.id}/links`)).reviews.length,0);
  assert.deepEqual((await a(`/api/items/${otherBook.id}/links`)).reviews.map(r=>r.id),[review.id]);
  await a(`/api/items/${review.id}`,'PATCH',{fieldChanges:{kind:'film-review'}},400);
  await a(`/api/items/${review.id}`,'PATCH',{fieldChanges:{kind:'film-review'},reviewTarget:film.id});
  assert.equal((await a(`/api/items/${otherBook.id}/links`)).reviews.length,0);
  assert.equal((await a(`/api/items/${film.id}/links`)).reviews.length,1);
  const songReview=await create(a,{...content,title:'乐评',fields:{kind:'music-review'},reviewTarget:music.id});
  await a(`/api/items/${music.id}`,'PATCH',{type:'liucang-films/film'},409);
  assert.equal((await a(`/api/items/${music.id}/links`)).reviews[0].id,songReview.id);
  await a(`/api/items/${songReview.id}`,'PATCH',{visibility:'public'});
  assert.equal((await b(`/api/items/${songReview.id}/read`)).item.reviewTarget,'');
  await b(`/api/items/${music.id}/links`,'GET',undefined,404);
  await a('/api/plugins/liucang-essays','PATCH',{enabled:false});
  assert.equal((await a(`/api/items/${music.id}/links`)).reviews.length,1);
  await a('/api/plugins/liucang-essays','PATCH',{enabled:true});
  await a(`/api/items/${review.id}`,'PATCH',{fieldChanges:{kind:'article'},reviewTarget:''});
  assert.equal((await a(`/api/items/${film.id}/links`)).reviews.length,0);
  assert.equal((await owns(a,review.id)).body,'评论正文');
  await a(`/api/items/${music.id}`,'DELETE');
  assert.equal((await owns(a,songReview.id)).reviewTarget,'');
  assert.equal((await owns(a,songReview.id)).body,'评论正文');
  await a(`/api/items/${songReview.id}`,'PATCH',{body:'unlinked'},400);
  const again=await create(a,{...content,reviewTarget:book.id});
  const second=await create(a,{...content,title:'另一篇书评',reviewTarget:book.id});
  assert.equal((await a(`/api/items/${book.id}/links`)).reviews.length,2);
  await a(`/api/items/${again.id}`,'DELETE');
  assert.equal((await a(`/api/items/${book.id}/links`)).reviews.length,1);
  await a(`/api/items/${second.id}`,'DELETE');
  assert.equal((await a(`/api/items/${book.id}/links`)).reviews.length,0);
  const plain=await create(a,{type:'liucang-essays/essay',title:'普通随笔',body:`[引用](/items/${book.id})`});
  assert.equal(plain.fields.kind,'article');
  assert.equal((await a(`/api/items/${book.id}/links`)).reviews.length,0);
  assert.equal((await a(`/api/items/${book.id}/links`)).incoming.length,1);
});

test('writing images follow owner, item and revocable share access and refuse deletion while referenced', async t => {
  const base=await start(t), a=client(base), b=client(base), guest=client(base);
  await register(a,'image-author'); await register(b,'image-reader');
  const image='data:image/png;base64,'+readFileSync(new URL('../public/assets/icon-192.png',import.meta.url)).toString('base64');
  const uploaded=await a('/api/writing-images','POST',{image},201);
  assert.equal((await a.download(uploaded.url)).status,200);
  assert.equal((await b.download(uploaded.url)).status,404);
  const record=await create(a,{title:'插图随笔',body:`![插图](${uploaded.url} "width=50 align=center")`,bodyFormat:'markdown@1',category:'随笔'});
  const publicPath=`/api/items/${record.id}/images/${uploaded.url.split('/').at(-1)}`;
  assert.equal((await guest.download(publicPath)).status,404);
  await a(`/api/items/${record.id}`,'PATCH',{visibility:'public'});
  assert.equal((await guest.download(publicPath)).status,200);
  await a(`/api/items/${record.id}`,'PATCH',{visibility:'private'});
  assert.equal((await guest.download(publicPath)).status,404);
  await a(uploaded.url,'DELETE',undefined,409);
  await install(a,official('friend-sharing').id);
  const link=await a(`/api/items/${record.id}/shares`,'POST',{card:{parts:['body']}},201);
  const shared=await guest(`/api/shared/${link.id}`);
  const sharedPath=`/api/shared/${link.id}/images/${uploaded.url.split('/').at(-1)}`;
  assert.ok(shared.item.body.includes(sharedPath));
  assert.equal((await guest.download(sharedPath)).status,200);
  const unrelated=await a('/api/writing-images','POST',{image},201);
  assert.equal((await guest.download(`/api/shared/${link.id}/images/${unrelated.url.split('/').at(-1)}`)).status,404);
  await a(unrelated.url,'DELETE');
  const limited=await a(`/api/items/${record.id}/shares`,'POST',{card:{parts:[]}},201);
  assert.equal((await guest.download(`/api/shared/${limited.id}/images/${uploaded.url.split('/').at(-1)}`)).status,404);
  await a(`/api/shares/${link.id}`,'DELETE');
  assert.equal((await guest.download(sharedPath)).status,404);
  await a(`/api/items/${record.id}`,'PATCH',{body:''});
  await a(uploaded.url,'DELETE');
  assert.equal((await a.download(uploaded.url)).status,404);
});
