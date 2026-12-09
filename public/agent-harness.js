import { validateArguments } from './agent-tools.js';
// Host-owned execution policy, independent of the chat view and tool providers.
export const AGENT_LIMITS = Object.freeze({ rounds: 6, messages: 60, context: 160000, output: 45000 });

export function checkConversation(messages) {
  if (messages.length > AGENT_LIMITS.messages || JSON.stringify(messages).length > AGENT_LIMITS.context) {
    throw new Error('当前对话已达到上下文上限，请开始新对话或缩小材料范围');
  }
}

export async function runAgentTask({ messages, definitions, complete, execute, signal, onMessage, onTool, onRound }) {
  const working = structuredClone(messages);
  // Commit history only after a complete turn. Cancelled or partial tool batches
  // never become orphaned tool messages in the next request.
  for (let round = 0; round < AGENT_LIMITS.rounds; round++) {
    signal.throwIfAborted(); checkConversation(working); onRound?.(round + 1);
    const { message } = await complete(working, signal);
    signal.throwIfAborted();
    if (!message || message.role !== 'assistant' || (message.content != null && typeof message.content !== 'string')) throw new Error('模型返回的消息格式无效');
    const calls = message.tool_calls || [];
    if (!Array.isArray(calls) || calls.length > 8 || new Set(calls.map(c => c?.id)).size !== calls.length) throw new Error('工具调用数量或编号无效');
    // Validate the entire batch before executing any tool.
    const planned = calls.map(call => {
      const definition = definitions.find(t => t.function.name === call?.function?.name);
      if (!definition || call.type !== 'function' || typeof call.id !== 'string') throw new Error('模型请求了未授权工具');
      try { validateArguments(definition, JSON.parse(call.function.arguments)); } catch { throw new Error('模型返回的工具参数无效'); }
      return { call, definition };
    });
    working.push(message); onMessage?.(message);
    if (!calls.length) {
      if (!message.content?.trim()) throw new Error('模型返回了空结果');
      checkConversation(working);
      return { messages: working, completed: true };
    }
    for (const { call, definition } of planned) {
      signal.throwIfAborted(); onTool?.(call, 'running');
      try {
        const output = await execute(call, definition, signal);
        signal.throwIfAborted();
        const serialized = JSON.stringify(output);
        if (typeof serialized !== 'string' || serialized.length > AGENT_LIMITS.output) throw new Error('工具结果过长，请缩小处理范围');
        working.push({ role: 'tool', tool_call_id: call.id, content: serialized });
        onTool?.(call, 'complete', output);
      } catch (error) { onTool?.(call, signal.aborted ? 'stopped' : 'failed'); throw error; }
    }
  }
  return { completed: false };
}
