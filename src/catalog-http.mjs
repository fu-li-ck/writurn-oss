import { setTimeout as pause } from 'node:timers/promises';
import { check } from './manifest.mjs';

const cache = new Map();
const pending = new Map();
const nextRequest = new Map();
const cooldown = new Map();
const contact = (process.env.LIUCANG_CATALOG_CONTACT || '').replace(/[^\x20-\x7e]/g, '').slice(0, 150);
const userAgent = `Liucang/0.2 (personal collection catalog${contact ? `; ${contact}` : ''})`;

export async function readCatalog(address, { encoding = 'json', interval = 1000, limit = 3_000_000, sameHostRedirect = false, ttl = 300_000, timeout = 10000, authorization, referer } = {}) {
  const start = new URL(address);
  const key = `${encoding}:${start.href}`;
  const cached = cache.get(key);
  if (cached?.until > Date.now()) return cached.value;
  if (pending.has(key)) return pending.get(key);
  check((cooldown.get(start.origin) || 0) <= Date.now(), '资料库请求受限，请稍后重试', 429);

  async function load() {
    let target = start;
    for (let attempt = 0; attempt < 2; attempt++) {
      const planned = Math.max(nextRequest.get(start.origin) || 0, Date.now());
      check(planned - Date.now() < 4500, '资料库请求较多，请稍后重试', 429);
      nextRequest.set(start.origin, planned + interval);
      if (planned > Date.now()) await pause(planned - Date.now());
      let response;
      try {
        response = await fetch(target, {
          redirect: 'manual', signal: AbortSignal.timeout(timeout),
          headers: { 'User-Agent': userAgent, Accept: { json: 'application/json', text: 'application/xml, text/plain', html: 'text/html', bytes: '*/*' }[encoding],
            ...(authorization ? { Authorization: authorization } : {}), ...(referer ? { Referer: referer } : {}) },
        });
      } catch { check(false, '暂时连不上此资料库', 502); }
      if (response.status >= 300 && response.status < 400) {
        await response.body?.cancel();
        const location = response.headers.get('location');
        const destination = location && new URL(location, start);
        if (/(?:^|\.)douban\.com$/.test(start.hostname) && ['accounts.douban.com', 'sec.douban.com'].includes(destination?.hostname)) {
          check(false, '豆瓣要求登录或访问验证', 403);
        }
        check(attempt === 0 && sameHostRedirect && location, '资料库返回了无法使用的跳转', 502);
        target = destination;
        check(target.origin === start.origin && !target.username && !target.password, '资料库返回了无法使用的跳转', 502);
        continue;
      }
      if (response.status === 404) { await response.body?.cancel(); return null; }
      if (!response.ok) {
        if (response.status === 429 || (response.status === 503 && response.headers.has('retry-after'))) {
          const retry = response.headers.get('retry-after');
          const seconds = /^\d+$/.test(retry || '') ? Number(retry) : (Date.parse(retry) - Date.now()) / 1000;
          cooldown.set(start.origin, Date.now() + Math.min(120, Math.max(5, seconds || 15)) * 1000);
        }
        await response.body?.cancel();
        if (response.status === 401 || response.status === 403) check(false, '资料库拒绝了公开访问', 403);
        check(false, response.status === 429 ? '资料库正在限流，请稍后重试' : '资料库暂未返回可用结果', 502);
      }
      const chunks = [];
      let size = 0;
      try {
        for await (const piece of response.body) {
          size += piece.length;
          check(size <= limit, '资料库响应超过大小限制', 502);
          chunks.push(piece);
        }
      } catch (error) { check(false, error.status ? error.message : '资料库响应未读完，请重试', 502); }
      const bytes = Buffer.concat(chunks, size);
      if (encoding === 'bytes') return bytes;
      const text = bytes.toString('utf8');
      if (encoding === 'text' || encoding === 'html') return text;
      try { return JSON.parse(text); } catch { check(false, '资料库返回了无法读取的结果', 502); }
    }
  }

  const task = load().then(value => {
    if (cache.size >= 160) cache.delete(cache.keys().next().value);
    cache.set(key, { until: Date.now() + ttl, value });
    return value;
  }).finally(() => pending.delete(key));
  pending.set(key, task);
  return task;
}

export function catalogUrl(endpoint, query) {
  const url = new URL(endpoint);
  for (const [name, value] of Object.entries(query)) url.searchParams.set(name, String(value));
  return url;
}
