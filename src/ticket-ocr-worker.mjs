import { fileURLToPath } from 'node:url';
import { parentPort, workerData } from 'node:worker_threads';
import Tesseract from 'tesseract.js';
import { TICKET_SCAN_FIELDS } from '../public/film-ticket.js';
import { resolveTicketScan, ticketCandidates } from './ticket-ocr-fields.mjs';

async function scan(worker, image, mode, rotateAuto = false) {
  await worker.setParameters({ tessedit_pageseg_mode: mode, preserve_interword_spaces: '1' });
  const { data } = await worker.recognize(image, { rotateAuto }, { blocks: true });
  const lines = (data.blocks ?? []).flatMap(block => block.paragraphs.flatMap(paragraph => paragraph.lines));
  const candidates = ticketCandidates(lines);
  return { candidates, text: data.text.trim().slice(0, 8000) };
}

let worker;
try {
  const langPath = fileURLToPath(new URL('../assets/ocr', import.meta.url));
  worker = await Tesseract.createWorker(['chi_sim', 'eng'], Tesseract.OEM.LSTM_ONLY, { langPath, cacheMethod: 'none' });
  const image = Buffer.from(workerData);
  const first = await scan(worker, image, Tesseract.PSM.SINGLE_BLOCK);
  const initial = resolveTicketScan(first.candidates);
  let result = { ...initial, text: first.text };
  if (Object.keys(TICKET_SCAN_FIELDS).some(field => field !== 'price' && !initial.fields[field])) {
    parentPort.postMessage({ preview: result });
    try {
      const second = await scan(worker, image, Tesseract.PSM.SPARSE_TEXT, true);
      const moreFields = Object.keys(resolveTicketScan(second.candidates).fields).length > Object.keys(initial.fields).length;
      result = { ...resolveTicketScan([...first.candidates, ...second.candidates]), text: moreFields ? second.text : first.text || second.text };
    } catch {
      // Keep the completed scan if the second recognition pass fails.
    }
  }
  parentPort.postMessage({ result });
} catch {
  parentPort.postMessage({ error: true });
} finally {
  await worker?.terminate();
}
