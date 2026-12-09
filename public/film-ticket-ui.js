import { escapeHtml as escape } from './document-format.js';
import { TICKET_FIELDS, TICKET_IMAGE_TYPES, TICKET_LAYOUTS, TICKET_PRESETS, TICKET_SCAN_FIELDS, TICKET_SCAN_MAX_SIDE, TICKET_UPLOAD_LIMIT, ticketImagePath, ticketMarkup } from './film-ticket.js';

const button = (label, action, attributes = '') =>
  `<button type="button" class="button secondary" data-ticket-action="${action}" ${attributes}>${escape(label)}</button>`;
const option = (value, label) => `<option value="${escape(value)}">${escape(label)}</option>`;
const ticketInput = (name, label, value, limit, type = 'text') =>
  `<label>${label}<input name="ticket-${name}" type="${type}" maxlength="${limit}" value="${escape(value)}"></label>`;

const fieldOrder = fields => [...fields, ...Object.keys(TICKET_FIELDS).filter(field => !fields.includes(field))];
const templateColors = { paper: '纸色', ink: '文字', accent: '强调色' };

export function mountFilmTicketEditor(form, { title, entry, active, templates, request, ocrEnabled = true }) {
  const container = form.querySelector('[data-ticket-intake]');
  const saved = entry?.ticket;
  const original = saved?.hasOriginal ? ticketImagePath(form.dataset.id, entry.id) : '';
  const model = { saved, original, templates, request, title, ocrEnabled };
  form.filmTicket = model;
  container.innerHTML = `<label class="checkbox"><input type="checkbox" name="ticketEnabled" ${saved || active ? 'checked' : ''}>电子票根</label>
    <div class="ticket-intake" data-ticket-panel>
      <label>${original ? '替换原图' : '添加票根原图'}<input type="file" name="ticketPhoto" accept="${TICKET_IMAGE_TYPES.join(',')}"></label>
      <img class="ticket-scan-image" data-ticket-image alt="票根原图预览" hidden>
      <div class="ticket-intake-actions">${button('识别原图', 'scan', original ? '' : 'disabled')}
        <p class="muted" data-ticket-status role="status"></p></div>
      ${ocrEnabled ? '' : '<p class="muted">票根识别未启用。可手动填写并保存原图，或稍后到插件中心启用「票根识别」。</p>'}
      <div data-scan-result hidden></div>
      <div class="form-grid">
        ${ticketInput('title', '票根片名', saved?.fields.title || title, 150)}
        ${ticketInput('time', '开场时间', saved?.fields.time, 5, 'time')}
        ${ticketInput('hall', '影厅', saved?.fields.hall, 80)}
        ${ticketInput('seat', '座位', saved?.fields.seat, 80)}
        ${ticketInput('price', '票价', saved?.fields.price, 36)}
      </div>
      <details class="surface-section"><summary>票根样式与模板</summary><label>票根模板<select name="ticketTemplate"></select></label>
      <div class="ticket-intake-actions">
        ${button('新建模板', 'new-template')}${button('编辑模板', 'edit-template', 'hidden')}
      </div>
      <div data-ticket-template-editor hidden></div></details>
      <div data-ticket-preview aria-label="电子票根预览"></div>
    </div>`;
  renderTemplateOptions(form, saved ? 'saved' : TICKET_PRESETS[0].id);
  renderOriginal(form);
  renderTicketPreview(form);

  form.addEventListener('input', event => {
    if (event.target.name === 'ticketPhoto') return;
    renderTicketPreview(form);
  });
  form.addEventListener('change', async event => {
    const name = event.target.name;
    try {
      if (name === 'ticketPhoto') {
        const file = event.target.files[0];
        resetScan(form);
        if (model.photoUrl) URL.revokeObjectURL(model.photoUrl);
        model.photo = null;
        model.photoUrl = '';
        if (file && (!TICKET_IMAGE_TYPES.includes(file.type) || !file.size || file.size > TICKET_UPLOAD_LIMIT)) {
          event.target.value = '';
          renderOriginal(form);
          throw new Error('请选择 10 MB 以内的 JPG、PNG 或 WebP 图片');
        }
        model.photo = file;
        model.photoUrl = file ? URL.createObjectURL(file) : '';
        renderOriginal(form);
        if (file) await scanTicket(form);
      } else if (name === 'ticketTemplate' || name === 'ticketEnabled') {
        closeTemplateEditor(form);
        renderTicketPreview(form);
      } else if (name === 'ticket-layout-field') {
        const fields = model.templateDraft.fields;
        model.templateDraft.fields = event.target.checked ? [...fields, event.target.value] : fields.filter(field => field !== event.target.value);
        renderFieldOrder(form);
        renderTicketPreview(form);
      }
    } catch (error) { showError(form, error); }
  });
  container.addEventListener('click', async event => {
    const control = event.target.closest('[data-ticket-action]');
    if (!control || control.disabled) return;
    control.disabled = true;
    try {
      const action = control.dataset.ticketAction;
      if (action === 'scan') await scanTicket(form);
      if (action === 'apply-scan') applyScan(form);
      if (action === 'retake') {
        form.elements.ticketPhoto.value = '';
        form.elements.ticketPhoto.click();
      }
      if (action === 'fill-manual') scanControl(form, control.dataset.field).focus();
      if (action === 'new-template') openTemplateEditor(form, false);
      if (action === 'edit-template') openTemplateEditor(form, true);
      if (action === 'close-template') { closeTemplateEditor(form); renderTicketPreview(form); }
      if (action === 'move-field') moveField(form, control.dataset.field, Number(control.dataset.step));
      if (action === 'save-template') await saveTemplate(form);
      if (action === 'delete-template') await deleteTemplate(form);
    } catch (error) { showError(form, error); }
    finally { control.disabled = false; }
  });
}

