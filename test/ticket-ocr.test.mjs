import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveTicketScan, ticketCandidates } from '../src/ticket-ocr-fields.mjs';

const line = (text, confidence = 90) => ({ text, confidence, words: [{ text, confidence }] });
const scan = lines => resolveTicketScan(ticketCandidates(lines));

test('ticket scan isolates reliable digits from unreadable neighboring words and recognizes lettered seats', () => {
  const mixed = { text: '2020-08-07 20:30 WEE', confidence: 50, words: [
    { text: '2020-08-07', confidence: 95 }, { text: '20:30', confidence: 94 }, { text: 'WEE', confidence: 10 },
  ] };
  assert.deepEqual(scan([mixed, line('J排7座'), line('31, 00元'), line('IMAX厅')]).fields,
    { date: '2020-08-07', time: '20:30', seat: 'J 排 7 座', price: '¥31.00', hall: 'IMAX厅' });
});

test('low confidence fields and conflicting screenings stay out of fill suggestions', () => {
  const result = scan([line('影院: 星光影城', 45), line('2026-11-21 19:30'), line('2026-11-22 20:30')]);
  assert.deepEqual(result.fields, {});
  assert.deepEqual(new Set(result.uncertain), new Set(['venue', 'date', 'time']));
  assert.deepEqual(scan([line('Bi 5.9 mmo 1)影院')]).fields, {});
});

test('screening labels outrank printing dates and seconds cannot become a screening time', () => {
  const result = scan([line('片名: 山间故事'), line('场次: 2026-11-21 19:30'),
    line('出票: 2026-11-20 11:22'), line('2026-11-20'), line('20:17:47')]);
  assert.deepEqual(result.fields, { title: '山间故事', date: '2026-11-21', time: '19:30' });
  assert.deepEqual(scan([line('出票'), line('2026-11-20 11:22')]).fields, {});
});
