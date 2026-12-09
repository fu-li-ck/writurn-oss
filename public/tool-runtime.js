import { TOOL_LIMIT, TOOL_TIMEOUT } from './capabilities.js';

export function runIsolatedTool(tool, input, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('已取消', 'AbortError'));
    if (typeof input !== 'string' || input.length > TOOL_LIMIT) return reject(new Error('输入最多 20 万字符'));
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.title = '离线工具隔离环境';
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.src = '/tool-sandbox.html';
    const token = crypto.randomUUID();
    let sent = false;
    const finish = (error, output) => {
      clearTimeout(timer);
      removeEventListener('message', receive);
      signal?.removeEventListener('abort', cancel);
      frame.contentWindow?.postMessage({ type: 'cancel' }, '*');
      frame.remove();
      if (error) reject(error); else resolve(output);
    };
    const cancel = () => finish(new DOMException('已取消', 'AbortError'));
    const receive = event => {
      if (event.source !== frame.contentWindow) return;
      const message = event.data;
      if (message?.type === 'ready' && !sent) {
        sent = true;
        frame.contentWindow.postMessage({ type: 'run', token, code: tool.code, input }, '*');
      } else if (message?.type === 'result' && message.token === token) {
        if (typeof message.output === 'string' && message.output.length <= TOOL_LIMIT) finish(null, message.output);
        else finish(new Error(typeof message.error === 'string' ? message.error.slice(0, 300) : '工具输出格式无效'));
      }
    };
    const timer = setTimeout(() => finish(new Error('工具启动或运行超时，已停止')), TOOL_TIMEOUT + 1500);
    addEventListener('message', receive);
    signal?.addEventListener('abort', cancel, { once: true });
    document.body.append(frame);
  });
}
