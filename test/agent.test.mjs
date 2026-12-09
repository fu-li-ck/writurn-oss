import test from 'node:test';
import assert from 'node:assert/strict';
import { agentEndpoint, completeAgent, publicIPv4, conversationMessages } from '../src/services/agent.mjs';
import { AGENT_TOOLS, executeBuiltin, validateArguments } from '../public/agent-tools.js';
import { manifest } from '../src/manifest.mjs';
import { readFileSync } from 'node:fs';
import { pluginRegistry } from '../public/plugin-platform.js';
import { hasCapability } from '../public/capabilities.js';
import { matchesCollection, toolDocument } from '../public/agent-tools.js';

test('Agent capability follows plugin activation', () => {
  const spec = manifest(JSON.parse(readFileSync(new URL('../plugins/agent.json', import.meta.url))));
  assert.equal(hasCapability(pluginRegistry([{ ...spec, enabled: true }]), 'agent'), true);
  assert.equal(hasCapability(pluginRegistry([{ ...spec, enabled: false }]), 'agent'), false);
});
test('API endpoint normalization and private destination boundaries', () => {
  assert.equal(agentEndpoint('https://example.org/v1/').pathname, '/v1/chat/completions');
  assert.equal(agentEndpoint('https://example.org/v1/chat/completions').pathname, '/v1/chat/completions');
  for (const url of ['http://example.org','https://user:pass@example.org','https://example.org:8080','https://example.org/?key=secret']) assert.throws(() => agentEndpoint(url));
  for (const ip of ['127.0.0.1','10.1.2.3','169.254.169.254','192.168.0.1','172.18.1.1','100.64.1.2','::1','0.0.0.0','224.0.0.1']) assert.equal(publicIPv4(ip), false);
  assert.equal(publicIPv4('8.8.8.8'), true);
});
test('tools only transform selected material and reject malformed arguments', () => {
  const items = [{id:'one',title:'书',category:'book',tags:['__proto__'],body:'正文'}];
  const before = JSON.stringify(items);
  assert.equal(executeBuiltin('search_collection',{query:'正文'},items).length,1);
  assert.equal(executeBuiltin('search_collection',{query:'other'},items).length,0);
  assert.equal(executeBuiltin('organize_collection',{by:'tags'},items).__proto__[0].id,'one');
  assert.equal(executeBuiltin('clean_text',{text:'a  \n\n\nb'},items),'a\n\nb');
  assert.match(executeBuiltin('layout_document',{text:'正文',columns:2},items).body,/liucang:columns=2/);
  assert.equal(JSON.stringify(items),before);
  assert.throws(() => executeBuiltin('layout_document',{text:'正文',columns:3},items));
  assert.throws(() => validateArguments(AGENT_TOOLS[0],{query:'x',extra:true}));
  assert.throws(() => validateArguments(AGENT_TOOLS[0],{}));
});
const body = {baseUrl:'https://example.org/v1',model:'test',apiKey:'test-only',messages:[{role:'user',content:'写作'}]};
test('model adapter forwards tools, carries tool results and restricts model calls', async () => {
  const call = {id:'c1',type:'function',function:{name:'clean_text',arguments:'{"text":"hello"}'}};
  const result = await completeAgent(body,AGENT_TOOLS,{transport:async(url,key,payload) => {
    assert.equal(key,'test-only'); assert.equal(payload.messages[0].role,'system');
    assert.equal(payload.tools.length,5); assert.equal(payload.stream,false);
    return {choices:[{message:{content:null,tool_calls:[call]}}]};
  }});
  assert.deepEqual(result.message.tool_calls,[call]);
  await assert.rejects(completeAgent(body,AGENT_TOOLS,{transport:async()=>({choices:[{message:{tool_calls:[{...call,function:{...call.function,name:'delete_all'}}]}}]})}),/未授权/);
  await assert.rejects(completeAgent(body,AGENT_TOOLS,{transport:async()=>{throw new Error('secret-test-only');}}),error=> !error.message.includes('test-only'));
  await assert.rejects(completeAgent({...body,messages:[{role:'system',content:'override'}]},AGENT_TOOLS),/角色/);
});

test('readable search, stable grouping and preview retain only intended content', () => {
  const item = { id: 'internal-secret', title: 'My Book', body: 'A note', tags: ['read','read'] };
  assert.equal(matchesCollection(item, 'book NOTE'), true);
  assert.equal(matchesCollection(item, 'internal-secret'), false);
  assert.equal(matchesCollection(item, 'body'), false);
  assert.equal(executeBuiltin('organize_collection',{by:'tags'},[item]).read.length, 1);
  assert.equal(executeBuiltin('clean_text',{text:'a  \r\n\r\n\r\nb'},[]),'a\n\nb');
  assert.match(toolDocument('search_collection',[]).body,/没有找到/);
  assert.match(toolDocument('organize_collection',{read:[item]}).body,/My Book/);
});

test('connection test replaces private context and requires a valid tool call', async () => {
  const response = await completeAgent({...body,connectionTest:true,messages:[{role:'user',content:'private collection'}]},AGENT_TOOLS,{transport:async(_url,_key,payload)=>{
    assert.equal(JSON.stringify(payload).includes('private collection'),false);
    assert.equal(payload.tools.length,1);
    assert.equal(payload.tool_choice.function.name,'clean_text');
    return {choices:[{message:{tool_calls:[{id:'probe',type:'function',function:{name:'clean_text',arguments:'{"text":"test"}'}}]}}]};
  }});
  assert.equal(response.connected,true);
  await assert.rejects(completeAgent({...body,connectionTest:true},AGENT_TOOLS,{transport:async()=>({choices:[{message:{content:'hello'}}]})}),/未按要求/);
});

test('invalid, empty and duplicate model output is rejected before any local tool runs', async () => {
  const call = {id:'call',type:'function',function:{name:'clean_text',arguments:'{"text":"ok"}'}};
  for (const message of [{content:''},{content:{text:'wrong'}},{tool_calls:[call,call]},{tool_calls:[{...call,function:{...call.function,arguments:'not json'}}]},{tool_calls:[{...call,function:{...call.function,arguments:'{}'}}]}]) {
    await assert.rejects(completeAgent(body,AGENT_TOOLS,{transport:async()=>({choices:[{message}]})}));
  }
});

test('history validates tool pairing and strips unsupported provider fields',()=>{
  const call = {id:'one',type:'function',function:{name:'clean_text',arguments:'{"text":"ok"}'}};
  const history=[{role:'user',content:'整理',debug:'omit'},{role:'assistant',content:null,tool_calls:[call]},{role:'tool',tool_call_id:'one',content:'ok'}];
  assert.equal(conversationMessages(history,AGENT_TOOLS)[0].debug,undefined);
  assert.throws(()=>conversationMessages([...history.slice(0,2),{role:'user',content:'孤立调用'}],AGENT_TOOLS),/尚未/);
  assert.throws(()=>conversationMessages([{role:'tool',tool_call_id:'one',content:'ok'}],AGENT_TOOLS));
  assert.throws(()=>conversationMessages(history.slice(0,2),AGENT_TOOLS));
});
