import assert from 'node:assert/strict';
import test from 'node:test';
import { doubanFileSummary, doubanListAddress, doubanRecords, neteaseAlbum, readDelimited } from '../public/import-files.js';
import { doubanShelf } from '../extensions/douban-export/douban-export.js';
import { projectShare } from '../public/share-card.js';
import { importCoverUrl, normalizeImport, queryWeread, queryWereadBook, queryWereadWritings, shelfRecords } from '../src/imports.mjs';
import { doubanBookCandidates, doubanFilmCandidates, doubanListPage, downloadImportCover, enrichImport, followDoubanImportPages, neteaseDetails, queryDoubanAnnotations, queryDoubanList, queryDoubanWritings, readImportCover } from '../src/import-sources.mjs';

const bookSearchPage = (start, total, items) => `<script>window.__DATA__ = ${JSON.stringify({ start, total, items, error_info: '' })};\nwindow.__USER__ = {}</script>`;
const bookHit = (id, title, abstract = '') => ({ title, url: `https://book.douban.com/subject/${id}/`, abstract, cover_url: 'https://img2.doubanio.com/sample.jpg' });

test('WeRead imports shorten trailing edition notes before truncation and preserve volume identity', () => {
  const titles = ['白夜（全新译本）', '罪与罚(经典版（附导读）)（珍藏版）', '长书名（' + '版本宣传'.repeat(80) + '）',
    '哲学史（上卷）', '哲学史（第2卷）', '一部（带括号）书名', '书名（未闭合', '（仅括号）'];
  const { records } = normalizeImport('weread', 'book', titles.map((title, i) => ({ title, externalId: 'book:' + i, details: '出版社' })));
  assert.deepEqual(records.map(row => row.title), ['白夜', '罪与罚', '长书名', ...titles.slice(3)]);
  assert.equal(records[0].details, '出版社 · 全新译本');
  assert.equal(records[1].details, '出版社 · 经典版（附导读） · 珍藏版');
  assert.deepEqual(normalizeImport('weread', 'book', records).records, records);
  assert.equal(normalizeImport('douban', 'book', [{ title: titles[0] }]).records[0].title, titles[0]);
});

test('Douban film search keeps same-title releases and film collection pages stay on their source', async () => {
  const film = (id, year) => ({ title: `同名影片 (${year})`, url: `https://movie.douban.com/subject/${id}/`, abstract: '中国香港 / 剧情' });
  const read = async value => {
    const address = new URL(value);
    assert.equal(address.origin, 'https://movie.douban.com');
    assert.equal(address.searchParams.get('cat'), '1002');
    const start = Number(address.searchParams.get('start'));
    return bookSearchPage(start, 16, [start ? film('12', '2025') : film('11', '1998'), bookHit('100', '同名书')]);
  };
  const first = await doubanFilmCandidates('同名影片', 0, read);
  const second = await doubanFilmCandidates('同名影片', 1, read);
  assert.equal(first.more, true);
  assert.deepEqual([...first.results, ...second.results].map(row => [row.id, row.title, row.facts.year]),
    [['11', '同名影片', 1998], ['12', '同名影片', 2025]]);

  const seed = 'https://movie.douban.com/people/reader/collect?start=15';
  const result = await followDoubanImportPages([seed], [{ externalId: '11' }], { kind: 'film', read: async address => {
    assert.equal(address, seed);
    return '<h1>看过的电影(2)</h1><ul class="interest-list"><li class="subject-item"><h2><a href="/subject/12/">同名影片</a></h2><div class="intro">2025-04-01 / 中国香港</div><span class="date">2026-10-03</span><span class="rating4-t"></span><p class="comment">原短评</p></li></ul>';
  } });
  assert.deepEqual(result.records.map(row => [row.externalId, row.year, row.date, row.note]), [['11', undefined, undefined, undefined], ['12', 2025, '2026-10-03', '原短评']]);
  assert.equal(doubanShelf('https://movie.douban.com/mine?status=collect')?.kind, 'film');
});

