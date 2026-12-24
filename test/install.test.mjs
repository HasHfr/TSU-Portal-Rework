// The install page in docs/, served from this computer. Links are checked, not opened.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { launch } from './harness.mjs';

const TYPES = { html: 'text/html', css: 'text/css', js: 'text/javascript', webp: 'image/webp', woff2: 'font/woff2' };
const root = new URL('../docs/', import.meta.url);
const server = http.createServer(async (req, res) => {
  const path = req.url.split('?')[0].slice(1) || 'index.html';
  try {
    const body = await readFile(new URL(path, root));
    res.writeHead(200, { 'Content-Type': TYPES[path.split('.').pop()] ?? 'text/plain' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
let browser, base;
before(async () => {
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await launch();
});
after(async () => {
  await browser.close();
  server.close();
});

const UA = {
  chrome: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
  firefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0',
  android: 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
};
async function visit(t, { ua = 'chrome', width = 1280, height = 800, calm = true, dark = false } = {}) {
  const context = await browser.newContext({ userAgent: UA[ua], viewport: { width, height }, reducedMotion: calm ? 'reduce' : 'no-preference', colorScheme: dark ? 'dark' : 'light', permissions: ['clipboard-read', 'clipboard-write'] });
  t.after(() => context.close());
  context.setDefaultTimeout(6000);
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('response', (r) => r.status() >= 400 && problems.push(r.status() + ' ' + r.url()));
  await page.goto(base);
  await page.waitForSelector('h1');
  return { page, problems };
}
const current = (page) => page.locator('.route [aria-current]').innerText();
const button = (page, name) => page.getByRole('button', { name, exact: true });

test('install page', { concurrency: 4 }, async (suite) => {
  await Promise.all([
    suite.test('recognises the browser', async (t) => {
      for (const [ua, name] of [['chrome', 'Chrome'], ['edge', 'Edge'], ['firefox', 'Firefox'], ['android', 'Android']]) {
        const { page } = await visit(t, { ua });
        assert.equal(await page.locator('.pick .lamp').count(), 1);
        assert.match(await page.locator('.pick .lamp').innerText(), new RegExp('^' + name));
      }
      const { page } = await visit(t, { ua: 'iphone', width: 390, height: 844 });
      assert.equal(await page.locator('.pick .lamp').count(), 0);
      assert.match(await page.locator('#words').innerText(), /iPhone/);
    }),
    suite.test('Chrome: every step in order, in English, with the right links', async (t) => {
      const { page, problems } = await visit(t);
      await button(page, 'English').click();
      await page.locator('[data-browser="chrome"]').click();
      await page.getByRole('heading', { name: 'Install Violentmonkey' }).waitFor();
      assert.match(await page.locator('[data-main]').getAttribute('href'), /^https:\/\/chromewebstore\.google\.com\/.*jinjaccalgkegednnccohejagnlnfdag$/);
      await button(page, 'Next').click();
      await button(page, 'Copy the address').click();
      await button(page, 'Copied').waitFor();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'chrome://extensions/?id=jinjaccalgkegednnccohejagnlnfdag');
      await button(page, 'Next').click();
      const header = await readFile(new URL('../dist/tsu-portal.user.js', import.meta.url), 'utf8');
      assert.equal(await page.locator('[data-main]').getAttribute('href'), header.match(/@downloadURL\s+(\S+)/)[1]);
      await button(page, 'Next').click();
      assert.equal(await page.locator('[data-main]').getAttribute('href'), 'https://uni.tsu.ge/');
      assert.equal(await button(page, 'Next').count(), 0);
      assert.deepEqual(problems, []);
    }),
    suite.test('Firefox needs no permission step, Android leads to Firefox', async (t) => {
      const a = await visit(t, { ua: 'firefox' });
      await a.page.locator('[data-browser="firefox"]').click();
      assert.equal(await a.page.locator('.route li').count(), 4);
      const c = await visit(t, { ua: 'android', width: 390, height: 844 });
      assert.equal(await c.page.locator('[data-browser="chrome"]').count(), 0);
      await c.page.locator('[data-browser="android"]').click();
      assert.match(await c.page.locator('[data-main]').getAttribute('href'), /org\.mozilla\.firefox$/);
    }),
    suite.test('comes back to the same step, and damaged memory is harmless', async (t) => {
      const { page, problems } = await visit(t);
      await page.locator('[data-browser="edge"]').click();
      await page.locator('[data-go="3"]').click();
      await page.reload();
      assert.equal(await current(page), 'დაყენება');
      await page.evaluate(() => localStorage.setItem('install', '{"browser":"toString","step":99}'));
      await page.reload();
      assert.equal(await current(page), 'ბრაუზერი');
      assert.deepEqual(problems, []);
    }),
    suite.test('with animation: quick clicks end on the right step', async (t) => {
      const { page, problems } = await visit(t, { calm: false });
      await page.locator('[data-browser="chrome"]').click();
      for (const n of [2, 4, 1, 3]) await page.locator(`[data-go="${n}"]`).click();
      await page.getByRole('heading', { name: 'დააყენე პორტალი' }).waitFor();
      await page.locator('.window.s1').waitFor(); // the shown press on Install happened
      assert.equal(await page.locator('#words').evaluate((el) => getComputedStyle(el).opacity), '1');
      assert.deepEqual(problems, []);
    }),
    ...[[1280, 800], [768, 1024], [390, 844], [320, 640]].map(([width, height]) =>
      suite.test(`nothing overflows at ${width}`, async (t) => {
        const { page } = await visit(t, { width, height });
        for (const lang of ['ka', 'en']) {
          if (lang === 'en') await page.locator('#lang').click();
          for (let i = 0; i < 5; i++) {
            if (i) await (i === 1 && lang === 'ka' ? page.locator('[data-browser="chrome"]') : page.locator(`[data-go="${i}"]`)).click();
            else if (lang === 'en') await page.locator('[data-go="0"]').click();
            await page.waitForFunction((n) => document.querySelector('.route [aria-current]')?.dataset.go === String(n), i);
            const bad = await page.evaluate(() => {
              const out = [];
              if (document.documentElement.scrollWidth > innerWidth) out.push('page');
              for (const el of document.querySelectorAll('h1, .words *, .route button, .demo .key, .demo .mark, .demo .line')) {
                const r = el.getBoundingClientRect();
                if (r.width && (r.left < -1 || r.right > innerWidth + 1 || !el.matches('.want') && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline')) out.push(el.className + ' ' + el.textContent.slice(0, 30));
              }
              // The sun stands on the current step.
              const mid = (r) => r.left + r.width / 2;
              const line = document.querySelector('.track').getBoundingClientRect();
              const n = document.querySelectorAll('.route li').length;
              const stop = document.querySelector('.route [aria-current]');
              if (Math.abs(line.left + (line.width * stop.dataset.go) / (n - 1) - mid(stop.getBoundingClientRect())) > 1) out.push('sun is off its step');
              const demo = document.querySelector('.demo');
              if (demo) for (const el of demo.querySelectorAll('.key, .line, .done')) if (el.getBoundingClientRect().bottom > demo.getBoundingClientRect().bottom) out.push('cut off: ' + el.textContent);
              return out;
            });
            assert.deepEqual(bad, [], `${lang} step ${i}`);
          }
        }
      })),
  ]);
});
