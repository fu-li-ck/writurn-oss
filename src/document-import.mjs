import { Worker } from 'node:worker_threads';
import { DOCUMENT_UPLOAD_LIMIT } from '../public/writing-tools.js';
import { check } from './manifest.mjs';

const documentKinds = new Set(['docx', 'pdf', 'txt', 'md', 'markdown']);
let running = 0;

export async function previewDocument(req, kind) {
  check(documentKinds.has(kind), '请选择 DOCX、PDF、TXT 或 Markdown 文件', 415);
  check(req.headers['content-type'] === 'application/octet-stream', '请以文件内容上传文稿', 415);
  check(!(Number(req.headers['content-length']) > DOCUMENT_UPLOAD_LIMIT), '文稿文件最多 10 MB', 413);
  check(running < 3, '正在读取其他文稿，请稍后重试', 429);
  running += 1;
  try {
    const parts = [];
    let size = 0;
    for await (const part of req.iterator({ destroyOnReturn: false })) {
      size += part.length;
      if (size > DOCUMENT_UPLOAD_LIMIT) {
        req.resume();
        check(false, '文稿文件最多 10 MB', 413);
      }
      parts.push(part);
    }
    check(size > 0, '文件为空');
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const part of parts) { bytes.set(part, offset); offset += part.length; }
    return await new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./document-import-worker.mjs', import.meta.url), {
        workerData: { bytes, kind }, transferList: [bytes.buffer], resourceLimits: { maxOldGenerationSizeMb: 192 },
      });
      const fail = (message, status = 422) => reject(Object.assign(new Error(message), { status }));
      const limit = setTimeout(() => {
        fail('读取文稿超时，请尝试拆分文件后导入');
        void worker.terminate();
      }, 12_000);
      worker.once('message', result => result.error ? fail(result.error) : resolve(result));
      worker.once('error', () => fail('无法读取这份文稿，请检查文件或重新导出'));
      worker.once('exit', () => {
        clearTimeout(limit);
        fail('无法读取这份文稿，请检查文件或重新导出');
      });
    });
  } finally { running -= 1; }
}