test('Douban data preserves marks, text and stable subject identity', () => {
  const rows = readDelimited('\uFEFF标题,豆瓣链接,状态,标记日期,我的评分,短评\r\n电影一,https://movie.douban.com/subject/42/?from=list,看过,2026/2/3,5,"第一行,有逗号\n第二行写了""引号"""'.replace(/^\uFEFF/, ''));
  const { records } = doubanRecords(rows, 'film', 'queued');
  const normalized = normalizeImport('douban', 'film', records).records[0];
  assert.equal(normalized.externalId, '42');
  assert.equal(normalized.source, 'https://movie.douban.com/subject/42/');
  assert.equal(normalized.date, '2026-02-03');
  assert.equal(normalized.status, 'done');
  assert.equal(normalized.rating, 5);
  assert.equal(normalized.note, '第一行,有逗号\n第二行写了"引号"');
  const nested = doubanRecords({ books: { wish: [{ title: '书', doubanId: '123' }] }, movies: [{ title: '片' }] }, 'book', 'done');
  assert.deepEqual(nested.records.map(row => [row.title, row.status]), [['书', 'queued']]);
  assert.equal(doubanRecords(rows, 'music', 'done').records.length, 0);
});

test('browser book exports keep metadata through the existing JSON importer', () => {
  const source = 'https://book.douban.com/subject/71/';
  const { records } = doubanRecords({ books: [{ title: '导出的书', source, externalId: '71',
    creator: '作者', details: '出版社 · 2022', status: 'done', note: '我的短评', rating: '4' }] }, 'book', 'queued');
  assert.equal(records[0].source, source);
  assert.equal(records[0].details, '出版社 · 2022');
  assert.equal(records[0].status, 'done');
  assert.equal(records[0].note, '我的短评');
  assert.equal(records[0].rating, '4');
});

test('the signed-in Douban shelf can seed a local export while online continuation requires a public list URL', () => {
  const url = 'https://book.douban.com/mine?status=collect&view=secret';
  assert.equal(doubanListAddress(url, 'book'), null);
  const local = doubanShelf(url);
  assert.equal(local.status, 'done');
  assert.equal(local.url.href, 'https://book.douban.com/mine?status=collect');
  assert.equal(doubanShelf('https://book.douban.com/subject/71/'), null);
  assert.equal(doubanShelf('https://example.net/mine?status=collect'), null);
  assert.equal(doubanShelf('http://book.douban.com/mine?status=collect'), null);
});

test('Douban saved-page coverage keeps files, distinct editions and missing pages separate', () => {
  const url = 'https://book.douban.com/people/sample/collect';
  const batch = (number, ids) => ({
    name: `page-${number}.html`, ignored: 0, records: ids.map(externalId => ({ externalId })),
    page: { key: url, status: 'done', number, total: 5, mode: 'grid', sort: 'time', filtered: false,
      nextUrl: number < 3 ? `${url}?start=${number * 15}` : '', firstUrl: number > 1 ? url : '' },
  });
  const first = batch(1, ['1', '2']);
  const second = batch(2, ['2', '3']);
  const third = batch(3, ['4', '5']);
  const partial = doubanFileSummary([first, third]);
  assert.deepEqual(partial.files.map(file => file.count), [2, 2]);
  assert.deepEqual(partial.continuations, [{ status: 'done', count: 4, total: 5, filtered: false, moreUrl: `${url}?start=15`, morePage: 2 }]);
  assert.equal(doubanFileSummary([third]).continuations[0].morePage, 1);
  assert.deepEqual(doubanFileSummary([first, second, third]).continuations, []);
  const filtered = { ...third, page: { ...third.page, filtered: true, firstUrl: '', number: 1 } };
  assert.deepEqual(doubanFileSummary([filtered]).continuations, []);
});

