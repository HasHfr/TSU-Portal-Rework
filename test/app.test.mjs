import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { launch, open } from './harness.mjs';

let browser;
before(async () => (browser = await launch()));
after(() => browser.close());
const all = { concurrency: 4 };

test('app', all, async (suite) => {
  const it = (name, fn) => suite.test(name, async () => {
    const opened = [];
    const go = async (...a) => { const o = await open(browser, ...a); opened.push(o.context); return o; };
    try { await fn(go); } finally { await Promise.all(opened.map((c) => c.close())); }
  });
  const pending = [
    it('takes over before the old app starts', async (go) => {
      const { page, errors } = await go('/');
      await page.waitForSelector('.course');
      assert.equal(await page.evaluate('window.oldAppRan'), undefined);
      assert.equal(await page.locator('app-root').count(), 0);
      assert.deepEqual(errors, []);
    }),
    it('still works if the script manager injects it late', async (go) => {
      const { page } = await go('/card', { late: true });
      await page.waitForSelector('.course');
      assert.equal(await page.getByText('OLD PORTAL').count(), 0);
    }),
    it('leaves the sign-in page and public document check to the portal', async (go) => {
      const a = await go('/login', { signedIn: false });
      await a.page.getByText('OLD PORTAL').waitFor();
      assert.equal(await a.page.locator('#tp-root').count(), 0);
      const b = await go('/checkIfDocumentIsValid');
      await b.page.getByText('OLD PORTAL').waitFor();
    }),
    it('loads the new design right after sign-in', async (go) => {
      const { page } = await go('/login', { signedIn: false });
      await page.getByText('OLD PORTAL').waitFor();
      await page.evaluate(() => {
        localStorage.setItem('currentUser', JSON.stringify({ firstName: 'A', lastName: 'B', token: 't', student: { studentId: 1, facultyId: 14 } }));
        localStorage.setItem('language', '1');
        history.pushState(null, '', '/');
      });
      await page.clock.runFor(500);
      await page.locator('.welcome .link').click(); // a first sign-in starts with the welcome screen
      await page.waitForSelector('.course');
    }),
    it('switches to the classic portal and back', async (go) => {
      const { page } = await go('/notice');
      await page.locator('.archive summary').click();
      await page.locator('.archive .service button').first().click();
      await page.getByText('OLD PORTAL').waitFor();
      assert.equal(new URL(page.url()).pathname, '/registration');
      await page.locator('#tp-return').click();
      await page.waitForSelector('.course');
    }),
    it('strips anything active from messages, notices and links', async (go) => {
      const { page } = await go('/mail');
      await page.locator('.letters li a').first().click();
      await page.locator('.prose li').first().waitFor();
      assert.equal(await page.locator('.prose img, .prose script, .prose svg, .prose [style], .prose [onerror]').count(), 0);
      assert.deepEqual(await page.locator('.prose a').evaluateAll((x) => x.map((a) => a.href)), ['https://tsu.ge/']);
      await page.goto('https://uni.tsu.ge/?view=notices&id=1', { waitUntil: 'commit' });
      await page.getByText('სრული ტექსტი').waitFor();
      await page.goto('https://uni.tsu.ge/card?course=9001', { waitUntil: 'commit' });
      await page.getByText('bad link').waitFor();
      assert.equal(await page.locator('a[href^="javascript"]').count(), 0);
      assert.equal(await page.evaluate('window.pwned'), undefined);
    }),
    it('only opens a message when it is clicked', async (go) => {
      const { page, calls } = await go('/mail');
      await page.waitForSelector('.letters li');
      assert.ok(!calls.includes('Correspondence/GetCorrespondence'));
      await page.locator('.letters li a').nth(1).click();
      await page.waitForSelector('.prose');
      assert.ok(calls.includes('Correspondence/GetCorrespondence'));
    }),
    it('visiting every page never calls anything that changes data', async (go) => {
      const { page, calls } = await go('/');
      for (const p of ['/schedule', '/card', '/card?course=9001', '/program', '/mail', '/finance', '/notice', '/profile']) {
        await page.goto('https://uni.tsu.ge' + p, { waitUntil: 'commit' });
        await page.waitForSelector('main');
        await page.waitForTimeout(150);
      }
      const writes = calls.filter((c) => /(Save|Delete|Set|Update|Insert|Send|Add|Enroll(?!ed)|Registr|Change|Reset|Upload|Logout|Login)/.test(c.split('/')[1]) && !/Enabled/.test(c));
      assert.deepEqual(writes, []);
    }),
    it('an expired session goes to sign-in and clears cached data', async (go) => {
      const { page } = await go('/', { override: { 'Card/StudentProfile': () => ({ fail: 1, status: 401 }) } });
      await page.waitForURL('**/login', { waitUntil: 'commit' });
      await page.getByText('OLD PORTAL').waitFor();
      assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter((k) => !k.startsWith('gm:'))), ['language']);
    }),
    it('a failing request shows a message and can be retried', async (go) => {
      let broken = true;
      const { page } = await go('/finance', { override: { 'StudentFinance/GetStudentGrants': () => (broken ? { fail: 1, status: 500 } : []) } });
      await page.getByRole('alert').waitFor();
      broken = false;
      await page.getByRole('alert').getByRole('button').click();
      await page.waitForSelector('.bill');
    }),
    it('grade planning updates the GPA and remembers targets', async (go) => {
      const { page } = await go('/card', { lang: 2 });
      await page.getByRole('button', { name: 'Plan my grades' }).click();
      const gpa = page.locator('.facts dd').first();
      // Waits until the number stops rolling, then returns it.
      const settled = () => gpa.evaluate(async (el) => {
        for (let last, same = 0; same < 10; last = el.textContent) {
          await new Promise(requestAnimationFrame);
          same = el.textContent === last ? same + 1 : 0;
        }
        return el.textContent;
      });
      const start = await settled();
      const slider = page.getByLabel('Target score: Biology Basics');
      await slider.focus();
      for (let i = 0; i < 22; i++) await page.keyboard.press('ArrowRight');
      assert.equal(await slider.inputValue(), '93');
      assert.notEqual(await settled(), start);
      await page.keyboard.press('End');
      assert.equal(await slider.inputValue(), '96', 'capped at what is still reachable');
      await page.reload({ waitUntil: 'commit' });
      await page.getByRole('button', { name: 'Plan my grades' }).click();
      assert.equal(await page.getByLabel('Target score: Biology Basics').inputValue(), '96');
    }),
    it('the average score keeps up while a target is dragged', async (go) => {
      const { page } = await go('/card', { lang: 2 });
      await page.getByRole('button', { name: 'Plan my grades' }).click();
      const { before, during, after } = await page.getByLabel('Target score: Biology Basics').evaluate(async (slider) => {
        const read = () => Number(document.querySelectorAll('.facts dd')[1].textContent);
        const frames = async (n) => { while (n--) await new Promise(requestAnimationFrame); };
        await frames(80);
        const before = read();
        for (let v = 52; v <= 93; v++) {
          slider.value = v;
          slider.dispatchEvent(new Event('input', { bubbles: true }));
          await frames(1);
        }
        await new Promise(requestAnimationFrame);
        const during = read(); // what is on screen as the drag ends
        await frames(40);
        return { before, during, after: read() };
      });
      assert.ok(after > before);
      assert.ok(during - before > (after - before) / 2, `went from ${before} to ${during} during the drag, then ${after}`);
    }),
    it('final exam calculator', async (go) => {
      const { page } = await go('/card?course=9001', { lang: 2 });
      await page.getByRole('button', { name: /^71/ }).click();
      await page.locator('.calc input').fill('20');
      await page.getByText('You need 25 of 40 on the final').waitFor();
    }),
    it('tasks can be added and ticked off', async (go) => {
      const { page } = await go('/', { lang: 2 });
      await page.getByRole('button', { name: 'Add task' }).click();
      await page.getByLabel('What needs doing?').fill('Lab report');
      await page.getByRole('button', { name: 'Add', exact: true }).click();
      await page.getByText('Lab report').waitFor();
      await page.reload({ waitUntil: 'commit' });
      await page.getByLabel('Mark done: Lab report').click();
      await page.getByText('Lab report').waitFor({ state: 'detached' });
    }),
    it('new scores appear once and clear when the course is opened', async (go) => {
      const { page } = await go('/', { settings: { '1:seen': { 9000: { 90000: null, 90002: 8 } } } });
      await page.locator('.fresh a').click();
      await page.locator('.parts .new-dot').waitFor();
      await page.goBack({ waitUntil: 'commit' });
      await page.waitForSelector('.course');
      assert.equal(await page.locator('.fresh').count(), 0);
    }),
    it('search opens with the keyboard and finds programme subjects', async (go) => {
      const { page } = await go('/');
      await page.waitForSelector('.course');
      await page.keyboard.press('Control+k');
      await page.keyboard.type('devops');
      await page.getByRole('option').first().waitFor();
      await page.keyboard.press('Enter');
      await page.waitForURL('**/program?q=*', { waitUntil: 'commit' });
      await page.locator('.subjects').getByText('DevOps').waitFor();
    }),
    it('a course cover carries over into the course page', async (go) => {
      const { page, errors } = await go('/');
      await page.locator('.cover > a').first().waitFor();
      await page.evaluate(() => {
        const start = document.startViewTransition.bind(document);
        document.startViewTransition = (fn) => {
          const vt = start(fn);
          window.moved = vt.ready.then(() => document.getAnimations().map((a) => a.effect.pseudoElement).filter(Boolean).join(' '), String);
          return vt;
        };
      });
      const id = await page.locator('.cover > a').first().getAttribute('href');
      await page.locator('.cover > a').first().click();
      await page.waitForSelector('.hero.covered');
      assert.match(await page.evaluate('window.moved'), new RegExp(`group\\(c-${id.match(/\d+/)[0]}\\)`));
      assert.deepEqual(errors, []);
    }),
    it('a chosen colour applies at once and is remembered', async (go) => {
      const { page } = await go('/', { lang: 2 });
      await page.waitForSelector('.cover');
      const hue = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--th').trim());
      const card = () => page.locator('.cover').first().evaluate((el) => getComputedStyle(el).getPropertyValue('--h').trim());
      const [before, cardBefore] = [await hue(), await card()];
      await page.getByRole('button', { name: 'Menu' }).first().click();
      await page.getByRole('button', { name: 'Violet' }).click();
      await page.getByText('Colour: Violet').waitFor();
      const violet = await hue();
      assert.notEqual(violet, before);
      assert.notEqual(await card(), cardBefore, 'course colours follow');
      await page.goto('https://uni.tsu.ge/schedule', { waitUntil: 'commit' });
      await page.waitForSelector('.block');
      assert.equal(await hue(), violet);
      await page.getByRole('button', { name: 'Menu' }).first().click();
      await page.getByLabel('Your own colour').fill('#00aa55');
      const own = await hue();
      assert.ok(own > 140 && own < 165, own);
      await page.reload({ waitUntil: 'commit' });
      await page.waitForSelector('.block');
      assert.equal(await hue(), own);
    }),
    it('text stays readable in every colour, light and dark', async (go) => {
      const { page } = await go('/');
      await page.waitForSelector('.cover');
      const bad = await page.evaluate(() => {
        const root = document.documentElement;
        const sky = document.querySelector('.sky');
        const cover = document.querySelector('.cover');
        const g = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
        const probe = document.createElement('i');
        const lum = (parent, value) => {
          parent.append(probe);
          probe.style.cssText = `color:${value};transition:none`;
          g.fillStyle = getComputedStyle(probe).color;
          g.fillRect(0, 0, 1, 1);
          const [r, gr, b] = [...g.getImageData(0, 0, 1, 1).data].map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
          return 0.2126 * r + 0.7152 * gr + 0.0722 * b;
        };
        const pairs = [
          [sky, '#fff', 'var(--sky-top)'], [sky, '#fff', 'var(--sky-mid)'], [root, '#fff', 'var(--deep)'],
          [root, 'var(--accent-ink)', 'var(--paper)'], [root, 'var(--accent-ink)', 'var(--accent-wash)'], [root, 'var(--accent-ink)', 'var(--ground)'],
          [root, 'var(--ink)', 'var(--ground)'], [root, 'var(--soft)', 'var(--paper)'], [root, 'var(--soft)', 'var(--ground)'],
          [cover, '#fff', 'var(--c)'], [cover, '#fff', 'var(--c-deep)'], [cover, 'var(--c-ink)', 'var(--c-wash)'],
          [cover, 'var(--ink)', 'var(--c-wash)'], [cover, 'var(--soft)', 'var(--c-wash)'], [cover, 'var(--bad)', 'var(--c-wash)'], [root, 'var(--bad)', 'var(--paper)'], [root, 'var(--ink)', 'var(--well)'],
        ];
        const out = [];
        for (const theme of ['light', 'dark'])
          for (const tc of [0, 1])
            for (let h = 0; h < 360; h += 15) {
              root.dataset.theme = theme;
              root.style.setProperty('--th', h);
              root.style.setProperty('--td', h > 62 && h < 112 ? 58 : h >= 112 && h < 146 ? 146 : h);
              root.style.setProperty('--tc', tc);
              cover.style.setProperty('--h', h);
              for (const [el, a, b] of pairs) {
                const [x, y] = [lum(el, a), lum(el, b)].sort((p, q) => q - p);
                const ratio = (x + 0.05) / (y + 0.05);
                if (ratio < 4.5) out.push(`${theme} ${h} ${tc} ${a} on ${b}: ${ratio.toFixed(2)}`);
              }
            }
        return out;
      });
      assert.deepEqual(bad, []);
    }),
    it('minimal animation stops everything that moves, and is remembered', async (go) => {
      const { page } = await go('/', { lang: 2 });
      await page.waitForSelector('.cloud');
      await page.getByRole('button', { name: 'Menu' }).first().click();
      await page.getByRole('button', { name: 'Minimal' }).click();
      await page.waitForFunction(() => !document.querySelector('.cloud, .fall'));
      await page.reload({ waitUntil: 'commit' });
      await page.waitForSelector('.cover');
      await page.waitForTimeout(400); // short colour fades may still be ending
      assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
      assert.equal(await page.locator('.cloud, .fall').count(), 0);
      await page.getByRole('button', { name: 'Menu' }).first().click();
      await page.getByRole('button', { name: 'Lively' }).click();
      await page.waitForSelector('.cloud');
    }),
    it('a student who picks lively gets it even if the system asks for less', async (go) => {
      const { page } = await go('/', { calm: true, settings: { motion: 'lively' } });
      await page.waitForSelector('.cloud');
      assert.ok(await page.evaluate(() => document.getAnimations().length) > 0);
    }),
    it('outdated information sits in closed archives', async (go) => {
      const { page } = await go('/', { lang: 2 });
      await page.getByText('დასაქმების ფორუმი').waitFor();
      assert.equal(await page.getByText('ინფორმაცია გამოცდის გადატანის შესახებ').count(), 0);
      await page.goto('https://uni.tsu.ge/?view=notices', { waitUntil: 'commit' });
      await page.locator('.archive summary').click();
      await page.locator('.archive').getByText('ინფორმაცია გამოცდის გადატანის შესახებ').waitFor();
      await page.goto('https://uni.tsu.ge/schedule?view=exams', { waitUntil: 'commit' });
      await page.waitForSelector('.season time.leaf');
      assert.equal(await page.locator('.season time.leaf').count(), 1, 'only the coming exam is listed');
      assert.equal(await page.locator('.exams li').count(), 0);
      await page.locator('.archive summary').click();
      await page.locator('.archive .exams li').waitFor();
      await page.goto('https://uni.tsu.ge/finance', { waitUntil: 'commit' });
      await page.waitForSelector('.bill');
      assert.equal(await page.locator('.bill').count(), 1);
      await page.getByText('Earlier paid semesters').click();
      await page.locator('.archive .bill').waitFor();
    }),
    it('a notice can be archived and restored by hand', async (go) => {
      const { page } = await go('/?view=notices', { lang: 2 });
      const mine = page.locator('.post', { hasText: 'დასაქმების ფორუმი' });
      await mine.getByRole('button', { name: 'Move to archive' }).click();
      await mine.waitFor({ state: 'detached' });
      await page.reload({ waitUntil: 'commit' });
      await page.locator('.archive summary').click();
      await page.locator('.archive .post', { hasText: 'დასაქმების ფორუმი' }).getByRole('button', { name: 'Restore' }).click();
      await page.locator('.panel:not(.archive) .post', { hasText: 'დასაქმების ფორუმი' }).waitFor();
    }),
    it('keeps still when the system asks for less motion', async (go) => {
      const { page } = await go('/', { calm: true });
      await page.waitForSelector('.cover');
      await page.waitForTimeout(400);
      assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
      assert.equal(await page.locator('.cover .score').first().textContent(), '23');
      await page.locator('.cover > a').first().click();
      await page.waitForSelector('.hero.covered');
      await page.waitForTimeout(400);
      assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
    }),
    it('saves the whole week as a phone-sized picture', async (go) => {
      const { page, errors } = await go('/schedule', { lang: 2, width: 390, height: 844 });
      await page.waitForSelector('.agenda');
      // Records what is written on the picture.
      await page.evaluate(() => {
        window.drawn = [];
        const real = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function (text, x, y) {
          drawn.push({ text, right: x + this.measureText(text).width, y });
          return real.call(this, text, x, y);
        };
      });
      const wait = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Save as picture' }).click();
      await page.getByRole('button', { name: 'Cards' }).click();
      const file = await wait;
      assert.equal(file.suggestedFilename(), 'tsu-schedule.png');
      const png = await readFile(await file.path());
      assert.equal(png.toString('latin1', 1, 4), 'PNG');
      const [w, h] = [png.readUInt32BE(16), png.readUInt32BE(20)];
      assert.equal(w, 1080);
      const drawn = await page.evaluate(() => window.drawn);
      const texts = drawn.map((d) => d.text);
      for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']) assert.ok(texts.includes(day), day);
      assert.equal(texts.filter((x) => /^\d\d:\d\d$/.test(x)).length, 22, 'start and end of all 11 classes');
      assert.equal(texts.filter((x) => /214/.test(x)).length, 11, 'every class has its room');
      assert.ok(drawn.every((d) => d.right <= w - 56 && d.y < h - 40), 'nothing runs off the picture');
      assert.deepEqual(errors, []);
    }),
    ...[['9:16', 'tall', 1440, 2560], ['16:9', 'wide', 2560, 1440]].map(([ratio, shape, w, h]) => it(`the ${ratio} week grid places every class by its time and labels the gaps`, async (go) => {
      const { page, errors } = await go('/schedule', { lang: 2, width: 390, height: 844 });
      await page.waitForSelector('.agenda');
      await page.evaluate(() => {
        Object.assign(window, { drawn: [], boxes: [] });
        const P = CanvasRenderingContext2D.prototype;
        const [text, rect] = [P.fillText, P.roundRect];
        P.fillText = function (s, x, y) { drawn.push({ s, x, y, w: this.measureText(s).width, align: this.textAlign }); return text.call(this, s, x, y); };
        P.roundRect = function (x, y, w, h, r) { boxes.push({ x, y, w, h, gap: this.getLineDash().length > 0 }); return rect.call(this, x, y, w, h, r); };
      });
      const wait = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Save as picture' }).click();
      await page.getByRole('button', { name: `Week grid, ${ratio}` }).click();
      const file = await wait;
      assert.equal(file.suggestedFilename(), `tsu-schedule-${shape}.png`);
      const png = await readFile(await file.path());
      assert.deepEqual([png.toString('latin1', 1, 4), png.readUInt32BE(16), png.readUInt32BE(20)], ['PNG', w, h]);
      const { drawn, boxes } = await page.evaluate(() => ({ drawn, boxes }));
      const says = drawn.map((d) => d.s);
      for (const day of [shape === 'tall' ? 'Mon' : 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']) assert.ok(says.includes(day), day);
      const classes = boxes.filter((b) => !b.gap);
      assert.equal(classes.length, 11);
      assert.deepEqual(says.filter((s) => /^\d+ h/.test(s)), ['2 h 10 min', '4 h 10 min'], 'Tuesday and Wednesday have a gap');
      assert.equal(boxes.length - classes.length, 2);
      // The same time sits at the same height on every day, and length follows duration.
      const at = (time) => new Set(drawn.filter((d) => d.s.startsWith(time + '\u00a0–')).map((d) => Math.round(d.y)));
      assert.equal(at('12:00').size, 1);
      assert.ok(Math.abs(classes[0].h / classes[4].h - 110 / 50) < 0.12);
      const inside = drawn.filter((d) => d.align === 'left' && d.y > 220);
      assert.ok(inside.every((d) => classes.some((b) => d.x >= b.x && d.x + d.w <= b.x + b.w && d.y >= b.y && d.y + 28 <= b.y + b.h)), 'text stays inside its block');
      assert.equal(inside.filter((d) => /214/.test(d.s)).length, 11);
      assert.ok(boxes.every((b) => b.x + b.w <= w && b.y + b.h <= h), 'every block is on the picture');
      assert.deepEqual(errors, []);
    })),
    it('the picture has its colours in minimal mode too', async (go) => {
      const { page } = await go('/schedule', { width: 390, height: 844, settings: { motion: 'minimal', colour: 'orange' } });
      await page.waitForSelector('.agenda');
      await page.evaluate(() => {
        window.stops = new Set();
        const real = CanvasGradient.prototype.addColorStop;
        CanvasGradient.prototype.addColorStop = function (at, colour) {
          stops.add(colour);
          return real.call(this, at, colour);
        };
      });
      const wait = page.waitForEvent('download');
      await page.locator('.tools .btn').first().click();
      await page.locator('.choices button').first().click();
      await wait;
      assert.equal(await page.evaluate(() => stops.size), 14, 'two for the header and two for each of six courses');
    }),
    it('exports a calendar file', async (go) => {
      const { page } = await go('/schedule', { lang: 2 });
      const wait = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Export to calendar' }).click();
      assert.equal((await wait).suggestedFilename(), 'tsu-schedule.ics');
    }),
  ];
  await Promise.all(pending);
});
