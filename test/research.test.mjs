import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDoi, crossrefRecord, searchResearch, parseArticleMetadata, publicAddress, articleMetadata } from '../src/services/research.mjs';
import { bibliography } from '../public/writing-workspace.js';
import { MARKDOWN, PLAIN_TEXT } from '../public/document-format.js';
import { readFileSync } from 'node:fs';
import { openStore, createGuest } from '../src/store.mjs';
import { migrateWritingPlugins } from '../src/services/writing-plugins.mjs';
import { manifest } from '../src/manifest.mjs';

test('Crossref searches encode filters, paginate and resolve DOI without inventing missing metadata', async () => {
  let address;
  const fixture = { DOI: '10.1234/ABC', title: ['A <i>careful</i> reading'], author: [{given:'Jane',family:'Smith'}], published:{'date-parts':[[2024]]}, type:'book-chapter', abstract:'<jats:p>Actual abstract</jats:p>', 'container-title':['Studies'] };
  const read = async target => { address = new URL(target); return {message:{items:[fixture],'total-results':32}}; };
  const results = await searchResearch({query:'phenomenology & ethics',author:'Smith',from:'2020',until:'2025',page:'2',kind:'book-chapter'},read);
  assert.equal(address.searchParams.get('offset'),'12');
  assert.equal(address.searchParams.get('query.bibliographic'),'phenomenology & ethics');
  assert.match(address.searchParams.get('filter'),/from-pub-date:2020-01-01/);
  assert.equal(results.more,true); assert.equal(results.results[0].doi,'10.1234/abc');
  assert.equal(results.results[0].abstract,'Actual abstract'); assert.equal(results.results[0].author,'Jane Smith');
  const direct = await searchResearch({query:'https://doi.org/10.1234/ABC'},async target => { address=new URL(target); return {message:fixture}; });
  assert.equal(decodeURIComponent(address.pathname),'/works/10.1234/abc'); assert.equal(direct.more,false);
  assert.equal(crossrefRecord({title:['Minimal']}).abstract,'');
  await assert.rejects(searchResearch({query:'x',from:2025,until:2020},read),/起始年份/);
  await assert.rejects(searchResearch({query:'x',page:'21'},read),/20 页/);
  assert.equal(normalizeDoi('not a DOI'),'');
});

test('article metadata remains plain text, quotes source, and refuses private destinations', async () => {
  const r=parseArticleMetadata('<title>Fallback</title><meta property="og:title" content="A &amp; B"><meta name="citation_author" content="One"><meta name="citation_author" content="Two"><meta name="citation_doi" content="10.1234/ABC"><meta name="description" content="&lt;script&gt;bad&lt;/script&gt; abstract">','https://example.org/post');
  assert.equal(r.title,'A & B'); assert.equal(r.author,'One / Two'); assert.equal(r.kind,'paper'); assert.equal(r.source,'https://example.org/post'); assert.doesNotMatch(r.abstract,/<script>/);
  for (const ip of ['127.0.0.1','10.0.0.2','192.168.1.1','172.16.0.1','100.64.0.1','169.254.169.254','::1','::ffff:127.0.0.1','fc00::1','2001:db8::1']) assert.equal(publicAddress(ip),false,ip);
  assert.equal(publicAddress('1.1.1.1'),true); assert.equal(publicAddress('2606:4700:4700::1111'),true);
  assert.equal(publicAddress('192.0.78.12'),true); assert.equal(publicAddress('192.2.1.1'),true);
  assert.equal(publicAddress('192.0.0.1'),false); assert.equal(publicAddress('192.0.2.1'),false);
  await assert.rejects(articleMetadata('http://127.0.0.1/'),/公开互联网/);
  await assert.rejects(articleMetadata('https://example.com:444/'),/标准端口/);
  const item={title:'A [test]',source:r.source,fields:{author:'One',year:2024,doi:'10.1234/abc',venue:'Journal'}};
  assert.match(bibliography(item,MARKDOWN),/https:\/\/example.org\/post/);
  assert.match(bibliography(item,PLAIN_TEXT),/DOI: 10.1234\/abc/);
});

test('separate writing plugins preserve legacy essays, article identities and user variants', () => {
  const db=openStore(':memory:');
  try {
    const load=path=>manifest(JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8')));
    const official=['essays','articles'].map(name=>({spec:load('../plugins/'+name+'.json')}));
    const original=load('../src/migrations/essays-v1.json');
    const combined=load('../src/migrations/essays-combined-v1.json');
    const a=createGuest(db).id,b=createGuest(db).id,c=createGuest(db).id,d=createGuest(db).id;
    const oldArticles=load('../src/migrations/articles-v1.json');
    const personalArticles={...oldArticles,name:'我的资料分类'};
    const insertPlugin=db.prepare('INSERT INTO plugins VALUES (?,?,?,0)');
    insertPlugin.run(d,oldArticles.id,JSON.stringify(oldArticles));
    insertPlugin.run(c,personalArticles.id,JSON.stringify(personalArticles));
    const custom={...combined,name:'My customized writing'};
    for(const [owner,spec] of [[a,original],[b,combined],[c,custom]]) db.prepare('INSERT INTO plugins VALUES (?,?,?,0)').run(owner,spec.id,JSON.stringify(spec));
    db.prepare(`INSERT INTO items (id,owner,title,category,type,fields,body,source,tags,status,visibility,recorded,created,updated)
      VALUES ('stable-article',?,'A paper','文章资料','liucang-essays/article','{}','My own notes','https://example.org','[]','none','private','2026-01-01','2026-01-01','2026-01-01')`).run(b);
    const payload={form:'item',item:'stable-article',book:'',values:{type:'liucang-essays/article',title:'A paper',body:'unfinished'}};
    db.prepare('INSERT INTO writing_drafts VALUES (?,?,?,?,?,1)').run('draft',b,'A paper','2026-01-01',JSON.stringify(payload));
    db.prepare('INSERT INTO shelf_preferences VALUES (?,?,?)').run(b,'type:liucang-essays/article','{"layout":"list"}');
    migrateWritingPlugins(db,official); migrateWritingPlugins(db,official);
    assert.equal(db.prepare('SELECT count(*) n FROM plugins WHERE owner=?').get(a).n,1);
    assert.equal(db.prepare('SELECT enabled FROM plugins WHERE owner=? AND id=?').get(b,'liucang-articles').enabled,0);
    const article=db.prepare('SELECT * FROM items WHERE id=?').get('stable-article');
    assert.equal(article.type,'liucang-articles/article'); assert.equal(article.body,'My own notes');
    assert.equal(article.category,'论文博客');
    const updated=db.prepare('SELECT manifest,enabled FROM plugins WHERE owner=? AND id=?').get(d,oldArticles.id);
    assert.equal(JSON.parse(updated.manifest).name,'论文博客'); assert.equal(updated.enabled,0);
    assert.equal(db.prepare('SELECT manifest FROM plugins WHERE owner=? AND id=?').get(c,oldArticles.id).manifest,JSON.stringify(personalArticles));
    const draft=db.prepare('SELECT * FROM writing_drafts WHERE id=?').get('draft');
    assert.equal(draft.revision,2); assert.equal(JSON.parse(draft.payload).values.type,'liucang-articles/article');
    assert(db.prepare('SELECT 1 FROM shelf_preferences WHERE owner=? AND scope=?').get(b,'type:liucang-articles/article'));
    assert.equal(db.prepare('SELECT manifest FROM plugins WHERE owner=? AND id=?').get(c,custom.id).manifest,JSON.stringify(custom));
  } finally { db.close(); }
});