const readListUrl = 'https://book.douban.com/people/reader/collect';
const readListPage = (ids, next = '') => `<h1>示例读过的书(4)</h1><ul class="interest-list">
  ${ids.map(id => `<li class="subject-item"><h2><a href="/subject/${id}/">书 ${id}</a></h2><p class="comment">备注</p></li>`).join('')}
  </ul>${next ? `<div class="paginator"><span class="next"><link rel="next" href="${next}"></span></div>` : ''}`;

test('saved-page continuation follows the same list in order and keeps local records on overlap', async () => {
  const requests = [];
  const local = { title: '保存版本', source: 'https://book.douban.com/subject/11/', status: 'done', note: '快照短评' };
  const result = await followDoubanImportPages([`${readListUrl}?start=15&tag=哲学&mode=list&unrelated=removed`], [local], {
    read: async (url, options) => {
      const address = new URL(url);
      assert.equal(address.pathname, '/people/reader/collect');
      assert.equal(address.searchParams.get('tag'), '哲学');
      assert.equal(address.searchParams.get('mode'), 'list');
      assert.ok(!address.searchParams.has('unrelated'));
      assert.equal(options.authorization, undefined);
      const start = address.searchParams.get('start');
      requests.push(start);
      return start === '15' ? readListPage([11, 12, 13], '?start=30') : readListPage([14]);
    },
  });
  assert.deepEqual(requests, ['15', '30']);
  assert.equal(result.records[0], local);
  assert.deepEqual(result.records.slice(1).map(record => [record.externalId, record.status]), [['12', 'done'], ['13', 'done'], ['14', 'done']]);
  assert.deepEqual(result.online, [{ status: 'done', pages: 2, added: 3, total: 4, issue: '', resumeUrl: '' }]);
});

test('saved-page continuation reports a blocked page and cannot leave the verified account list', async () => {
  const seed = `${readListUrl}?start=15`;
  const stopped = await followDoubanImportPages([seed], [{ externalId: '1' }], {
    read: async url => {
      if (url === seed) return readListPage([2], '?start=30');
      assert.equal(url, `${readListUrl}?start=30`);
      throw Object.assign(new Error(), { status: 403 });
    },
  });
  assert.deepEqual(stopped.records.map(record => record.externalId), ['1', '2']);
  assert.deepEqual(stopped.online, [{ status: 'done', pages: 1, added: 1, total: 4, issue: 'access', resumeUrl: `${readListUrl}?start=30` }]);
  const wrongList = await followDoubanImportPages([seed], [], {
    read: async url => {
      assert.equal(url, seed);
      return readListPage([2], '/people/another/collect?start=30');
    },
  });
  assert.equal(wrongList.online[0].issue, 'format');
  assert.equal(wrongList.online[0].resumeUrl, '');
  const repeated = await followDoubanImportPages([seed], [], {
    read: async url => readListPage([2], `?start=${Number(new URL(url).searchParams.get('start')) + 15}`),
  });
  assert.equal(repeated.online[0].issue, 'repeated');
  for (const bad of ['https://example.net/people/reader/collect', 'https://book.douban.com:8443/people/reader/collect', 'https://book.douban.com/subject/15/', '/people/reader/collect']) {
    await assert.rejects(followDoubanImportPages([bad], [], { read: () => assert.fail('Invalid source was fetched') }), { status: 400 });
  }
});

