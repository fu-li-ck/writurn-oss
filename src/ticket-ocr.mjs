import { Worker } from 'node:worker_threads';
import { TICKET_SCAN_LIMIT, TICKET_SCAN_MAX_SIDE } from '../public/film-ticket.js';
import { check } from './manifest.mjs';

let running = 0;

export async function recognizeTicket(req) {
  check(req.headers['content-type'] === 'image/png', '请上传用于识别的 PNG 图片', 415);
  check(!(Number(req.headers['content-length']) > TICKET_SCAN_LIMIT), '识别图片过大', 413);
  check(running < 2, '正在识别其他票根，请稍后重试', 429);
  running++;
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > TICKET_SCAN_LIMIT) { req.resume(); check(false, '识别图片过大', 413); }
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks, size);
    check(size >= 33 && bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' &&
      bytes.toString('ascii', 12, 16) === 'IHDR', '无法读取图片，请重新选择', 415);
    const width = bytes.readUInt32BE(16);
    const height = bytes.readUInt32BE(20);
    check(width > 0 && height > 0 && Math.max(width, height) <= TICKET_SCAN_MAX_SIDE, '识别图片尺寸过大', 413);
    const image = Uint8Array.from(bytes);
    return await new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./ticket-ocr-worker.mjs', import.meta.url), {
        workerData: image, transferList: [image.buffer], resourceLimits: { maxOldGenerationSizeMb: 128 },
      });
      let preview;
      const fail = message => {
        if (preview) resolve(preview);
        else reject(Object.assign(new Error(message), { status: 422 }));
      };
      const timeout = setTimeout(() => { fail('识别超时，可以根据原图手动填写。'); void worker.terminate(); }, 25_000);
      worker.on('message', message => {
        if (message.preview) preview = message.preview;
        else if (message.result) resolve(message.result);
        else fail('识别暂不可用，可以根据原图手动填写。');
      });
      worker.once('error', () => fail('无法识别这张图片，可以根据原图手动填写。'));
      worker.once('exit', () => { clearTimeout(timeout); fail('识别已结束，可以根据原图手动填写。'); });
    });
  } finally { running--; }
}
