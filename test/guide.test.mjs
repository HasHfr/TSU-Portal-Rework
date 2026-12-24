import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { compare, due, NEWS, newsSince } from '../src/news.js';
import { launch, open, version } from './harness.mjs';
import { user } from './fixtures.mjs';

test('versions compare by number, not by text', () => {
  assert.ok(compare('2.10.0', '2.9.9') > 0);
  assert.ok(compare('2.7.0', '3.0.0') < 0);
  assert.equal(compare('2.7.0', '2.7.0'), 0);
});
test('who sees the welcome screen and who sees the news', () => {
  assert.equal(due(null, false, '2.7.0'), 'welcome', 'new student');
  assert.equal(due(null, true, '2.7.0'), 'news', 'used a version from before the welcome screen');
  assert.equal(due({ step: 2 }, true, '2.7.0'), 'welcome', 'left the welcome screen halfway');
  assert.equal(due({ seen: '2.7.0' }, true, '2.7.0'), null);
  assert.equal(due({ seen: '2.7.0' }, true, '2.10.0'), 'news');
  assert.equal(due({ seen: '2.8.0' }, true, '2.7.0'), null, 'an older version has no news');
});
test('news covers every version that was skipped', () => {
  const news = [['2.10.0', []], ['2.9.0', []], ['2.8.0', []]];
  assert.deepEqual(newsSince('2.8.0', news).map(([v]) => v), ['2.10.0', '2.9.0']);
  assert.deepEqual(newsSince(undefined, news).map(([v]) => v), ['2.10.0']);
});
test('this version has news in both languages', () => {
  assert.equal(NEWS[0][0], version, 'add an entry to src/news.js for this release');
  for (const [v, lines] of NEWS) for (const l of lines) assert.ok(l.length === 2 && /[ა-ჰ]/.test(l[0]) && /[a-z]/i.test(l[1]), v);
  assert.deepEqual([...NEWS].sort((a, b) => compare(b[0], a[0])), NEWS, 'newest first');
});

let browser;
before(async () => (browser = await launch()));
after(() => browser.close());

const english = { 'Auth/GetUserData': (id) => ({ ...structuredClone(user), student: { ...user.student, studyLanguageId: id } }) };
const saved = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem('gm:' + k)), key);
const button = (page, name) => page.getByRole('button', { name, exact: true });