test('WeRead uses the official endpoint and distinguishes reader completion from audio publication', async () => {
  const shelf = { books: [
    { bookId: '123', title: '读完', finishReading: 1, readUpdateTime: 1795104000, deepLink: 'https://weread.qq.com/web/reader/demo' },
    { bookId: '124', title: '在读', finishReading: 0, readUpdateTime: 1795104000 },
  ], albums: [{ albumInfo: { albumId: '123', name: '有声书', finish: 1 } }] };
  assert.deepEqual(shelfRecords(shelf, false).map(row => [row.externalId, row.status]), [['book:123', 'done'], ['book:124', 'active'], ['audio:123', 'queued']]);
  const result = await queryWeread('wrk-test-local', true, async (url, init) => {
    assert.equal(url, 'https://i.weread.qq.com/api/agent/gateway');
    assert.equal(init.redirect, 'error');
    assert.equal(init.headers.Authorization, 'Bearer wrk-test-local');
    assert.equal(JSON.parse(init.body).api_name, '/shelf/sync');
    return Response.json({ errcode: 0, data: shelf });
  });
  assert.deepEqual(result.map(row => row.title), ['读完']);
  await assert.rejects(queryWeread('wrk-test-local', true, async () => new Response(null, { status: 401 })), { status: 400 });
  const defaultSelection = await queryWeread('wrk-test-local', undefined, async () => Response.json({ data: shelf }));
  assert.deepEqual(defaultSelection.map(row => row.status), ['done', 'active']);
  const details = await queryWereadBook('wrk-test-local', 'book:124', async (url, init) => {
    assert.equal(url, 'https://i.weread.qq.com/api/agent/gateway');
    assert.deepEqual(JSON.parse(init.body), { api_name: '/book/info', skill_version: '1.0.6', bookId: '124' });
    return Response.json({ data: { bookId: '124', title: '样例', isbn: '9787100171144', publisher: '出版社', cover: 'https://cdn.weread.qq.com/test.jpg' } });
  });
  assert.equal(details.isbn, '9787100171144');
  assert.equal(details.details, '出版社');
});

test('reads paginated public Douban lists with the requested reading status', async () => {
  const url = 'https://book.douban.com/people/profile-name/do';
  const html = '<title>样例在读的书</title><ul class="subject-list"><li class="subject-item"><a href="/subject/42/" title="书名"><img src="https://img2.doubanio.com/x.jpg"></a><h2><a href="/subject/42/">书名</a></h2><div class="pub">作者 / 出版社 / 2020-1 / 20元</div><span class="rating3-t"></span><span class="date">2026-01-22 在读</span></li></ul><div class="paginator"><span class="next"><a href="?start=15">后页</a></span></div>';
  const result = doubanListPage(html, url, 'book', 'active');
  assert.equal(result.nextUrl, `${url}?start=15`);
  assert.equal(result.records[0].creator, '作者');
  assert.equal(result.records[0].rating, '3');
  assert.equal(result.records[0].status, 'active');
  const seen = [];
  const shelf = await queryDoubanList('https://www.douban.com/people/profile-name/', 'book', ['active'], async path => {
    seen.push(path);
    return path.includes('?') ? html.replaceAll('/subject/42/', '/subject/43/').replace('class="paginator"', 'class="list-end"') : html;
  });
  assert.deepEqual(seen, [url, `${url}?start=15`]);
  assert.equal(shelf.records.length, 2);
  assert.equal(shelf.sections[0].issue, '');
  await assert.rejects(queryDoubanList('https://example.net/people/profile-name/', 'book', ['active'], async () => assert.fail('Untrusted host')), { status: 400 });
});