function showError(form, error) {
  if (!form.filmTicket) return;
  form.querySelector(form.filmTicket.templateDraft ? '[data-template-status]' : '[data-ticket-status]').textContent = error.message;
}

function renderTemplateOptions(form, key) {
  const { saved, templates } = form.filmTicket;
  const select = form.elements.ticketTemplate;
  select.innerHTML = `${saved ? option('saved', `原票面 · ${saved.template.name}`) : ''}
    <optgroup label="预设">${TICKET_PRESETS.map(template => option(template.id, template.name)).join('')}</optgroup>
    ${templates.length ? `<optgroup label="我的模板">${templates.map(template => option(template.id, template.name)).join('')}</optgroup>` : ''}`;
  select.value = key;
  if (!select.value) select.value = saved ? 'saved' : TICKET_PRESETS[0].id;
}

function selectedTemplate(form) {
  const { saved, templates } = form.filmTicket;
  const key = form.elements.ticketTemplate.value;
  return key === 'saved' ? saved.template :
    [...TICKET_PRESETS, ...templates].find(template => template.id === key) ?? TICKET_PRESETS[0];
}

function readTicketFields(form) {
  return Object.fromEntries(['title', 'time', 'hall', 'seat', 'price'].map(key => [key, form.elements[`ticket-${key}`].value.trim()]));
}

function renderTicketPreview(form) {
  const model = form.filmTicket;
  const panel = form.querySelector('[data-ticket-panel]');
  panel.hidden = !form.elements.ticketEnabled.checked;
  if (panel.hidden) return;
  const source = model.templateDraft ? readTemplate(form) : selectedTemplate(form);
  const editable = model.templates.some(entry => entry.id === form.elements.ticketTemplate.value);
  form.querySelector('[data-ticket-action="edit-template"]').hidden = !editable;
  const { date, venue, edition } = form.elements;
  const fields = readTicketFields(form);
  form.querySelector('[data-ticket-preview]').innerHTML = ticketMarkup({
    ...fields, title: fields.title || model.title, date: date.value, venue: venue.value, edition: edition.value,
  }, source);
}

function renderOriginal(form) {
  const { photoUrl, original } = form.filmTicket;
  const url = photoUrl || original;
  const image = form.querySelector('[data-ticket-image]');
  image.hidden = !url;
  if (url) image.src = url;
  else image.removeAttribute('src');
  form.querySelector('[data-ticket-action="scan"]').disabled = !url || !form.filmTicket.ocrEnabled;
}

function resetScan(form) {
  const model = form.filmTicket;
  model.scan?.abort();
  model.scan = null;
  model.suggestions = null;
  form.querySelector('[data-scan-result]').hidden = true;
  form.querySelector('[data-ticket-status]').textContent = '';
}

async function scanImage(photo) {
  const url = URL.createObjectURL(photo);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, TICKET_SCAN_MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.filter = 'grayscale(1)';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const result = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!result) throw new Error('无法读取图片，可以对照原图手动填写。');
    return result;
  } finally { URL.revokeObjectURL(url); }
}

