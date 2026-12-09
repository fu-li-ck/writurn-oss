import { escapeHtml as escape } from './document-format.js';

export const TICKET_UPLOAD_LIMIT = 10_000_000;
export const TICKET_SCAN_LIMIT = 4_000_000;
export const TICKET_SCAN_MAX_SIDE = 1800;
export const TICKET_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export const TICKET_FIELDS = {
  date: '观影日期', time: '开场时间', venue: '影院', hall: '影厅', seat: '座位', edition: '版本', price: '票价',
};
export const TICKET_SCAN_FIELDS = { title: '片名', venue: TICKET_FIELDS.venue, date: TICKET_FIELDS.date,
  time: TICKET_FIELDS.time, hall: TICKET_FIELDS.hall, seat: TICKET_FIELDS.seat, price: TICKET_FIELDS.price };
export const TICKET_LAYOUTS = { strip: '横式长票', program: '竖式场刊' };
export const TICKET_PRESETS = [
  { id: 'cinema', version: 1, name: '影院长票', heading: '电影票', layout: 'strip', paper: '#f6e7ce', ink: '#342819',
    accent: '#a74624', fields: ['date', 'time', 'hall', 'seat', 'venue', 'edition', 'price'] },
  { id: 'program', version: 1, name: '放映场刊', heading: '放映入场券', layout: 'program', paper: '#183037', ink: '#fff2d9',
    accent: '#f1b879', fields: ['venue', 'date', 'time', 'hall', 'seat', 'edition', 'price'] },
];

export const ticketImagePath = (item, viewing) => `/api/films/${encodeURIComponent(item)}/viewings/${encodeURIComponent(viewing)}/ticket/original`;

export function ticketMarkup(data, template) {
  const { heading, layout, paper, ink, accent, fields } = template;
  const color = (value, fallback) => /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
  return `<article class="cinema-ticket cinema-ticket--${layout === 'program' ? 'program' : 'strip'}"
      style="--ticket-paper:${color(paper, '#f6e7ce')};--ticket-ink:${color(ink, '#342819')};--ticket-accent:${color(accent, '#a74624')}">
    <div class="cinema-ticket-main"><p class="cinema-ticket-heading">${escape(heading)}</p><strong class="cinema-ticket-title">${escape(data.title || '未填写片名')}</strong></div>
    <dl class="cinema-ticket-fields">${fields.filter(key => Object.hasOwn(TICKET_FIELDS, key)).map(key =>
      `<div><dt>${TICKET_FIELDS[key]}</dt><dd>${escape(data[key] || '—')}</dd></div>`).join('')}</dl>
  </article>`;
}