test('WeRead imports the authorized account’s own writings across both cursor levels', async () => {
  const calls = [];
  const result = await queryWereadWritings('wrk-test-local', async (url, init) => {
    assert.match(url, /^https:\/\/i\.weread\.qq\.com\//);
    assert.equal(init.headers.Authorization, 'Bearer wrk-test-local');
    const body = JSON.parse(init.body);
    calls.push(body);
    if (body.api_name === '/user/notebooks') {
      return Response.json({ data: body.lastSort ? { books: [{ bookId: '43', reviewCount: 0 }] }
        : { books: [{ bookId: '42', book: { title: '样例书' }, reviewCount: 2, sort: 18 }], hasMore: 1 } });
    }
    assert.equal(body.api_name, '/review/list/mine');
    assert.equal(body.bookid, '42');
    assert.ok(!Object.hasOwn(body, 'bookId'));
    const reviews = body.synckey === 0
      ? [{ review: { reviewId: 'note-1', content: '自己的文字\n第二段', abstract: '引用段落' } }]
      : [{ review: { reviewId: 'note-2', content: '另一篇', bookId: '42' } }, { review: { reviewId: 'wrong-book', content: '不匹配', bookId: '43' } }];
    return Response.json({ data: { reviews, hasMore: body.synckey === 0 ? 1 : 0, synckey: 245 } });
  });
  assert.deepEqual(calls.map(call => call.lastSort ?? call.synckey ?? null), [null, 18, 0, 245]);
  assert.deepEqual(result.records.map(record => [record.externalId, record.bookId, record.body]), [
    ['note-1', 'book:42', '自己的文字\n第二段'], ['note-2', 'book:42', '另一篇'],
  ]);
  assert.equal(result.warnings.length, 1);
});

test('WeRead imports highlights, preserves quote context, and distinguishes personal whole-book reviews', async () => {
  const calls = [];
  const result = await queryWereadWritings('wrk-test-local', async (url, init) => {
    const { api_name, bookId, bookid } = JSON.parse(init.body);
    calls.push(api_name);
    if (api_name === '/user/notebooks') return Response.json({ books: [{ bookId: '42', book: { title: '示例书' }, reviewCount: 2, noteCount: 1 }] });
    if (api_name === '/book/bookmarklist') {
      assert.equal(bookId, '42');
      return Response.json({ updated: [{ bookmarkId: '101', type: 1, bookId: '42', chapterUid: 1, markText: '划线原文' },
        { bookmarkId: '102', type: 0, markText: '书签' }], chapters: [{ chapterUid: 1, title: '第一章' }] });
    }
    assert.equal(bookid, '42');
    return Response.json({ reviews: [
      { review: { reviewId: '101', content: '我的想法', abstract: '想法所引原文', chapterName: '第二章', range: '12-30' } },
      { review: { reviewId: '103', content: '整本点评', isFinish: 1, star: 5 } },
    ] });
  });
  assert.deepEqual(calls, ['/user/notebooks', '/book/bookmarklist', '/review/list/mine']);
  const byId = Object.fromEntries(result.records.map(record => [record.externalId, record]));
  assert.equal(byId['underline-101'].body, '划线原文');
  assert.equal(byId['underline-101'].chapter, '第一章');
  assert.equal(byId['101'].writingKind, 'thought');
  assert.equal(byId['101'].quote, '想法所引原文');
  assert.equal(byId['103'].writingKind, 'review');
  assert.equal(Object.keys(byId).length, 3);
});

test('Douban follows the account list and saves full text only after confirming the reviewer and edition', async () => {
  const list = 'https://book.douban.com/people/sample/reviews';
  const nav = '<div id="db-usr-profile"><a href="/people/canonical/"><img></a><h1>示例的书评(2)</h1></div>';
  const row = (id, host = 'book') => `<div class="review-item"><h2><a href="https://${host}.douban.com/review/${id}/">摘要</a></h2></div>`;
  const result = await queryDoubanWritings('sample', async address => {
    if (address === list) return `${nav}<div class="review-list">${row(10)}${row(999, 'movie')}</div>
      <div class="paginator"><span class="next"><a href="?start=5">下一页</a></span></div>`;
    if (address === `${list}?start=5`) return `${nav}<div class="review-list">${row(11)}</div>`;
    assert.match(address, /\/review\/1[01]\/$/);
    const id = address.split('/').at(-2);
    const author = id === '10' ? 'canonical' : 'another-person';
    return `<h1><span property="v:summary">正文标题</span></h1><div class="main" id="${id}">
      <header class="main-hd"><a href="https://www.douban.com/people/${author}/">作者</a>
      <a href="/subject/42/">对应版本</a><span content="2026-08-17">时间</span></header>
      <div class="review-content"><p>第一段 <strong>加粗字</strong></p><p>第二段<br>换行</p><script>忽略</script></div></div>`;
  });
  assert.deepEqual(result.records, [{ provider: 'douban', externalId: '10', bookId: '42', title: '正文标题',
    body: '第一段 加粗字\n\n第二段\n换行', bookTitle: '对应版本', writingKind: 'review', quote: '', chapter: '',
    date: '2026-08-17', source: 'https://book.douban.com/review/10/' }]);
  assert.match(result.warnings[0], /1 篇书评/);
});

test('Douban notes follow the per-book list beyond the overview and verify the author and edition', async () => {
  const base = 'https://book.douban.com';
  const path = '/people/sample/annotation/';
  const headings = ids => ids.map(id => `<h5><a href="/annotation/${id}/">摘要</a></h5>`).join('');
  const reads = [];
  const result = await queryDoubanAnnotations('sample', async input => {
    const url = new URL(input);
    reads.push(url.pathname + url.search);
    assert.equal(url.origin, base);
    if (url.pathname === path) return `<div id="db-usr-profile"><a href="/people/sample/">用户</a><h1>用户的笔记(1)</h1></div>
      <div class="annotations-item"><h3><a href="${path}42/">版本 (2)</a></h3>${headings([11])}</div>`;
    if (url.pathname === `${path}42/`) return `<div class="mod rnotes">${headings([11, 12])}</div>`;
    assert.match(url.pathname, /\/annotation\/1[12]\//);
    const author = url.pathname.includes('/11/') ? 'sample' : 'outsider';
    return `<h1>真实笔记标题</h1><div class="mod profile"><a href="https://www.douban.com/people/${author}/">作者</a>
    <a href="/subject/42/">版本</a></div><span class="pubtime">2026-01-06 10:00</span><pre id="link-report"><p>正文一</p><p>正文二</p></pre>`;
  });
  assert.deepEqual(reads.slice(0, 2), [path, `${path}42/`]);
  assert.deepEqual(result.records.map(({ externalId, bookId, writingKind, body, source }) => [externalId, bookId, writingKind, body, source]),
    [['annotation-11', '42', 'annotation', '正文一\n\n正文二', `${base}/annotation/11/`]]);
  assert.match(result.warnings[0], /1 篇笔记/);
});

test('Douban previews distinguish a blocked read list from another successfully empty list', async () => {
  const origin = 'https://book.douban.com/people/profile-name';
  const up = async url => {
    if (url === `${origin}/collect?mode=list`) throw Object.assign(new Error('Forbidden'), { status: 403 });
    if (url === `${origin}/do`) return '<title>样例在读的书(2)</title><li class="subject-item"><a href="/subject/42/">样例一</a></li><li class="subject-item"><a href="/subject/43/">样例二</a></li>';
    if (url === `${origin}/wish`) return '<title>样例想读的书(0)</title>';
    assert.equal(url, 'https://www.douban.com/people/profile-name/');
    return `<div id="book"><h2><a href="${origin}/collect">48本读过</a></h2></div>`;
  };
  const result = await queryDoubanList('profile-name', 'book', ['done', 'active', 'queued'], up);
  assert.deepEqual(result.sections.map(({ status, count, total, issue }) => [status, count, total, issue]),
    [['done', 0, 48, 'access'], ['active', 2, 2, ''], ['queued', 0, 0, '']]);
  const blocked = await queryDoubanList('profile-name', 'book', ['done'], up);
  assert.equal(blocked.records.length, 0);
  assert.equal(blocked.sections[0].total, 48);
});

test('recognizes NetEase album links and resolves only named public albums', async () => {
  assert.equal(neteaseAlbum('https://music.163.com/#/album?id=123'), '123');
  assert.equal(neteaseAlbum('https://music.163.com/playlist?id=123'), '');
  assert.equal(neteaseAlbum('https://not-music.163.com/album?id=123'), '');
  const record = await neteaseDetails('123', async url => {
    assert.equal(url, 'https://music.163.com/api/v1/album/123');
    return { album: { id: 123, name: '专辑名', company: '唱片厂牌', artists: [{ name: '艺人' }], picUrl: 'https://p2.music.126.net/test.jpg' } };
  });
  assert.equal(normalizeImport('netease', 'music', [record]).records[0].source, 'https://music.163.com/album?id=123');
  assert.equal(record.creator, '艺人');
  assert.equal(record.details, '唱片厂牌');
});

test('Douban cover previews and downloads share the validated image and public referrer', async () => {
  const url = 'https://img2.doubanio.com/view/subject/s/public/cover.jpg';
  const image = Buffer.concat([Buffer.from('ffd8ff', 'hex'), Buffer.alloc(30)]);
  const read = async (address, options) => {
    assert.equal(address, url);
    assert.equal(options.referer, 'https://www.douban.com/');
    return image;
  };
  assert.deepEqual(await readImportCover(url, read), { mime: 'image/jpeg', bytes: image });
  assert.equal(await downloadImportCover(url, read), 'data:image/jpeg;base64,' + image.toString('base64'));
  assert.equal(await readImportCover('https://img2.doubanio.com.invalid.example/cover.jpg', async () => assert.fail('Untrusted cover host')), null);
  assert.equal(await readImportCover(url, async () => Buffer.from('<html>Not a cover image</html>')), null);
});

test('Douban book searches use the full results and preserve distinct translations on later pages', async () => {
  const read = async address => {
    const url = new URL(address);
    assert.equal(url.pathname, '/subject_search');
    assert.equal(url.searchParams.get('search_text'), '会饮篇');
    const start = Number(url.searchParams.get('start'));
    return start ? bookSearchPage(15, 17, [bookHit('68', '会饮篇', '柏拉图 / 另一译者')]) : bookSearchPage(0, 17, [
      bookHit('66', '会饮篇', '柏拉图 / 甲译 / 示例出版社 / 2024-3'), bookHit('67', '会饮篇', '柏拉图 / 乙译'), bookHit('66', '会饮篇', '柏拉图 / 甲译 / 示例出版社 / 2024-3'),
    ]);
  };
  const first = await doubanBookCandidates('会饮篇', null, 0, { read });
  assert.deepEqual(first.results.map(entry => entry.id), ['66', '67']);
  assert.match(first.results[0].subtitle, /甲译/);
  assert.match(first.results[0].coverUrl, /sample.jpg$/);
  assert.equal(first.more, true);
  const second = await doubanBookCandidates('会饮篇', null, 1, { read });
  assert.deepEqual(second.results.map(entry => entry.id), ['68']);
  assert.equal(second.more, false);
  const fallback = await doubanBookCandidates('会饮篇', null, 0, { read: async address => new URL(address).pathname === '/subject_search' ? '' : [bookHit('66', '会饮篇')] });
  assert.equal(fallback.suggestionsOnly, true);
});

test('official WeRead books link a missing-ISBN edition only when the publication details agree', async () => {
  const book = { title: '同一本书', creator: '[古希腊] 作者', publisher: '示例出版社', translator: '甲译者', published: '2025-09-01 00:00:00' };
  const services = { weread: async () => book,
    read: async () => bookSearchPage(0, 2, [bookHit('41', book.title), bookHit('42', book.title)]),
    douban: async (_kind, id) => ({ ...book, id, creator: '作者', published: '2025-9', translator: id === '41' ? '乙译者' : '甲译者' }),
  };
  const record = { title: '自己命名的条目', externalId: 'book:42', source: 'https://weread.qq.com/web/reader/example42' };
  const options = { lookup: true, apiKey: 'wrk-test-local', download: false };
  const result = await enrichImport(record, 'book', 'weread', options, services);
  assert.equal(result.record.title, record.title);
  assert.equal(result.refs[1].id, '42');
  assert.match(result.refs[1].facts.match, /出版信息一致/);
  const incomplete = await enrichImport(record, 'book', 'weread', options, { ...services, weread: async () => ({ ...book, publisher: '' }),
    read: async () => assert.fail('Incomplete details should not start an automatic lookup') });
  assert.equal(incomplete.refs.length, 1);
  const ambiguous = await enrichImport(record, 'book', 'weread', options, { ...services, douban: async (_kind, id) => ({ ...book, id }) });
  assert.equal(ambiguous.refs.length, 1);
});

test('enrichment fills missing edition and uses a verified ISBN without substituting a different edition', async () => {
  const record = { title: '原有书名', creator: '用户填写的作者', externalId: 'book:123', source: 'https://weread.qq.com/web/reader/example' };
  const verified = '9787100171144';
  const data = await enrichImport(record, 'book', 'weread', { lookup: true, apiKey: 'wrk-test-local', download: false }, {
    weread: async () => ({ creator: '书架作者', isbn: verified, details: '微信版' }),
    doubanIsbn: async () => ({ kind: 'book', id: '42', url: 'https://book.douban.com/subject/42/' }),
    douban: async () => ({ title: '不同版本', isbn: '9780140328721' }),
    read: async () => null,
  });
  assert.equal(data.record.creator, '用户填写的作者');
  assert.equal(data.record.details, '微信版');
  assert.equal(data.record.isbn, verified);
  assert.deepEqual(data.refs.map(ref => ref.provider), ['weread']);
  assert.equal(importCoverUrl('https://cdn.weread.qq.com.invalid.test/cover'), '');
  const ambiguous = await enrichImport({ ...record, creator: '某作者' }, 'book', 'weread', { lookup: true, download: false }, {
    read: async () => assert.fail('No ISBN to compare'),
  });
  assert.equal(ambiguous.record.isbn, undefined);
  assert.deepEqual(ambiguous.refs.map(ref => ref.provider), ['weread']);
});

test('public WeRead metadata fetch uses the imported book ID, then cross-checks the edition ISBN', async () => {
  const source = 'https://weread.qq.com/web/reader/example42';
  const cover = 'https://cdn.weread.qq.com/example.png';
  const isbn = '9780140328721';
  const thumbnail = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(32)]);
  const record = { title: '书名', externalId: 'book:42', source };
  const settings = { sourcePage: true, lookup: true, repair: true };
  const services = {
    read: async url => {
      if (url === cover) return thumbnail;
      if (new URL(url).pathname === '/subject_search') return bookSearchPage(0, 0, []);
      assert.equal(url, 'https://weread.qq.com/web/bookDetail/example42');
      const page = JSON.stringify({ reader: { bookInfo: { bookId: '42', title: '书名', isbn, cover } } });
      return '<script>window.__INITIAL_STATE__=' + page + ';(function(){})();</script>';
    },
    doubanIsbn: async number => { assert.equal(number, isbn); return { kind: 'book', id: '51' }; },
    douban: async () => ({ id: '51', title: '另一站同版', isbn: '0-14-032872-6' }),
  };
  const result = await enrichImport({ ...record, source: source + '?tracking=123' }, 'book', 'weread', settings, services);
  assert.match(result.image, /^data:image\/png;base64,/);
  assert.equal(result.refs[0].url, source);
  assert.equal(result.refs[1].url, 'https://book.douban.com/subject/51/');
  assert.equal(result.refs[1].facts.isbn, isbn);
  const incomplete = await enrichImport(record, 'book', 'weread', settings, { ...services, douban: async () => ({ id: '51', title: '没有 ISBN' }) });
  assert.deepEqual(incomplete.refs.map(ref => ref.provider), ['weread']);
  const unrelated = await enrichImport({ ...record, externalId: 'book:43' }, 'book', 'weread', settings, services);
  assert.equal(unrelated.image, null);
  assert.deepEqual(unrelated.refs.map(ref => ref.provider), ['weread']);
});

test('a minimal share projection excludes private notes, selected metadata and relationships', () => {
  const item = { id: 'one', title: '书名', category: '书籍', body: '仅自己', visibility: 'private',
    fields: { author: '作者' }, displayFields: [{ label: '作者', text: '某人' }], links: ['hidden-link'] };
  const minimal = projectShare(item, []);
  assert.equal(minimal.title, item.title);
  assert.equal(minimal.body, '');
  assert.deepEqual(minimal.displayFields, []);
  assert.equal('links' in minimal, false);
  assert.equal('visibility' in minimal, false);
  assert.equal(projectShare(item, ['body']).body, '仅自己');
});
