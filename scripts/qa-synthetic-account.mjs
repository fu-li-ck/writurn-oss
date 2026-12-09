// Explicit live-instance QA: creates/edits only its own synthetic account.
// Credentials and original-row fingerprints stay under ignored data/.
import { DatabaseSync } from 'node:sqlite';
import { createHash,randomBytes,randomUUID } from 'node:crypto';
import { readFileSync,writeFileSync,mkdirSync,existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';

const directory=resolve('data/qa-humanities-20261124');mkdirSync(directory,{recursive:true});
const privateFile=name=>resolve(directory,name);
const write=(name,value)=>writeFileSync(privateFile(name),JSON.stringify(value,null,2));
const read=name=>JSON.parse(readFileSync(privateFile(name),'utf8'));
const database=resolve('data/collections.sqlite'),base='http://127.0.0.1:4183';
const hash=value=>createHash('sha256').update(JSON.stringify(value,(_,v)=>v instanceof Uint8Array?{blob:Buffer.from(v).toString('base64')}:v)).digest('hex');
function fingerprint(path=database) {
  const db=new DatabaseSync(path,{readOnly:true});db.exec('BEGIN');
  const users=db.prepare('SELECT id FROM users').all().map(r=>r.id),items=db.prepare('SELECT id FROM items').all().map(r=>r.id),tables={};
  for(const {name} of db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()) {
    const columns=db.prepare(`PRAGMA table_info("${name}")`).all(),primary=columns.filter(c=>c.pk).sort((a,b)=>a.pk-b.pk).map(c=>c.name),rows={};
    for(const row of db.prepare(`SELECT * FROM "${name}"`).iterate())rows[JSON.stringify(primary.length?primary.map(c=>row[c]):[hash(row)])]=hash(row);
    tables[name]={primary,rows};
  }
  db.exec('COMMIT');db.close();return {users,items,tables};
}
function verifyOriginal(path=database) {
  const before=read('before.json'),after=fingerprint(path),changed=[],removed=[],addedForOriginal=[];
  for(const [table,{rows}] of Object.entries(before.tables))for(const [key,value] of Object.entries(rows)) {
    const next=after.tables[table]?.rows[key];if(!next)removed.push({table,key});else if(next!==value)changed.push({table,key});
  }
  const ids=new Set([...before.users,...before.items]),db=new DatabaseSync(path,{readOnly:true});
  for(const [table,{primary,rows}] of Object.entries(after.tables))for(const row of db.prepare(`SELECT * FROM "${table}"`).iterate()) {
    const key=JSON.stringify(primary.length?primary.map(c=>row[c]):[hash(row)]);
    if(!before.tables[table]?.rows[key]&&Object.values(row).some(v=>typeof v==='string'&&ids.has(v)))addedForOriginal.push({table,key});
  }
  db.close();const result={originalUsers:before.users.length,originalItems:before.items.length,checkedRows:Object.values(before.tables).reduce((n,t)=>n+Object.keys(t.rows).length,0),changed,removed,addedForOriginal};write('original-integrity.json',result);return result;
}
let credentials=existsSync(privateFile('credentials.json'))?read('credentials.json'):null;
const checks=[];
async function call(path,method='GET',body,expected=200,auth=true) {
  const response=await fetch(base+path,{method,headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...(auth&&credentials?.cookie?{Cookie:credentials.cookie}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
  const cookie=response.headers.get('set-cookie')?.split(';')[0];if(cookie&&credentials)credentials.cookie=cookie;
  const value=await response.json();assert.equal(response.status,expected,`${method} ${path}: ${response.status} ${JSON.stringify(value).slice(0,200)}`);return value;
}
async function check(name,run) {try{await run();checks.push({name,pass:true});}catch(error){checks.push({name,pass:false,error:error.message});}write('api-checks.json',checks);}
const types={film:'liucang-films/film',book:'liucang-books/book',music:'liucang-music/music',essay:'liucang-essays/essay',article:'liucang-articles/article'};
const label=name=>'【合成测试】'+name;
const fields={film:{},book:{},music:{},essay:{kind:'article'},article:{kind:'paper'}};
const created=[];
async function create(kind,title,extra={}) {
  const result=(await call('/api/items','POST',{type:types[kind],title:label(title),body:'',bodyFormat:'markdown@1',visibility:'private',status:'done',tags:['合成测试','人文回归'],fields:{...fields[kind],...extra.fields},...extra},201)).item;
  created.push({id:result.id,title:result.title,type:result.type});return result;
}
const ref=(text,item)=>`[${text}](/items/${item.id})`;
async function seed() {
  if(credentials)throw new Error('此目录已有测试账户；请使用 check，不重复创建。');
  if(!process.argv.includes('--create-on-live'))throw new Error('创建实库测试账户需要 --create-on-live');
  write('before.json',fingerprint());
  credentials={handle:'qa-humanities-'+randomBytes(3).toString('hex'),password:randomBytes(20).toString('base64url'),url:'http://localhost:4183/writing'};
  const session=await call('/api/session','POST',{action:'register',handle:credentials.handle,password:credentials.password,name:'合成测试 · 人文书桌'},201,false);credentials.owner=session.user.id;write('credentials.json',credentials);
  for(const plugin of ['liucang-films','liucang-books','liucang-music','liucang-essays','liucang-articles','liucang-writing','liucang-research','liucang-book-export'])await call('/api/plugins/catalog/'+plugin,'POST',{withCompanions:false},201);
  const forest='data:image/webp;base64,'+readFileSync('public/assets/forest.webp').toString('base64');
  const coast='data:image/webp;base64,'+readFileSync('public/assets/coast.webp').toString('base64');
  const films=[];
  const filmNames=['潮汐之间','潮汐之间','图书馆闭馆以后','无声的练习','最后一排的观众','冬日漫游','窗外的陌生人','没有封面的电影'];
  for(let i=0;i<filmNames.length;i++)films.push(await create('film',filmNames[i],{fields:{director:'虚构导演 '+['林川','宋岚','叶青'][i%3],'release-year':2020+i,watched:`2026-${String(2+i).padStart(2,'0')}-14`,cut:i===1?'修复重映版':'合成影展场次',rating:['s','a','b','c','d'][i%5]},...(i===7?{}:{image:i%2?forest:coast}),body:'这是完全虚构的电影条目，用于测试同名作品、版本、观影记录与影评链接，不对应真实作品。'}));
  const books=[];for(const [i,title] of ['阅读与公共空间','日常经验的边界','一间房的叙述'].entries())books.push(await create('book',title,{fields:{author:'虚构作者 '+i,edition:'合成资料第 '+(i+1)+' 版'},image:forest}));
  const music=await create('music','夜行练习曲',{fields:{artist:'虚构演奏者'},image:coast});
  const articles=[];
  for(let i=0;i<8;i++) {
    const kind=i<4?'paper':i===7?'essay':'blog';
    articles.push(await create('article',['观看、距离与伦理','电影里的公共记忆','都市漫游的方法','叙述与性别经验','学者的阅读札记','一周的观影笔记','如何阅读一段论证','谈论作品之前'][i],{source:`https://example.org/synthetic-humanities/${kind}-${i+1}`,fields:{kind,author:'虚构学者 '+(i+1),year:2026,venue:'合成研究资料库（演示）',abstract:i===6?'':'合成摘要：通过虚构材料测试作者、年份、摘要与个人笔记的区分。此内容并非真实发表的论文或博客。',series:['观看伦理','公共空间','性别研究'][i%3]},body:'## 我的阅读笔记\n\n这是对合成资料的测试笔记；原文摘要单独保存在资料字段中。'}));
  }
  const image=(await call('/api/writing-images','POST',{image:'data:image/webp;base64,'+readFileSync('public/assets/folio.webp').toString('base64')},201)).url;
  const reviews=[];
  for(let i=0;i<6;i++) reviews.push(await create('essay',['潮汐里的旁观者','观看如何成为一种责任','闭馆之后，故事仍在继续','声音缺席时的叙事','坐在最后一排','漫游不是离开'][i],{fields:{kind:'film-review',series:'合成影展手记'},reviewTarget:films[i===1?0:i].id,body:`# 合成影评 ${i+1}\n\n所有剧情与判断均为测试构造。评价 ${ref('对应电影',films[i===1?0:i])}。\n\n## 一个细节\n\n空镜头使人物暂时退到画面之外。**距离并不等于冷漠**，它也可能是重新理解的开始。\n\n## 论证与疑问\n\n参考 ${ref('合成研究资料',articles[i%4])}，这篇评论区分描述、解释与判断。\n\n> 哪些声音被留下，哪些经验被略过？\n\n## 暂时的结论\n\n保留疑问，也保留下一次观看的空间。`}));
  const longBody='<!-- liucang:columns=2 -->\n# 从观看走向自己的文字\n\n本篇是合成测试长稿，所有作品和学者均为虚构。\n\n'+Array.from({length:9},(_,i)=>`## ${i+1} · ${['公共空间','观看的伦理','叙述的节奏'][i%3]}\n\n${('阅读与观看并不只是获得答案。我们在一个细节中停留，比较不同叙述，让判断重新接受经验的检验。').repeat(4+i%3)}\n\n${i===2?`![合成排版图版](${image} "width=100 align=center span=column")\n\n`:i===5?`![通栏图版](${image} "width=75 align=center span=all")\n\n`:''}这一节引用 ${ref('合成论文',articles[i%4])} 与 ${ref('影评札记',reviews[i%6])}。\n\n`).join('');
  const essays=[];
  essays.push(await create('essay','从观看走向自己的文字',{fields:{kind:'research-note',series:'人文写作回归'},body:longBody}));
  essays.push(await create('essay','书桌与银幕之间',{fields:{kind:'reflection'},body:`# 合成随笔\n\n在 ${ref('虚构电影',films[0])}、${ref('阅读条目',books[0])} 与 ${ref('学者博客',articles[4])} 之间建立一条自己的阅读路径。\n\n也可回到 ${ref('长篇研究札记',essays[0])}。`}));
  essays.push(await create('essay','一段纯文本',{bodyFormat:'plain@1',fields:{kind:'diary'},body:'这是一段纯文本。\n\n**这些星号不应变成粗体。**\n\n第二段用于测试点击与编辑的高度。'}));
  essays.push(await create('essay','尚未开始的文稿',{fields:{kind:'draft'},body:''}));
  essays.push(await create('essay','当一个标题足够长时我们仍然希望它能够自然换行而不挤掉保存按钮也不破坏两栏正文的阅读顺序与图像呈现',{fields:{kind:'article'},body:'## 合成边界样本\n\n用于测试长标题和工具栏自适应。'}));
  essays.push(await create('essay','标记转义与安全排版',{fields:{kind:'article'},body:'# 合成安全样本\n\n<script>window.qaUnexpectedScript=true</script>\n\n<img src=x onerror="window.qaUnexpectedImage=true">\n\n[不可执行链接](javascript:alert(1))\n\n这些字符都应以文字呈现，不能执行。'}));
  const bookReview=await create('essay','阅读如何改变观看',{fields:{kind:'book-review'},reviewTarget:books[0].id,body:`这是一篇合成书评，评价 ${ref('对应书籍',books[0])}，并参考 ${ref('相关电影',films[2])}。`});
  const musicReview=await create('essay','声音中的停顿',{fields:{kind:'music-review'},reviewTarget:music.id,body:'合成乐评：测试单一评价对象与作品详情的对应关系。'});
  const overview=await create('essay','测试导航：从这里开始',{fields:{kind:'article'},body:'# 合成测试账户导航\n\n本账户所有内容为合成样本，并保持私密。博客论文网址使用 example.org 占位，不是真实公开文献。\n\n## 电影与影评\n\n'+films.map((f,i)=>'- '+ref(f.title,f)+' · '+f.fields.director+' / '+f.fields['release-year']+reviews.flatMap((r,j)=>(j===1?0:j)===i?[' · '+ref(r.title,r)]:[]).join('')).join('\n')+'\n\n## 随笔与研究\n\n'+essays.map(it=>'- '+ref(it.title,it)).join('\n')+'\n\n## 博客与论文\n\n'+articles.map(it=>'- '+ref(it.title,it)).join('\n')});
  for(let i=0;i<6;i++)await call(`/api/films/${films[i].id}/viewings`,'POST',{date:`2026-0${i+2}-14`,venue:'合成电影资料馆',edition:i%2?'数字修复':'合成胶片场',note:'完全虚构的场次记录'},201);
  await call(`/api/films/${films[0].id}/viewings`,'POST',{date:'2025-12-20',venue:'合成旧馆',edition:'初看',note:'跨年复看测试'},201);
  const draft=randomUUID(),payload={form:'item',item:'',book:'',values:{title:'【合成测试】待完成的影评',body:'## 还没有选好作品\n\n草稿允许暂时不设置评价对象。',bodyFormat:'markdown@1',type:types.essay,'ext-kind':'film-review',reviewTarget:''}};
  await call('/api/writing-drafts/'+draft,'PUT',{revision:0,payload});
  const linkedDraft=randomUUID();await call('/api/writing-drafts/'+linkedDraft,'PUT',{revision:0,payload:{...payload,item:essays[0].id,values:{...payload.values,title:essays[0].title,body:longBody+'\n\n尚未正式保存的追加段落。','ext-kind':'research-note'}}});
  const state={films,books,music,articles,reviews,essays,bookReview,musicReview,overview,draft,linkedDraft,image,created};write('state.json',state);write('credentials.json',credentials);
  console.log(JSON.stringify({account:credentials.handle,items:created.length,privateDirectory:directory}));
}
async function audit() {
  const s=read('state.json');
  await check('安装所需插件且新账户数据完全独立',async()=>{const p=(await call('/api/plugins')).plugins;for(const id of ['liucang-films','liucang-essays','liucang-articles','liucang-writing','liucang-book-export'])assert(p.some(p=>p.id===id&&p.enabled));const items=(await call('/api/items')).items;assert(items.every(i=>i.title.startsWith('【合成测试】')&&i.visibility==='private'));assert.equal(items.length,s.created.length);});
  await check('影评只出现在评价的具体电影下，同名作品不混淆',async()=>{const a=await call(`/api/items/${s.films[0].id}/links`),b=await call(`/api/items/${s.films[1].id}/links`);assert.equal(a.reviews.length,2);assert.equal(b.reviews.length,0);assert.equal((await call(`/api/items/${s.reviews[0].id}/links`)).reviewedWork.id,s.films[0].id);});
  await check('随笔引用产生反向链接，并与评价关系分开',async()=>{const links=await call(`/api/items/${s.films[0].id}/links`);assert(links.incoming.some(it=>it.id===s.essays[1].id));});
  await check('错误评价类型、缺少评价对象均拒绝且不留下半条收藏',async()=>{const before=(await call('/api/items')).items.length;for(const reviewTarget of [undefined,s.books[0].id,[s.films[0].id,s.films[1].id]])await call('/api/items','POST',{type:types.essay,title:label('无效关联探针'),fields:{kind:'film-review'},reviewTarget},400);assert.equal((await call('/api/items')).items.length,before);});
  await check('改绑影评原子迁移，再恢复原对象',async()=>{const id=s.reviews[0].id;try{await call('/api/items/'+id,'PATCH',{reviewTarget:s.films[1].id});assert((await call(`/api/items/${s.films[1].id}/links`)).reviews.some(i=>i.id===id));assert(!(await call(`/api/items/${s.films[0].id}/links`)).reviews.some(i=>i.id===id));}finally{await call('/api/items/'+id,'PATCH',{reviewTarget:s.films[0].id});}});
  await check('重复观影记录去重且跨年场次共存',async()=>{const path=`/api/films/${s.films[0].id}/viewings`,body={date:'2026-02-14',venue:'合成电影资料馆',edition:'合成胶片场',note:'完全虚构的场次记录'};const first=await call(path,'POST',body,201),second=await call(path,'POST',body,201);assert.equal(first.id,second.id);assert.equal((await call(`/api/items/${s.films[0].id}/links`)).viewings.length,2);});
  await check('博客和论文资料保留摘要与个人笔记的独立字段',async()=>{const item=(await call('/api/items')).items.find(i=>i.id===s.articles[0].id);assert(item.fields.abstract.includes('合成摘要'));assert(item.body.includes('我的阅读笔记'));assert(!item.body.includes('合成摘要'));});
  await check('重复收藏同源资料不覆盖已有私人笔记',async()=>{const original=s.articles[0];const result=await call('/api/research/collect','POST',{title:original.title,source:original.source,fields:original.fields});assert.equal(result.existing,true);assert.equal(result.item.id,original.id);assert.equal(result.item.body,original.body);});
  await check('草稿允许缺少作品，旧版本更新被阻止',async()=>{const path='/api/writing-drafts/'+s.draft,old=(await call(path)).draft;assert.equal(old.payload.values.reviewTarget,'');await call(path,'PUT',{revision:old.revision,payload:old.payload});await call(path,'PUT',{revision:old.revision,payload:old.payload},409);assert.equal((await call(path)).draft.revision,old.revision+1);});
  await check('停用写作插件保留原稿和评论关联，随后恢复',async()=>{try{await call('/api/plugins/liucang-essays','PATCH',{enabled:false});assert((await call('/api/items')).items.some(i=>i.id===s.essays[0].id));assert.equal((await call(`/api/items/${s.films[0].id}/links`)).reviews.length,2);}finally{await call('/api/plugins/liucang-essays','PATCH',{enabled:true});}});
  await check('未登录者不能读取测试账户私密正文与图片',async()=>{await call(`/api/items/${s.essays[0].id}/read`,'GET',undefined,404,false);const image=await fetch(base+s.image);assert.equal(image.status,404);});
  await check('测试账户不能读取原有账户私密收藏',async()=>{const db=new DatabaseSync(database,{readOnly:true}),before=read('before.json'),row=db.prepare("SELECT id FROM items WHERE visibility='private' AND owner<>? LIMIT 1").get(credentials.owner);db.close();if(row&&before.items.includes(row.id))await call(`/api/items/${row.id}/read`,'GET',undefined,404);});
  await check('被引用的插图禁止删除',async()=>{await call(s.image,'DELETE',undefined,409);});
  const integrity=verifyOriginal();checks.push({name:'原有账户所有数据逐行指纹保持不变',pass:!integrity.changed.length&&!integrity.removed.length&&!integrity.addedForOriginal.length,details:{checkedRows:integrity.checkedRows,changed:integrity.changed.length,removed:integrity.removed.length,addedForOriginal:integrity.addedForOriginal.length}});write('api-checks.json',checks);
  console.log(JSON.stringify({account:credentials.handle,passed:checks.filter(c=>c.pass).length,total:checks.length,failures:checks.filter(c=>!c.pass),originalIntegrity:{changed:integrity.changed.length,removed:integrity.removed.length,addedForOriginal:integrity.addedForOriginal.length,checkedRows:integrity.checkedRows}}));
}
if(process.argv[2]==='seed'){await seed();await audit();}
else if(process.argv[2]==='check')await audit();
else if(process.argv[2]==='integrity')console.log(JSON.stringify(verifyOriginal(process.argv[3]||database),null,2));
else throw new Error('使用 seed --create-on-live / check / integrity');