async function scanTicket(form) {
  resetScan(form);
  const model = form.filmTicket;
  const controller = new AbortController();
  model.scan = controller;
  const status = form.querySelector('[data-ticket-status]');
  const scanButton = form.querySelector('[data-ticket-action="scan"]');
  scanButton.disabled = true;
  status.textContent = '正在识别票根…';
  try {
    let photo = model.photo;
    if (!photo && model.original) {
      const original = await fetch(model.original, { signal: controller.signal });
      if (!original.ok) throw new Error('无法打开票根原图');
      photo = await original.blob();
    }
    if (!photo) return;
    const image = await scanImage(photo);
    const response = await fetch('/api/tickets/ocr', { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: image, signal: controller.signal });
    const result = await response.json();
    if (model.scan !== controller || !form.isConnected) return;
    if (!response.ok) throw new Error(result.error || '识别暂不可用，可以手动填写。');
    showScanResult(form, result);
  } catch (error) {
    if (!controller.signal.aborted) showScanResult(form, {}, '这张图片暂时无法识别。');
  } finally {
    if (model.scan === controller) { model.scan = null; scanButton.disabled = false; }
  }
}

function scanControl(form, key) {
  return form.elements[['date', 'venue'].includes(key) ? key : `ticket-${key}`];
}

function showScanResult(form, { fields = {}, uncertain = [], text = '' }, failure) {
  const suggestions = Object.entries(fields).filter(([key]) => Object.hasOwn(TICKET_SCAN_FIELDS, key));
  const missed = Object.keys(TICKET_SCAN_FIELDS).filter(key => !fields[key] && (key !== 'price' || uncertain.includes(key)));
  form.filmTicket.suggestions = fields;
  form.querySelector('[data-ticket-status]').textContent = failure || (suggestions.length
    ? `识别到 ${suggestions.length} 项，请对照原图核对。`
    : '暂未识别到可用的票面信息。');
  const detail = form.querySelector('[data-scan-result]');
  detail.innerHTML = `${suggestions.length ? `<ul class="ticket-suggestions">${suggestions.map(([key, value]) =>
    `<li>${TICKET_SCAN_FIELDS[key]} · ${escape(value)}</li>`).join('')}</ul>${button('填入建议', 'apply-scan')}` : ''}
    ${missed.length ? `<div class="ticket-scan-advice">
      ${suggestions.length ? `<p>未确认 ${missed.map(key => TICKET_SCAN_FIELDS[key]).join('、')}。</p>` : ''}
      ${uncertain.length ? '<p>部分文字模糊或存在多个结果，需要手动确认。</p>' : ''}
      <p>可以手动填写，也可以在光线均匀处把单张票根拍清楚再试。</p>
      <div class="ticket-intake-actions">${button('重拍或换图', 'retake')}${button('手动填写', 'fill-manual', `data-field="${missed[0]}"`)}</div></div>` : ''}
    ${text ? `<details class="extra"><summary>识别到的文字</summary><pre>${escape(text)}</pre></details>` : ''}`;
  detail.hidden = false;
}

function applyScan(form) {
  const { suggestions } = form.filmTicket;
  for (const [key, value] of Object.entries(suggestions || {})) {
    const control = scanControl(form, key);
    if (control) control.value = value.slice(0, control.maxLength > 0 ? control.maxLength : value.length);
  }
  form.querySelector('[data-ticket-status]').textContent = '已填入建议，可以直接修改。';
  renderTicketPreview(form);
}

function openTemplateEditor(form, editing) {
  const model = form.filmTicket;
  const source = selectedTemplate(form);
  model.templateDraft = { ...source, id: editing ? source.id : '', fields: [...source.fields] };
  const editor = form.querySelector('[data-ticket-template-editor]');
  editor.hidden = false;
  editor.innerHTML = `<div class="ticket-template-edit">
    <label>模板名称<input name="ticket-template-name" maxlength="40" value="${escape(editing ? source.name : '我的票根')}"></label>
    <label>票面标题<input name="ticket-template-heading" maxlength="40" value="${escape(source.heading)}"></label>
    <label>版式<select name="ticket-template-layout">${Object.entries(TICKET_LAYOUTS).map(([key, name]) => option(key, name)).join('')}</select></label>
    <div class="ticket-template-colors">${Object.entries(templateColors).map(([key, label]) =>
      `<label>${label}<input type="color" name="ticket-template-${key}" value="${escape(source[key])}"></label>`).join('')}</div>
    <fieldset class="ticket-template-fields"><legend>显示字段与顺序</legend><div data-field-order></div></fieldset>
    <p class="muted" data-template-status role="status"></p>
    <div class="ticket-intake-actions">
      ${button('保存模板', 'save-template')}${button('取消编辑模板', 'close-template')}
      ${editing ? button('删除模板', 'delete-template') : ''}</div></div>`;
  form.elements['ticket-template-layout'].value = source.layout;
  renderFieldOrder(form);
  renderTicketPreview(form);
}

