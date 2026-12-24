import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { launch, open } from './harness.mjs';

let browser;
before(async () => (browser = await launch()));
after(() => browser.close());

const FILE = 'Sheared/FileDownload';
const PDF = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj\ntrailer<</Root 1 0 R>>';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const viewer = (page, on) => page.addInitScript((v) => Object.defineProperty(navigator, 'pdfViewerEnabled', { get: () => v }), on);

test('files and forecast', { concurrency: 4 }, async (suite) => {
  const it = (name, fn) => suite.test(name, async () => {
    const opened = [];
    const go = async (...a) => { const o = await open(browser, ...a); opened.push(o.context); return o; };
    try { await fn(go); } finally { await Promise.all(opened.map((c) => c.close())); }
  });
  const course = async (go, bytes, on = true, more = {}) => {
    const o = await go('/', { lang: 2, override: { [FILE]: typeof bytes === 'function' ? bytes : () => ({ bytes }) }, ...more });
    await viewer(o.page, on);
    await o.page.goto('https://uni.tsu.ge/card?course=9001', { waitUntil: 'commit' });
    return { ...o, link: o.page.getByRole('link', { name: 'syllabus.pdf' }), box: o.page.locator('dialog.viewer') };
  };
  await Promise.all([
    it('a syllabus opens in the page as a PDF, and closes', async (go) => {
      const { page, link, box, context } = await course(go, PDF);
      await link.click();
      const src = await box.locator('iframe').getAttribute('src');
      assert.match(src, /^blob:https:\/\/uni\.tsu\.ge\//);
      assert.equal(await page.evaluate(async (u) => (await fetch(u)).headers.get('content-type'), src), 'application/pdf');
      assert.equal(context.pages().length, 1, 'no new tab');
      const [saved] = await Promise.all([page.waitForEvent('download'), box.getByRole('button', { name: 'Download' }).click()]);
      assert.equal(saved.suggestedFilename(), 'syllabus.pdf');
      await box.getByRole('button', { name: 'Close' }).click();
      await box.waitFor({ state: 'detached' });
      assert.equal(await page.evaluate((u) => fetch(u).then(() => 'alive', () => 'gone'), src), 'gone', 'the copy in memory is freed');
    }),
    it('the back button closes the file', async (go) => {
      const { page, link, box } = await course(go, PDF);
      await page.evaluate(() => history.pushState(null, '', location.href));
      await link.click();
      await box.locator('iframe').waitFor();
      await page.evaluate(() => history.back());
      await box.waitFor({ state: 'detached' });
    }),
    it('a Word file and a browser without a PDF viewer get a download instead', async (go) => {
      const word = await course(go, 'PK\u0003\u0004 pretend this is Word');
      await word.link.click();
      await word.box.getByText('such as Word').waitFor();
      assert.equal(await word.box.locator('iframe').count(), 0);
      assert.ok(await word.box.getByRole('button', { name: 'Download' }).isVisible());
      assert.ok((await word.box.boundingBox()).height < 320, 'a short message gets a short box');
      const none = await course(go, PDF, false);
      await none.link.click();
      await none.box.getByText('can’t show PDFs').waitFor();
      assert.equal(await none.box.locator('iframe').count(), 0);
    }),
    it('a web page named .pdf is never shown', async (go) => {
      const { page, link, box } = await course(go, '<script>top.pwned = 1</script>');
      await link.click();
      await box.getByText('such as Word').waitFor();
      assert.equal(await box.locator('iframe').count(), 0);
      assert.equal(await page.evaluate('window.pwned'), undefined);
    }),
    it('a picture is shown, and a failed file can be tried again', async (go) => {
      let broken = true;
      const { link, box } = await course(go, () => (broken ? { fail: 1, status: 500 } : { bytes: PNG }));
      await link.click();
      await box.getByRole('alert').waitFor();
      broken = false;
      await box.getByRole('button', { name: 'Try again' }).click();
      await box.locator('.viewer-image img').waitFor();
    }),
    it('the transcript opens the same way', async (go) => {
      const { page } = await go('/', { lang: 2, override: { 'Card/StudentCardPrint': () => ({ bytes: PDF }) } });
      await viewer(page, true);
      await page.goto('https://uni.tsu.ge/card', { waitUntil: 'commit' });
      await page.getByRole('link', { name: 'Transcript (PDF)' }).click();
      await page.locator('dialog.viewer iframe').waitFor();
    }),
    it('the forecast leads to targets that reach the chosen GPA', async (go) => {
      const { page, errors } = await go('/card', { lang: 2 });
      const box = page.locator('.forecast');
      await box.waitFor();
      const slider = box.getByLabel('The GPA you want:');
      await slider.fill('2.5');
      assert.ok((await box.locator('.way li').count()) > 0);
      await box.getByRole('button', { name: 'Set as my targets' }).click();
      const gpa = page.locator('.facts dd').first();
      await page.waitForFunction(() => Number(document.querySelector('.facts dd').textContent) >= 2.5);
      assert.ok(Number(await gpa.innerText()) < 3);
      await page.reload({ waitUntil: 'commit' });
      assert.equal(await slider.inputValue(), '2.5', 'the goal is remembered');
      await slider.focus();
      await page.keyboard.press('End');
      assert.ok(Number(await slider.inputValue()) < 4, 'stops at what is still possible');
      await slider.fill('0');
      await box.getByText('Your current pace is enough').waitFor();
      assert.deepEqual(errors, []);
    }),
  ]);
});
