import assert from 'node:assert/strict';
import test from 'node:test';
import { catalogFill, catalogForType, isbn13, normalizeIsbn } from '../public/catalog-contract.js';
import { congressRecords } from '../src/catalog-books.mjs';
import { musicRecords } from '../src/catalog-media.mjs';
import { availableCatalogSources, catalogReference, catalogSearch } from '../src/catalog.mjs';
import { manifest } from '../src/manifest.mjs';
import { appleLink, appleMusicRecords, tmdbDetails, tmdbMovies } from '../src/catalog-stores.mjs';

test('normalizes ISBN-13 and ISBN-10 while rejecting a bad checksum', () => {
  assert.equal(normalizeIsbn('ISBN 978-7-5366-9293-0'), '9787536692930');
  assert.equal(normalizeIsbn('ISBN-10: 0-8044-2957-X'), '080442957X');
  assert.equal(normalizeIsbn('9787536692939'), '');
  assert.equal(normalizeIsbn('三体'), null);
  assert.equal(isbn13('080442957X'), '9780804429573');
});

test('catalog fill targets empty metadata and keeps all personal fields outside the plan', () => {
  const type = { key: 'liucang-books/book', fields: [
    { id: 'author', name: '作者', kind: 'text' }, { id: 'isbn', name: 'ISBN', kind: 'text' },
    { id: 'rating', name: '档位', kind: 'select' },
  ] };
  const values = { title: '手写标题', 'ext-author': '自填作者', 'ext-isbn': '', body: '私人笔记', 'ext-rating': 's' };
  const row = { kind: 'book', title: '资料库标题', url: 'https://lccn.loc.gov/2016367147',
    facts: { creator: '资料库作者', isbn: '9787536692930', rating: 'd', body: '外部内容' } };
  assert.deepEqual(catalogFill(type, row, name => values[name]).filter(edit => !edit.keep).map(edit => edit.name), ['source', 'ext-isbn']);
  const custom = { manifestVersion: 2, id: 'custom', name: '自定义书架', version: '1.0.0', contributes: [{
    contract: 'collection.type@1', id: 'reading', name: '阅读记录', fields: [{ id: 'writer', name: '撰写人', kind: 'text' }], catalog: { kind: 'book', fields: { creator: 'writer' } },
  }] };
  assert.equal(catalogForType(manifest(custom).contributes[0]).fields.creator, 'writer');
  custom.contributes[0].catalog.fields.year = 'writer';
  assert.throws(() => manifest(custom), { path: '/contributes/0/catalog/fields/year' });
  assert.throws(() => catalogReference('openlibrary', 'OL123W', '作品而非版本', 'book'), { status: 400 });
});

test('books search Douban only and previously saved catalog addresses remain usable', async () => {
  assert.deepEqual(availableCatalogSources.book.map(([id]) => id), ['douban']);
  for (const provider of ['openlibrary', 'applebooks', 'congress']) {
    await assert.rejects(catalogSearch('book', { provider, query: '三体' }), { status: 400 });
  }
  assert.equal(catalogReference('openlibrary', 'OL43M', 'Edition', 'book').url, 'https://openlibrary.org/books/OL43M');
  assert.equal(catalogReference('applebooks', 'US:42', 'Edition', 'book').url, 'https://books.apple.com/us/book/id42');
  assert.equal(catalogReference('congress', '2016367147', 'Edition', 'book').url, 'https://lccn.loc.gov/2016367147');
});

test('the Library of Congress still distinguishes film holdings from recordings', () => {
  const xml = `<zs:searchRetrieveResponse><mods version="3.8"><titleInfo><title>San ti</title></titleInfo>
    <titleInfo><title>&#x4E09;&#x4F53;</title></titleInfo><name type="personal"><namePart>导演</namePart><role><roleTerm>drt</roleTerm></role></name>
    <typeOfResource>moving image</typeOfResource><originInfo><publisher>Press</publisher><dateIssued>2008</dateIssued></originInfo>
    <identifier type="lccn">2016367147</identifier></mods></zs:searchRetrieveResponse>`;
  const [film] = congressRecords(xml, 'film');
  assert.equal(film.title, '三体');
  assert.equal(film.facts.creator, '导演');
  assert.equal(film.facts.edition, 'Press · 2008');
  assert.equal(congressRecords(xml, 'music').length, 0);
});

test('MusicBrainz separates release IDs and recording IDs', async () => {
  const id = 'c822af36-e7ee-4f17-95c7-75c1ff1af31c';
  const row = { id, title: 'Example', date: '1990-03-01', country: 'JP', media: [{ format: 'CD' }], 'artist-credit': [{ name: 'An artist' }] };
  const [release] = await musicRecords('Example', 'release', async () => ({ releases: [row] }));
  const [recording] = await musicRecords('Example', 'recording', async () => ({ recordings: [row] }));
  assert.equal(release.id, `release:${id}`);
  assert.equal(recording.id, `recording:${id}`);
  assert.match(release.facts.edition, /JP · CD/);
});

test('Apple preserves storefront and matching release or recording identity', async () => {
  const [track] = await appleMusicRecords('Banana Pancakes', { region: 'JP', mode: 'recording', creator: 'Jack Johnson' }, async url => {
    assert.equal(url.searchParams.get('country'), 'JP');
    assert.equal(url.searchParams.get('entity'), 'song');
    assert.equal(url.searchParams.get('term'), 'Banana Pancakes Jack Johnson');
    return { results: [{ kind: 'song', trackId: 12, trackName: 'Banana Pancakes', collectionId: 11, collectionName: 'In Between Dreams', artistName: 'Jack Johnson' }] };
  });
  assert.equal(track.id, 'JP:11:12');
  assert.equal(appleLink(track.id, 'music'), 'https://music.apple.com/jp/album/11?i=12');
  assert.equal(appleLink(track.id, 'music', 'https://music.apple.com/jp/album/edition-name/11?i=12&uo=4'), 'https://music.apple.com/jp/album/edition-name/11?i=12');
  assert.equal(appleLink(track.id, 'music', 'https://example.org/jp/album/wrong/11?i=12'), 'https://music.apple.com/jp/album/11?i=12');
});

test('TMDB request credentials stay with the server-side movie adapter', async () => {
  const mystery = { id: 123, title: '测试电影', release_date: '2020-01-02' };
  const [candidate] = await tmdbMovies('测试电影', async (url, init) => {
    assert.equal(url.origin, 'https://api.themoviedb.org');
    assert.equal(url.searchParams.get('language'), 'zh-CN');
    assert.equal(init.authorization, 'Bearer fixture-only');
    return { results: [mystery] };
  }, 'fixture-only');
  assert.equal(candidate.detail, true);
  const loaded = await tmdbDetails(candidate.id, async url => {
    assert.equal(url.searchParams.get('append_to_response'), 'credits');
    return { ...mystery, credits: { crew: [{ job: 'Director', name: '导演' }, { job: 'Writer', name: '编剧' }] } };
  }, 'fixture-only');
  assert.deepEqual(loaded.facts, { creator: '导演', year: 2020 });
});
