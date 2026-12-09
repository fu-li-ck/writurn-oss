import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const { chromium } = await import(process.env.LIUCANG_PLAYWRIGHT_MODULE || 'playwright');
const server = spawn(process.execPath, ['src/server.mjs'], {
  env: { ...process.env, LIUCANG_DB: ':memory:', LIUCANG_PORT: '0' }, windowsHide: true,
});
const closed = once(server, 'close');
let browser;
try {
  const base = await new Promise((resolve, reject) => {
    server.once('exit', () => reject(new Error('Server stopped')));
    server.stdout.on('data', chunk => {
      const match = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) resolve(match[0]);
    });
  });
  browser = await chromium.launch({ executablePath: process.env.LIUCANG_BROWSER, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(base);
  await page.locator('.app-masthead').waitFor();
  assert.ok((await page.request.post(base + '/api/plugins/catalog/liucang-essays', { data: { withCompanions: true } })).ok());
  await page.goto(base + '/writing');
  await page.locator('.writing-guide > summary').click();
  await page.locator('.writing-guide strong').filter({ hasText: '连续按两次回车' }).waitFor();
  await page.locator('[data-work=new]').first().click();
  const view = page.locator('[data-editor-view]');
  const source = page.locator('#body-source');
  const editor = page.locator('.live-source');
  const blocks = page.locator('.live-block');
  for (const columns of [1, 2]) {
    const marker = columns === 2 ? '<!-- liucang:columns=2 -->\n' : '';
    await view.selectOption('edit');
    await source.fill(marker + '## 小节\n\n前半后半\n\n后面的段落');
    await view.selectOption('live');
    await blocks.filter({ hasText: '前半后半' }).click();
    const stack = columns === 2 ? await page.locator('.live-column-stack:has(.live-source)').elementHandle() : null;
    const originalNext = await blocks.last().elementHandle();
    await editor.evaluate(el => el.setSelectionRange(2, 2));
    await page.keyboard.press('Enter');
    assert.equal(await blocks.count(), 3);
    await page.keyboard.press('Enter');
    assert.equal(await blocks.count(), 4, '第二次回车应立即创建独立段落');
    assert.equal(await editor.inputValue(), '后半');
    assert.deepEqual(await editor.evaluate(el => [document.activeElement === el, el.selectionStart]), [true, 0]);
    assert.equal(await originalNext.evaluate(el => el.isConnected), true);
    if (stack) assert.equal(await stack.evaluate(el => el.contains(document.activeElement)), true);
    await page.keyboard.insertText('新的');
    assert.equal(await source.inputValue(), marker + '## 小节\n\n前半\n\n新的后半\n\n后面的段落');
    await blocks.filter({ hasText: '前半' }).click();
    assert.equal(await editor.inputValue(), '前半');
    await blocks.last().click();
    await editor.press('End');
    await editor.press('Enter');
    await editor.press('Enter');
    assert.equal(await editor.inputValue(), '');
    await page.keyboard.insertText('末段');
    await view.selectOption('preview');
    await view.selectOption('live');
    assert.equal(await blocks.count(), 5);
    await blocks.last().click();
    assert.equal(await editor.inputValue(), '末段');
  }
  await page.goto(base + '/docs');
  await page.locator('#dev-writing strong').filter({ hasText: '第二次回车' }).waitFor();
  console.log('Live splits, caret, existing adjacent block, source and preview passed in both column modes.');
} finally {
  await browser?.close();
  server.kill();
  await closed;
}
