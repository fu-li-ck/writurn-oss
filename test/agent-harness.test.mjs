import test from 'node:test';
import assert from 'node:assert/strict';
import { runAgentTask, checkConversation } from '../public/agent-harness.js';
import { AGENT_TOOLS } from '../public/agent-tools.js';
const user = [{role:'user',content:'整理'}];
const call = {id:'one',type:'function',function:{name:'clean_text',arguments:'{"text":"a"}'}};
const assistant = {role:'assistant',content:null,tool_calls:[call]};
const base = () => ({messages:user,definitions:AGENT_TOOLS,signal:new AbortController().signal,execute:async()=> 'a'});

test('harness retains completed tool turns for follow-ups without mutating previous history',async()=>{
  let round=0;
  const result = await runAgentTask({...base(),complete:async messages=>{
    if(round++ === 0) return {message:assistant};
    assert.equal(messages.at(-1).tool_call_id,'one');
    return {message:{role:'assistant',content:'完成'}};
  }});
  assert.equal(result.completed,true); assert.equal(user.length,1);
  const follow = await runAgentTask({...base(),messages:[...result.messages,{role:'user',content:'缩短'}],complete:async messages=>{
    assert.equal(messages[2].role,'tool'); return {message:{role:'assistant',content:'简版'}};
  }});
  assert.equal(follow.messages.length,6);
});
test('batch preflight rejects malformed later calls before any execution',async()=>{
  let executed=0;
  await assert.rejects(runAgentTask({...base(),execute:async()=>{executed++;},complete:async()=>({message:{...assistant,tool_calls:[call,{...call,id:'two',function:{...call.function,arguments:'{}'}}]}})}),/参数/);
  assert.equal(executed,0);
});
test('cancelled and exhausted tasks never return partial history to commit',async()=>{
  const controller=new AbortController();
  await assert.rejects(runAgentTask({...base(),signal:controller.signal,complete:async()=>({message:assistant}),execute:async()=>{controller.abort();return 'a';}}),/abort/i);
  const result=await runAgentTask({...base(),complete:async()=>({message:assistant})});
  assert.equal(result.completed,false); assert.equal(result.messages,undefined);
  assert.throws(()=>checkConversation([{role:'user',content:'a'.repeat(160001)}]),/上限/);
});
