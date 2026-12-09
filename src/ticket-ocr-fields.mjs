import { date } from './manifest.mjs';

const minConfidence = 70;
const compact = value => value.normalize('NFKC').replace(/\s/g, '');
const normalize = value => value.normalize('NFKC').replace(/(?<=\p{Script=Han})\s+(?=\p{Script=Han})/gu, '').trim();
const printInfo = /出票|购票时间|下单|订单|支付|打印|取票|有效期|入[场場]时间/;
const screeningInfo = /放映|[开開][场場]|[场場]次|[观觀]影|開始|开始/;
const datePattern = /(?<!\d)(20\d{2})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})(?!\d)/;
const timePattern = /(?<![\d:])([01]?\d|2[0-3])\s*[:时時]\s*([0-5]\d)(?![\d:])/;
const titleLabel = /^(?:电影名称|影片名称|電影名稱|片名|影片|Movie)\s*:\s*(.{1,150})$/i;
const venueLabel = /^(?:影院名称|影院|影城|电影院|電影院|Cinema)\s*:\s*(.{2,120})$/i;
const venueName = /^(?=.{3,80}$)[\p{Script=Han}·（）()\s]{2,}(?:影城|影院|電影院|电影院|電影城)(?:\s*\([\p{Script=Han}\d\s]+\))?$/u;
const hallLabel = /(?:影[厅廳]|[厅廳][号號]|Hall)\s*:\s*([^,;]{1,36})/i;
const hallName = /(?<![\dA-Z])((?:\d{1,2}\s*(?:[号號]\s*)?|IMAX\s*|杜比\s*|激光\s*|巨幕\s*)(?:影)?[厅廳])(?!长)/i;
const seatPattern = /(?<![\dA-Z])(\d{1,3}|[A-Z])\s*排\s*(?:第\s*)?(\d{1,3}[A-Z]?)\s*(?:座|[号號]|$)/i;
const englishSeat = /\bRow\s*[: ]?\s*(\d{1,3}|[A-Z])\s+Seat\s*[: ]?\s*(\d{1,3}[A-Z]?)\b/i;
const priceLabel = /(?:票[价價]|票面[价價]|Price)\s*:?\s*(?:¥\s*)?(\d{1,5}(?:[.,]\s*\d{1,2})?)(?![\d.])/i;
const priceLine = /^(?:¥\s*)?(\d{1,5}(?:[.,]\s*\d{1,2})?)\s*元$/;

function confidenceFor(line, fragment) {
  const parts = line.words.map(word => ({ text: compact(word.text), confidence: word.confidence }));
  const needle = compact(fragment);
  const start = parts.map(part => part.text).join('').indexOf(needle);
  if (start < 0) return line.confidence;
  let end = 0;
  return Math.min(...parts.flatMap(part => {
    const offset = end;
    end += part.text.length;
    return end > start && offset < start + needle.length ? [part.confidence] : [];
  }));
}

export function ticketCandidates(rawLines) {
  const lines = rawLines.map(line => ({ ...line, text: normalize(line.text) })).filter(line => line.text);
  const candidates = [];
  const add = (field, value, line, fragment, priority = 0) => {
    if (value) candidates.push({ field, value, confidence: confidenceFor(line, fragment), priority });
  };
  for (const [index, line] of lines.entries()) {
    const { text } = line;
    const previous = lines[index - 1]?.text || '';
    const printed = printInfo.test(text) || /^(?:出票|购票|下单|订单|支付|打印|取票)(?:时间|日期)?\s*:?$/.test(previous);
    const labeled = screeningInfo.test(text) || /^(?:放映|[开開][场場]|[场場]次|[观觀]影)(?:[时時][间間]|日期)?\s*:?$/.test(previous);
    const day = !printed && datePattern.exec(text);
    const time = !printed && timePattern.exec(text);
    if (day) {
      const value = [day[1], day[2].padStart(2, '0'), day[3].padStart(2, '0')].join('-');
      if (date(value)) add('date', value, line, day[0], labeled ? 2 : time ? 1 : 0);
    }
    if (time && (labeled || day || (/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$/.test(previous) && /^\d{1,2}:\d{2}$/.test(text)))) {
      add('time', `${time[1].padStart(2, '0')}:${time[2]}`, line, time[0], labeled ? 2 : day ? 1 : 0);
    }
    if (printed) continue;

    const title = titleLabel.exec(text)?.[1] ||
      (/^(?:片名|影片|Movie)\s*:?$/i.test(previous) && /^[^:\d].{0,149}$/.test(text) ? text : '');
    add('title', title, line, title, 1);
    const explicitVenue = venueLabel.exec(text)?.[1];
    const venue = explicitVenue || (venueName.test(text) ? text : '');
    add('venue', venue, line, venue, explicitVenue ? 1 : 0);
    const explicitHall = hallLabel.exec(text)?.[1]?.split(/(?=座位|[场場]次|[开開][场場]|放映|票[价價])/)[0].trim();
    const hall = explicitHall || hallName.exec(text)?.[1];
    add('hall', hall, line, hall, explicitHall ? 1 : 0);
    const seat = seatPattern.exec(text) || englishSeat.exec(text);
    if (seat) {
      const digits = seat[0].slice(0, seat[0].lastIndexOf(seat[2]) + seat[2].length);
      add('seat', `${seat[1]} 排 ${seat[2]} 座`, line, digits);
    }
    const explicitPrice = priceLabel.exec(text);
    const price = explicitPrice || priceLine.exec(text);
    if (price) add('price', `¥${price[1].replace(/,\s*/, '.').replace(/\s/g, '')}`, line, price[0], explicitPrice ? 1 : 0);
  }
  return candidates;
}

export function resolveTicketScan(candidates) {
  const fields = {};
  const uncertain = [];
  for (const [field, options] of Map.groupBy(candidates, candidate => candidate.field)) {
    const reliable = options.filter(candidate => candidate.confidence >= minConfidence);
    const highest = Math.max(...reliable.map(candidate => candidate.priority));
    const values = new Set(reliable.filter(candidate => candidate.priority === highest).map(candidate => candidate.value));
    if (values.size === 1) fields[field] = values.values().next().value;
    else uncertain.push(field);
  }
  return { fields, uncertain };
}
