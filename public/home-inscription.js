import { escapeHtml as escape } from './document-format.js';

// A concise paraphrase of Heidegger's 1969 interview with Richard Wisser.
// Source and the distinction from a verbatim quotation are recorded in /docs.
export const DEFAULT_HOME_INSCRIPTION = Object.freeze({
  text: '改变世界，需要重新理解世界，而理解离不开充分的解释。\n改变的主张本身就立足于某种解释：\n它并未摆脱哲学，而是以哲学为前提。',
  author: '海德格尔',
  source: '1969 年维塞尔访谈（意译）',
});

export function homeInscription(quote, preview = false) {
  if (quote == null && !preview) quote = DEFAULT_HOME_INSCRIPTION;
  const text = quote?.text?.trim() || '';
  if (!text) return preview ? '<p class="muted">写下一段话，在这里预览。</p>' : '<div class="home-inscription-empty"><button class="button quiet" data-action="home-inscription">＋ 留一句话在首页</button></div>';
  const latin = !/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/u.test(text);
  const weight = [...text].reduce((n, char) => n + (char === '\n' ? 18 : /[\x00-\x7f]/.test(char) ? .55 : 1), 0);
  const size = Math.max(latin ? 23 : 18, Math.min(latin ? 46 : 36, (latin ? 270 : 210) / Math.sqrt(Math.max(22, weight))));
  const lines = weight <= 160 && text.includes('\n');
  const content = lines ? text.split('\n').map(line => `<span>${escape(line) || '<br>'}</span>`).join('\n') : escape(text);
  return `<section class="home-inscription ${latin ? 'is-latin' : ''} ${weight > 160 ? 'is-prose' : ''}" aria-label="首页题句" style="--inscription-size:${size.toFixed(1)}px">
    <div class="home-inscription-heading"><span class="home-inscription-mark" aria-hidden="true">“</span><span class="home-inscription-label">题句</span></div>
    <div class="home-inscription-copy"><blockquote${lines ? ' class="has-lines"' : ''}>${content}</blockquote>${quote.author || quote.source ? `<p class="home-inscription-source">${[quote.author, quote.source].filter(Boolean).map(value => escape(value)).join(' · ')}</p>` : ''}</div>
    </section>`;
}

export function inscriptionFields(quote = {}) {
  return `<p class="muted">摘录喜欢的话，或写下自己的句子。署名和出处都可以留空。</p>
    <label>题句<textarea name="text" rows="5" maxlength="1200" autofocus placeholder="给此刻的自己，留一段话。">${escape(quote.text || '')}</textarea></label>
    <div class="form-grid"><label>署名（选填）<input name="author" maxlength="100" value="${escape(quote.author || '')}" placeholder="作者，或你的名字"></label><label>出处（选填）<input name="source" maxlength="200" value="${escape(quote.source || '')}" placeholder="书名、篇名或日期"></label></div>
    <p class="muted">最多 1200 字符，保留换行；字号随长度和屏幕宽度调整。清空题句并保存可恢复默认题句。</p>
    <div class="home-inscription-preview" aria-label="题句预览">${homeInscription(quote, true)}</div>`;
}

export function updateInscriptionPreview(form) {
  form.querySelector('.home-inscription-preview').innerHTML = homeInscription(Object.fromEntries(new FormData(form)), true);
}
