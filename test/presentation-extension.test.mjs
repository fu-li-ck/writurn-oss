import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {manifest} from '../src/manifest.mjs';
import {validateScene,projectPresentation} from '../public/presentation-scene.js';
import {pluginRegistry} from '../public/plugin-platform.js';
import {PRESENTATION_EXTENSION,PLUGIN_PROTOCOL} from '../public/plugin-contracts.js';
const example=name=>JSON.parse(readFileSync(new URL('../examples/'+name+'.json',import.meta.url),'utf8'));
test('versioned extensions have bounded targets, read permissions, and mandatory fallback',()=>{
  const spec=example('floating-home');assert.equal(manifest(spec).contributes[0].contract,PRESENTATION_EXTENSION);
  for(const changes of [{apiVersion:2},{target:'admin'},{permissions:['document.text']},{permissions:['items.summary','network']},{fallback:'none'},{fps:60},{html:'<script/>'}]){
    const bad=structuredClone(spec);Object.assign(bad.contributes[0],changes);assert.throws(()=>manifest(bad));
  }
  assert.ok(PLUGIN_PROTOCOL.contracts.includes(PRESENTATION_EXTENSION));
  assert.equal(pluginRegistry([{...manifest(spec),enabled:false}]).list(PRESENTATION_EXTENSION).length,0);
});
test('projection excludes notes and secrets; reader only receives the selected text',()=>{
  const input=Array.from({length:65},(_,i)=>({id:String(i),title:'标题',category:'书籍',cover:'/api/items/x/cover',body:'private',fields:{secret:'hidden'},source:'private'}));
  const home=projectPresentation('home',input,null,{text:'题记',author:'名字',extra:'secret'});
  assert.equal(home.items.length,60);assert.equal(home.total,65);assert.doesNotMatch(JSON.stringify(home),/private|secret|hidden|\/api/);
  const reader=projectPresentation('reader',input,{id:'one',title:'文稿',text:'文'.repeat(80001)});
  assert.equal(reader.document.text.length,80000);assert.equal(reader.truncated,true);assert.equal(reader.items,undefined);
});
test('scene rejects active markup, CSS URLs, unknown IDs, huge state and unbounded output',()=>{
  const valid={nodes:[{kind:'text',text:'<script>alert(1)</script>',x:10,y:20,itemId:'one'}],state:{page:1}};
  assert.equal(validateScene(valid,['one']).nodes[0].text,valid.nodes[0].text);
  for(const value of [{nodes:[{kind:'foreignObject'}]},{nodes:[{kind:'image',imageId:'unknown'}]},
    {nodes:[{kind:'text',text:'x',fill:'url(https://example.com)'}]},
    {nodes:[{kind:'rect',x:Infinity}]},{nodes:Array(161).fill({kind:'circle'})},{nodes:[],state:'x'.repeat(32769)}])assert.throws(()=>validateScene(value,['one']));
});
test('examples run against projected snapshots and emit valid scenes',async()=>{
  const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
  const data={items:[{id:'one',title:'书籍',category:'书籍',hasCover:false}],total:1,document:{id:'one',title:'我的正文',text:'阅读与思考。'.repeat(200)}};
  for(const name of ['floating-home','spring-reader']){
    const entry=manifest(example(name)).contributes[0];const fn=new AsyncFunction('input',entry.code);
    const frame=validateScene(await fn({data,event:{type:'start'},state:null,motion:true}),['one']);
    const next=validateScene(await fn({data,event:{type:'activate',action:'next'},state:frame.state,motion:true}),['one']);
    assert.ok(next.nodes.length>0);
  }
});
