import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { manifest } from '../src/manifest.mjs';
import { pluginRegistry } from '../public/plugin-platform.js';
import { activationPlan } from '../public/plugin-dependencies.js';
import { companionPlan } from '../public/plugin-companions.js';
import { createPluginVariant } from '../public/plugin-variants.js';
import { catalogFill } from '../public/catalog-contract.js';
import { COLLECTION_TYPE, HOST_CAPABILITY, SCRIPT_TOOL } from '../public/plugin-contracts.js';

const active=p=>({...manifest(p),enabled:true});
const tool=(id,requires=[])=>active({manifestVersion:2,id,name:id,version:'1.0.0',requires,contributes:[{contract:SCRIPT_TOOL,id:'run',name:'Run',code:'return input;'}]});
const read=name=>JSON.parse(readFileSync(new URL('../'+name,import.meta.url),'utf8'));
const need=plugin=>({contract:SCRIPT_TOOL,plugin});

test('dependency explanations distinguish absent, disabled, upstream blocked and actual cycle members',()=>{
  const plugins=[tool('base'),tool('middle',[need('base')]),tool('leaf',[need('middle')]),tool('missing',[need('absent')]),
    tool('cycle-a',[need('cycle-b')]),tool('cycle-b',[need('cycle-a')]),tool('after-cycle',[need('cycle-a')])];
  plugins[0].enabled=false;
  const registry=pluginRegistry(plugins);
  assert.equal(registry.explain('missing').requirements[0].status,'missing');
  assert.equal(registry.explain('middle').requirements[0].status,'disabled');
  assert.equal(registry.explain('leaf').requirements[0].status,'blocked');
  assert.equal(registry.explain('cycle-a').requirements[0].status,'cycle');
  assert.deepEqual(registry.explain('after-cycle').cycle,[]);
  assert.equal(registry.explain('after-cycle').requirements[0].status,'blocked');
  assert.deepEqual(registry.inspect().cycles,[['cycle-a','cycle-b']]);
});

test('optional edges cannot create activation cycles and exact contribution/capability selectors never accept substitutes',()=>{
  const douban=active(read('plugins/douban.json')),documents=active(read('plugins/documents.json'));
  const consumer=tool('consumer',[{contract:HOST_CAPABILITY,capability:'douban',contribution:'douban'}]);
  // Read actual contribution ID rather than trusting a filename as an API.
  consumer.requires[0].contribution=douban.contributes[0].id;
  const wrong=pluginRegistry([consumer,documents]);assert.equal(wrong.explain('consumer').requirements[0].status,'missing');
  assert.equal(pluginRegistry([consumer,douban]).explain('consumer').status,'ready');
  const optional=tool('optional',[{...need('consumer'),optional:true}]);
  consumer.requires=[need('optional')];
  const registry=pluginRegistry([consumer,optional]);
  assert.equal(registry.list(SCRIPT_TOOL).length,2);assert.equal(registry.inspect().cycles.length,0);
  const {enabled,...spec}=optional;
  assert.throws(()=>manifest({...spec,requires:[{contract:SCRIPT_TOOL,optional:'yes'}]}),/布尔/);
  assert.throws(()=>manifest({...spec,requires:[{contract:SCRIPT_TOOL,capability:'douban'}]}),/宿主/);
  assert.throws(()=>manifest({...spec,requires:[{contract:SCRIPT_TOOL,network:true}]}),/未知/);
});

test('activation plans preserve alternatives and report only consumers that actually become unavailable',()=>{
  const base=tool('base'),alternate=tool('alternate'),consumer=tool('consumer',[{contract:SCRIPT_TOOL,contribution:'run'}]);
  // The consumer cannot self-bootstrap; an available external provider settles it.
  assert.deepEqual(activationPlan([base,alternate,consumer],'base',false).blocked,[]);
  assert.deepEqual(activationPlan([base,tool('consumer',[need('base')]),tool('leaf',[need('consumer')])],'base',false).blocked,['consumer','leaf']);
});

test('matching uses semantics and explicit preference; multiple eligible providers remain ambiguous',()=>{
  const a=active(read('examples/personal-film-notes.json'));
  const b=createPluginVariant(a,{id:'another-film',name:'同名中文不影响识别'});b.enabled=true;
  const registry=pluginRegistry([a,b]);
  assert.equal(registry.match(COLLECTION_TYPE,{kind:'film',role:'ranking'}).length,2);
  assert.equal(registry.match(COLLECTION_TYPE,{kind:'book'}).length,0);
  assert.equal(registry.resolve(COLLECTION_TYPE,{kind:'film'}).status,'ambiguous');
  const selected=registry.resolve(COLLECTION_TYPE,{kind:'film',preferred:['gone/item','another-film/screening']});
  assert.equal(selected.record.key,'another-film/screening');assert.deepEqual(selected.skipped,['gone/item']);
  const field=catalogFill(selected.record,{kind:'film',title:'虚构影片',url:'https://example.org/film',facts:{creator:'合成导演',year:2026}},()=>null);
  assert(field.some(f=>f.name==='ext-maker'&&f.value==='合成导演'));
});

test('companion inference recognizes custom catalog mappings, respects opt-out and keeps disabled providers',()=>{
  const official=['douban','documents','ticket-ocr'].map(name=>manifest(read('plugins/'+name+'.json')));
  const custom=read('examples/personal-film-notes.json');delete custom.requires;
  const disabled={...official[0],enabled:false};
  const plan=companionPlan(custom,[disabled],official);
  assert.deepEqual(plan.install.map(p=>p.id),['liucang-documents','liucang-ticket-ocr']);
  assert.equal(plan.existing[0].enabled,false);assert.equal(disabled.enabled,false);
  assert.equal(companionPlan({...custom,requires:[]},[],official).install.length,0);
  const a=tool('provider-a'),b=tool('provider-b'),consumer=tool('consumer',[{contract:SCRIPT_TOOL}]);
  const ambiguous=companionPlan(consumer,[],[a,b]);assert.equal(ambiguous.install.length,0);assert.equal(ambiguous.unresolved[0].reason,'ambiguous');
});

test('variant authoring preserves official metadata and explicit external dependencies without touching source',()=>{
  const base=read('plugins/films.json');delete base.contributes[0].catalog;
  base.requires=[{contract:HOST_CAPABILITY,capability:'douban',optional:true}];
  base.contributes.push({contract:'appearance.layout@1',id:'layout',name:'排版',target:{surface:'library',type:'liucang-films/film'},tree:{kind:'slot',source:'items'}});
  const before=structuredClone(base),copy=manifest(createPluginVariant({...base,enabled:true,revision:'old'},{id:'my-film'}));
  assert.deepEqual(base,before);assert.equal(copy.contributes[0].catalog.kind,'film');
  assert.equal(copy.contributes[1].target.type,'my-film/film');assert.equal(copy.requires[0].capability,'douban');
  assert.deepEqual(copy.derivedFrom,{id:base.id,version:base.version});assert.equal(copy.enabled,undefined);
  assert.throws(()=>createPluginVariant(read('plugins/douban.json'),{id:'fake-native'}),/宿主/);
});
