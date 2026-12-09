import { IMPORT_TARGETS } from '../../public/import-files.js';
import { check, date, string } from '../manifest.mjs';
import { id, now } from '../store.mjs';
import { TICKET_FIELDS, TICKET_LAYOUTS, TICKET_PRESETS, TICKET_UPLOAD_LIMIT } from '../../public/film-ticket.js';

export function createFilms({ db, owned, picture }) {
  function filmViewings(owner, item = '') {
    return db.prepare(`SELECT v.id, v.item, v.date, v.venue, v.edition, v.note,
        t.fields AS ticket_fields, t.template AS ticket_template, t.original_mime, t.original_name
      FROM film_viewings v JOIN items i ON i.id=v.item LEFT JOIN film_tickets t ON t.viewing=v.id
      WHERE i.owner=? AND (?='' OR i.id=?) ORDER BY v.date DESC,COALESCE(json_extract(t.fields,'$.time'),'') DESC,v.id`).all(owner, item, item)
      .map(({ ticket_fields, ticket_template, original_mime, original_name, ...entry }) => ({
        ...entry, ...(ticket_fields ? { ticket: { fields: JSON.parse(ticket_fields), template: JSON.parse(ticket_template),
          hasOriginal: Boolean(original_mime), originalName: original_name } } : {}),
      }));
  }

  function ticketTemplate(body) {
    check(body.version === 1 && typeof body.layout === 'string' && Object.hasOwn(TICKET_LAYOUTS, body.layout), '请选择受支持的票根版式');
    check(Array.isArray(body.fields) && body.fields.length && new Set(body.fields).size === body.fields.length &&
      body.fields.every(field => typeof field === 'string' && Object.hasOwn(TICKET_FIELDS, field)), '请选择并排列要展示的票根字段');
    const spec = { version: 1, name: string(body.name, 40, '模板名称', true), heading: string(body.heading, 40, '票面标题', true),
      layout: body.layout, fields: body.fields };
    for (const color of ['paper', 'ink', 'accent']) {
      check(typeof body[color] === 'string' && /^#[0-9a-f]{6}$/i.test(body[color]), '请使用六位十六进制颜色');
      spec[color] = body[color].toLowerCase();
    }
    return spec;
  }

  function saveViewingTicket(owner, viewing, payload, movie, repeated) {
    if (payload === null) {
      check(!repeated, '请打开已有观影记录编辑票根', 409);
      db.prepare('DELETE FROM film_tickets WHERE viewing=?').run(viewing);
      return;
    }
    check(payload && typeof payload === 'object' && !Array.isArray(payload), '请核对电子票根');
    const prior = db.prepare('SELECT fields, template FROM film_tickets WHERE viewing=?').get(viewing);
    const { templateId } = payload;
    check(templateId === undefined || (typeof templateId === 'string' && templateId.length <= 36), '请选择票根模板');
    const selected = templateId && (TICKET_PRESETS.find(spec => spec.id === templateId) ||
      db.prepare('SELECT id, spec FROM ticket_templates WHERE owner=? AND id=?').get(owner, templateId));
    check(!templateId || selected, '票根模板不存在，请重新选择', 404);
    const template = selected?.spec ? { id: selected.id, ...JSON.parse(selected.spec) } :
      selected || (prior ? JSON.parse(prior.template) : TICKET_PRESETS[0]);
    const time = string(payload.time, 5, '开场时间');
    check(!time || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time), '请使用有效的开场时间');
    const fields = JSON.stringify({ title: string(payload.title, 150, '票根片名') || movie.title, time,
      hall: string(payload.hall, 80, '影厅'), seat: string(payload.seat, 80, '座位'), price: string(payload.price, 36, '票价') });
    const layout = JSON.stringify(template);
    const [mime, image] = payload.image === undefined ? [null, null] : picture(payload.image, TICKET_UPLOAD_LIMIT, '请上传 10 MB 以内的有效票根图片');
    check(payload.image === undefined || image, '请上传有效的票根图片');
    const name = image ? string(payload.imageName, 180, '原图文件名').toWellFormed().replace(/[\u0000-\u001f\u007f]/g, '') || '票根原图' : '';
    if (prior && repeated) {
      const original = image && db.prepare('SELECT original FROM film_tickets WHERE viewing=?').get(viewing).original;
      check(prior.fields === fields && prior.template === layout && (!image || (original && image.equals(Buffer.from(original)))),
        '相同的观影记录已有票根。请打开该记录编辑票根。', 409);
      return;
    }
    db.prepare(`INSERT INTO film_tickets (viewing,fields,template,original,original_mime,original_name) VALUES (?,?,?,?,?,?)
      ON CONFLICT(viewing) DO UPDATE SET fields=excluded.fields, template=excluded.template,
        original=COALESCE(excluded.original,film_tickets.original), original_mime=COALESCE(excluded.original_mime,film_tickets.original_mime),
        original_name=CASE WHEN excluded.original IS NULL THEN film_tickets.original_name ELSE excluded.original_name END`)
      .run(viewing, fields, layout, image, mime, name);
  }

  function saveFilmViewing(owner, item, entry, body) {
    const movie = owned(owner, item);
    check(movie?.type === IMPORT_TARGETS.film.type, '电影不存在', 404);
    const day = string(body.date, 10, '观影日期', true);
    check(date(day), '请填写有效的观影日期');
    const values = [day, string(body.venue, 120, '观影地点'), string(body.edition, 120, '观看版本'), string(body.note, 3000, '场次笔记')];
    db.exec('BEGIN IMMEDIATE');
    try {
      // A second screening on the same day is distinct when its start time differs.
      // Missing ticket in an edit preserves the existing ticket and its time.
      const prior = entry && db.prepare('SELECT fields FROM film_tickets WHERE viewing=?').get(entry);
      const time = body.ticket === undefined ? (prior ? JSON.parse(prior.fields).time || '' : '') : string(body.ticket?.time,5,'开场时间');
      check(typeof time === 'string' && (!time || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)), '请使用有效的开场时间');
      const duplicate = db.prepare(`SELECT v.id,t.fields FROM film_viewings v LEFT JOIN film_tickets t ON t.viewing=v.id
        WHERE v.item=? AND v.date=? AND v.venue=? AND v.edition=? AND v.note=?`).all(item, ...values)
        .find(row => (row.fields ? JSON.parse(row.fields).time || '' : '') === time && row.id !== entry);
      let result;
      if (entry) {
        check(!duplicate || duplicate.id === entry, '已有一条相同的观影记录', 409);
        check(db.prepare('UPDATE film_viewings SET date=?,venue=?,edition=?,note=? WHERE id=? AND item=?').run(...values, entry, item).changes, '观影记录不存在', 404);
        result = entry;
      } else if (duplicate) result = duplicate.id;
      else {
        result = id();
        db.prepare('INSERT INTO film_viewings VALUES (?,?,?,?,?,?)').run(result, item, ...values);
        db.prepare("UPDATE items SET status='done',updated=? WHERE id=? AND owner=?").run(now(), item, owner);
      }
      if (body.ticket !== undefined) saveViewingTicket(owner, result, body.ticket, movie, !entry && Boolean(duplicate));
      db.exec('COMMIT');
      return { id: result };
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }


  return { filmViewings, ticketTemplate, saveFilmViewing };
}