test('welcome, news, tour and version', { concurrency: 4 }, async (suite) => {
  const it = (name, fn) => suite.test(name, async () => {
    const opened = [];
    const go = async (...a) => { const o = await open(browser, ...a); opened.push(o.context); return o; };
    try { await fn(go); } finally { await Promise.all(opened.map((c) => c.close())); }
  });
  await Promise.all([
    it('a new student sets language and look, and keeps them', async (go) => {
      const { page, errors } = await go('/', { fresh: true, override: english });
      await button(page, 'English').click();
      await page.getByRole('heading', { name: 'Make it yours' }).waitFor(); // after the reload the language causes
      await button(page, 'Dark').click();
      await button(page, 'Green').click();
      await button(page, 'Minimal').click();
      assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
      await button(page, 'Next').click();
      await page.getByRole('switch').first().waitFor();
      await button(page, 'Next').click();
      await button(page, 'Go to the portal').click();
      await page.waitForSelector('.course');
      assert.deepEqual([await saved(page, 'theme'), await saved(page, 'colour'), await saved(page, 'motion'), await saved(page, 'intro')], ['dark', 'green', 'minimal', { seen: version }]);
      await page.reload({ waitUntil: 'commit' });
      await page.waitForSelector('.course');
      assert.equal(await page.locator('.welcome, dialog').count(), 0);
      assert.deepEqual(errors, []);
    }),
    it('a language that can\'t be loaded says so and stays on the first step', async (go) => {
      const { page } = await go('/', { fresh: true, override: { 'Auth/GetUserData': () => ({ fail: 1, status: 500 }) } });
      await button(page, 'English').click();
      await page.getByRole('alert').waitFor();
      assert.deepEqual(await saved(page, 'intro'), { step: 0 });
      assert.ok(await button(page, 'ქართული').isEnabled());
    }),
    it('leaving halfway comes back to the same step', async (go) => {
      const { page } = await go('/', { fresh: true, lang: 2 });
      await button(page, 'English').click();
      await button(page, 'Next').click();
      await page.getByRole('heading', { name: 'Know when something changes' }).waitFor();
      await page.reload({ waitUntil: 'commit' });
      await page.getByRole('heading', { name: 'Know when something changes' }).waitFor();
    }),
    it('a new student gets no update message, and skipping leads to the page asked for', async (go) => {
      const { page } = await go('/finance', { fresh: true, lang: 2 });
      await button(page, 'Skip setup').click();
      await page.waitForSelector('.bill');
      assert.equal(await page.locator('dialog').count(), 0);
    }),
    it('someone who used an older version sees the news once', async (go) => {
      const { page } = await go('/', { fresh: true, lang: 2, settings: { colour: 'teal' } });
      const box = page.getByRole('dialog', { name: 'What’s new' });
      await box.getByText('Version ' + version).waitFor();
      assert.equal(await box.locator('section').count(), 1);
      await page.keyboard.press('Escape');
      await box.waitFor({ state: 'detached' });
      await page.reload({ waitUntil: 'commit' });
      await page.waitForSelector('.course');
      assert.equal(await page.locator('dialog').count(), 0);
    }),
    it('news lists every version since the last one seen', async (go) => {
      const { page } = await go('/', { lang: 2, settings: { intro: { seen: '2.5.0' } } });
      await page.locator('.news section').first().waitFor();
      assert.equal(await page.locator('.news section').count(), newsSince('2.5.0').length);
    }),
    ...[[1280, 900], [390, 844], [320, 568]].map(([width, height]) =>
      it(`the tour points at something visible on every stop, ${width} wide`, async (go) => {
        const { page, errors } = await go('/mail', { lang: 2, width, height });
        await page.locator('.me').click();
        await button(page, 'Tour').click();
        const stops = ['Your day', 'Pages', 'Week and exams', 'Exam season', 'Plan your grades', 'Search', 'Menu'];
        for (const [n, name] of stops.entries()) {
          await page.locator('.tour').getByRole('heading', { name, exact: true }).waitFor();
          // Waits until page, spot and card have come to rest.
          await page.waitForFunction(() => {
            const all = ['.spot', '.tour-card'].map((s) => document.querySelector(s)?.getBoundingClientRect()).map((r) => r && [r.x, r.y, r.width, r.height].join());
            const same = all[0] && String(all) === window.lastPlace ? (window.samePlace ?? 0) + 1 : 0;
            [window.lastPlace, window.samePlace] = [String(all), same];
            return same > 25;
          });
          const at = await page.evaluate(() => {
            const box = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
            return { spot: box('.spot'), card: box('.tour-card'), w: innerWidth, h: innerHeight };
          });
          assert.ok(at.spot.r - at.spot.l > 30 && at.spot.b - at.spot.t > 30, `${name}: spot ${JSON.stringify(at)}`);
          for (const k of ['spot', 'card']) assert.ok(at[k].l >= 0 && at[k].t >= 0 && at[k].r <= at.w && at[k].b <= at.h, `${name}: ${k} is on screen ${JSON.stringify(at)}`);
          const covered = Math.min(at.spot.b, at.card.b) - Math.max(at.spot.t, at.card.t);
          assert.ok(covered < (at.spot.b - at.spot.t) * 0.7, `${name}: the card hides what it explains ${JSON.stringify(at)}`);
          await page.locator('.tour .btn.main').click();
          if (n === stops.length - 1) await page.getByRole('dialog', { name: 'Thank-you letter' }).waitFor();
        }
        assert.equal(new URL(page.url()).pathname, '/');
        assert.deepEqual(errors, []);
      })),
    it('the tour can be left with Escape and walked with the arrow keys', async (go) => {
      const { page } = await go('/', { fresh: true, lang: 2, settings: { theme: 'dark' } });
      await button(page, 'Take the tour').click();
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowRight');
      await page.getByRole('heading', { name: 'Week and exams' }).waitFor();
      await page.keyboard.press('ArrowLeft');
      await page.locator('.tour').getByRole('heading', { name: 'Pages' }).waitFor();
      await page.keyboard.press('Control+k');
      assert.equal(await page.locator('.palette').count(), 0);
      await page.keyboard.press('Escape');
      await page.locator('.tour').waitFor({ state: 'detached' });
      assert.deepEqual(await saved(page, 'intro'), { seen: version });
    }),
    it('the menu says whether a newer version is out', async (go) => {
      const a = await go('/', { lang: 2 });
      await a.page.waitForSelector('.course');
      assert.ok(!a.calls.includes('version check'), 'only asks when the menu is open');
      await a.page.locator('.me').click();
      await a.page.getByText('This is the latest version').waitFor();
      const b = await go('/', { lang: 2, published: '99.0.0' });
      await b.page.locator('.me').click();
      await b.page.getByText('99.0.0 is available').waitFor();
      assert.match(await b.page.getByRole('link', { name: 'Update' }).getAttribute('href'), /^https:\/\/raw\.githubusercontent\.com\/HasHfr\/TSU-Portal-Rework\/main\/dist\/tsu-portal\.user\.js$/);
      const c = await go('/', { lang: 2, published: null });
      await c.page.locator('.me').click();
      await c.page.getByText('Couldn’t check for a new version').waitFor();
    }),
  ]);
});