function renderFieldOrder(form) {
  const { fields } = form.filmTicket.templateDraft;
  form.querySelector('[data-field-order]').innerHTML = fieldOrder(fields).map(key => {
    const index = fields.indexOf(key);
    const label = TICKET_FIELDS[key];
    return `<div class="ticket-template-field"><label class="checkbox"><input type="checkbox" name="ticket-layout-field" value="${key}" ${index >= 0 ? 'checked' : ''}>${label}</label>
      ${index >= 0 ? `<div>${button('↑', 'move-field', `data-field="${key}" data-step="-1" aria-label="上移${label}" ${index ? '' : 'disabled'}`)}
        ${button('↓', 'move-field', `data-field="${key}" data-step="1" aria-label="下移${label}" ${index < fields.length - 1 ? '' : 'disabled'}`)}</div>` : ''}</div>`;
  }).join('');
}

function moveField(form, field, step) {
  const { fields } = form.filmTicket.templateDraft;
  const index = fields.indexOf(field);
  const next = index + step;
  if (index < 0 || next < 0 || next >= fields.length) return;
  [fields[index], fields[next]] = [fields[next], fields[index]];
  renderFieldOrder(form);
  renderTicketPreview(form);
}

function readTemplate(form) {
  const keys = ['name', 'heading', 'layout', ...Object.keys(templateColors)];
  return { version: 1, fields: form.filmTicket.templateDraft.fields,
    ...Object.fromEntries(keys.map(key => [key, form.elements[`ticket-template-${key}`].value.trim()])) };
}

function closeTemplateEditor(form) {
  form.filmTicket.templateDraft = null;
  form.querySelector('[data-ticket-template-editor]').replaceChildren();
  form.querySelector('[data-ticket-template-editor]').hidden = true;
}

async function saveTemplate(form) {
  const model = form.filmTicket;
  const { id } = model.templateDraft;
  const { template } = await model.request(`/api/ticket-templates${id ? `/${id}` : ''}`, id ? 'PATCH' : 'POST', readTemplate(form));
  if (form.filmTicket !== model || !form.isConnected) return;
  model.templates = [...model.templates.filter(entry => entry.id !== template.id), template];
  renderTemplateOptions(form, template.id);
  closeTemplateEditor(form);
  renderTicketPreview(form);
}

async function deleteTemplate(form) {
  const model = form.filmTicket;
  const { id } = model.templateDraft;
  if (!window.confirm('从我的模板中删除这套版式？已保存的票根仍可打开。')) return;
  await model.request(`/api/ticket-templates/${id}`, 'DELETE');
  if (form.filmTicket !== model || !form.isConnected) return;
  model.templates = model.templates.filter(entry => entry.id !== id);
  renderTemplateOptions(form);
  closeTemplateEditor(form);
  renderTicketPreview(form);
}

export async function filmTicketPayload(form, readImage) {
  const model = form.filmTicket;
  if (!form.elements.ticketEnabled.checked) {
    if (!model.saved) return undefined;
    if (window.confirm('移除这张电子票根及其原图？')) return null;
    throw new Error('可重新勾选电子票根后保存');
  }
  if (model.templateDraft) throw new Error('请先保存或取消编辑正在预览的模板');
  const templateId = form.elements.ticketTemplate.value;
  return { ...readTicketFields(form), ...(templateId === 'saved' ? {} : { templateId }),
    ...(model.photo ? { image: await readImage(model.photo, TICKET_UPLOAD_LIMIT, '请选择 10 MB 以内的票根图片'),
      imageName: model.photo.name.slice(0, 180) } : {}) };
}

export function closeFilmTicketEditor(form) {
  const model = form?.filmTicket;
  if (!model) return;
  model.scan?.abort();
  model.scan = null;
  if (model?.photoUrl) URL.revokeObjectURL(model.photoUrl);
  form.filmTicket = null;
}
