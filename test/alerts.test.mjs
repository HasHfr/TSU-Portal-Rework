import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { launch, open } from './harness.mjs';
import { api } from './fixtures.mjs';

let browser;
before(async () => (browser = await launch()));
after(() => browser.close());

const TT = 'Registration/GetSelectedCoursesTimeTable';
const EX = 'Registration/GetExamTimeTable';
const EV = 'StudentEvaluation/GetStudentEvaluationListOnLecture';
const UN = 'Correspondence/UnReadCorrespondence';
const KINDS = ['scores', 'mail', 'exams', 'classes', 'classSoon', 'examSoon'];

// A portal whose answers change when `s.changed` is set.
function portal() {
  const s = { changed: false };
  s.override = {
    [TT]: () => api[TT]().map((x) => (s.changed && x.timetableId === 5 ? { ...x, classRoomsId: 7 } : x)),
    [EX]: () => api[EX]().map((x) => (s.changed && x.examTimeTableId === 2 ? { ...x, date: '2027-01-16T12:00:00' } : x)),
    [EV]: (b) => {
      const r = structuredClone(api[EV](b));
      if (s.changed && b.enrollId === 9001) r.studentListOnLecture[0].eM[1] = 27;
      return r;
    },
    [UN]: () => (s.changed ? 5 : 2),
  };
  return s;
}
const on = (more) => ({ '1:alerts': { on: true, ...more } });
const TEN = 10 * 60e3 + 31e3;
const stored = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem('gm:1:' + k)), key);
const checked = (page) => page.waitForFunction(() => JSON.parse(localStorage.getItem('gm:1:told') ?? 'null')?.classes);
const count = (calls, name) => calls.filter((c) => c === name).length;
async function until(fn, what) {
  for (let i = 0; i < 100; i++) {
    if (await fn()) return;
    await new Promise((ok) => setTimeout(ok, 50));
  }
  assert.fail('timed out: ' + what);
}

test('changes, alerts and exams', { concurrency: 4 }, async (suite) => {
  const it = (name, fn) => suite.test(name, async () => {
    const opened = [];
    const go = async (...a) => { const o = await open(browser, ...a); opened.push(o.context); return o; };
    try { await fn(go); } finally { await Promise.all(opened.map((c) => c.close())); }
  });
  await Promise.all([
    it('what changed: silent first run, then old and new values, then seen', async (go) => {
      const s = portal();
      const { page, errors } = await go('/', { lang: 2, override: s.override });
      await until(async () => (await stored(page, 'known'))?.files, 'first copy');
      assert.equal(await page.locator('.fresh').count(), 0);
      s.changed = true;
      await page.clock.fastForward(31 * 60e3);
      await page.reload({ waitUntil: 'commit' });
      const panel = page.locator('.fresh');
      await panel.getByText('Room 317, was 214').waitFor();
      await panel.getByText('16 January, 12:00, was 14 January, 12:00').waitFor();
      await panel.getByText('ლაბორატორიული').first().waitFor();
      assert.equal(await panel.locator('li').count(), 3);
      assert.deepEqual(await panel.locator('li a').evaluateAll((x) => x.map((a) => a.getAttribute('href'))), ['/card?course=9001', '/schedule?view=exams', '/schedule']);
      await panel.getByRole('button', { name: 'Mark as seen' }).click();
      await panel.waitFor({ state: 'detached' });
      await page.reload({ waitUntil: 'commit' });
      await page.waitForSelector('.cover');
      await page.waitForTimeout(300);
      assert.equal(await panel.count(), 0);
      assert.deepEqual(errors, []);
    }),
    it('opening a course clears its scores and leaves other changes', async (go) => {
      const s = portal();
      const { page } = await go('/', { lang: 2, override: s.override });
      await until(async () => (await stored(page, 'known'))?.exams, 'first copy');
      s.changed = true;
      await page.clock.fastForward(31 * 60e3);
      await page.reload({ waitUntil: 'commit' });
      await page.locator('.fresh .k-score a').click();
      await page.getByText('New score', { exact: true }).waitFor();
      await page.goto('https://uni.tsu.ge/', { waitUntil: 'commit' });
      await page.locator('.fresh .k-class').waitFor();
      assert.equal(await page.locator('.fresh .k-score').count(), 0);
    }),
    it('one empty timetable says nothing, a second one two minutes later does', async (go) => {
      let empty = false;
      const { page } = await go('/', { lang: 2, override: { [TT]: () => (empty ? [] : api[TT]()) } });
      await until(async () => (await stored(page, 'known'))?.classes, 'first copy');
      empty = true;
      await page.clock.fastForward(31 * 60e3);
      await page.reload({ waitUntil: 'commit' });
      await until(async () => Object.keys((await stored(page, 'known')).wait).length === 11, 'first empty answer noted');
      assert.equal(await page.locator('.fresh').count(), 0);
      await page.clock.fastForward(125e3);
      await page.locator('.fresh').getByText('Removed from your timetable').first().waitFor();
      await page.getByRole('button', { name: 'Show 5 more' }).click();
      assert.equal(await page.locator('.fresh .removed').count(), 11);
    }),
    it('alerts are off by default and then nothing is checked', async (go) => {
      const { page, calls, notes } = await go('/notice', { alerts: 'granted' });
      await page.waitForSelector('.service');
      await page.clock.fastForward(TEN);
      await page.waitForTimeout(200);
      assert.equal(count(calls, EV), 0);
      assert.deepEqual(await notes(), []);
    }),
    it('turning alerts on: permission, one confirmation, a silent first check, then real alerts', async (go) => {
      const s = portal();
      const { page, calls, notes } = await go('/notice', { lang: 2, alerts: 'default granted', override: s.override });
      await page.getByRole('button', { name: 'Menu' }).first().click();
      assert.equal(await page.getByRole('switch').count(), 1);
      await page.getByRole('switch', { name: 'Send me alerts' }).click();
      await page.getByRole('switch', { name: 'New scores' }).waitFor();
      assert.equal(await page.getByRole('switch').count(), 7);
      await checked(page);
      assert.deepEqual((await notes()).map((n) => n.title), ['Alerts are on']);
      s.changed = true;
      await page.clock.fastForward(TEN);
      await until(async () => (await notes()).length === 5, 'four alerts');
      const list = await notes();
      assert.deepEqual(list.slice(1).map((n) => n.title).sort(), ['Class changes', 'Exam changes', 'New mail', 'New scores']);
      const score = list.find((n) => n.title === 'New scores');
      assert.equal(score.body, 'Biology Basics');
      assert.ok(!/27/.test(JSON.stringify(score)));
      assert.match(list.find((n) => n.title === 'Class changes').body, /Room 317, was 214/);
      await page.clock.fastForward(TEN);
      await page.reload({ waitUntil: 'commit' });
      await page.clock.fastForward(TEN);
      await until(async () => count(calls, UN) >= 4, 'further checks');
      await page.waitForTimeout(200);
      assert.equal((await notes()).length, 5, 'no repeats');
      assert.ok(!calls.some((c) => /GetCorrespondence|GetIncoming/.test(c)), 'mail itself is never read');
    }),
    ...KINDS.map((k) =>
      it(`switch: ${k} off silences only ${k}`, async (go) => {
        const s = portal();
        const { page, notes } = await go('/notice', { lang: 2, alerts: 'granted', now: '2027-01-14T10:00:00', settings: on({ [k]: false }), override: {
          ...s.override,
          'InformationBoard/GetEduProcessInfo': () => [{ facultyId: 14, eduProcessList: [{ id: 6, eduProcessTypeId: 6, eduProcessCaption: '', startDateTime: '2026-09-21T00:00:00', endDateTime: '2027-02-11T00:00:00' }] }],
          [EX]: () => api[EX]().map((x) => (x.examTimeTableId === 2 ? { ...x, date: s.changed ? '2027-01-15T14:00:00' : '2027-01-20T12:00:00' } : x)),
        } });
        await checked(page);
        s.changed = true;
        await page.clock.fastForward(16 * 60e3);
        const titles = { scores: 'New scores', mail: 'New mail', exams: 'Exam changes', classes: 'Class changes', classSoon: 'Geography Basics starts in 14 min', examSoon: 'Exam tomorrow: Statistics' };
        const want = KINDS.filter((x) => x !== k).map((x) => titles[x]).sort();
        await until(async () => (await notes()).length >= want.length, 'alerts');
        await page.waitForTimeout(150);
        assert.deepEqual((await notes()).map((n) => n.title).sort(), want);
      }),
    ),
    it('several tabs: one checks, each alert comes once, and another takes over', async (go) => {
      const s = portal();
      const { page, calls, notes, another } = await go('/notice', { lang: 2, alerts: 'granted', settings: on(), override: s.override });
      await checked(page);
      const two = await another('/notice');
      const three = await another('/notice');
      await three.waitForSelector('.service');
      const before = count(calls, UN);
      s.changed = true;
      await page.clock.fastForward(TEN);
      await until(async () => (await notes(two)).length === 4, 'alerts');
      await two.waitForTimeout(300);
      assert.equal((await notes(two)).length, 4);
      assert.equal(count(calls, UN) - before, 1, 'one check for three tabs');
      await page.close();
      await two.waitForTimeout(200);
      s.changed = false;
      await two.clock.fastForward(TEN);
      await until(async () => (await notes(two)).length > 4, 'the next tab checks');
      await two.waitForTimeout(300);
      assert.equal(count(calls, UN) - before, 2);
      assert.deepEqual((await notes(two)).slice(4).map((n) => n.title).sort(), ['Class changes', 'Exam changes']);
    }),
    it('a class reminder comes once, 15 minutes before', async (go) => {
      const { page, notes } = await go('/notice', { lang: 2, alerts: 'granted', now: '2026-12-24T12:10:00', settings: on() });
      await checked(page);
      await page.clock.fastForward(4 * 60e3);
      await page.waitForTimeout(150);
      assert.deepEqual(await notes(), []);
      await page.clock.fastForward(90e3);
      await until(async () => (await notes()).length === 1, 'reminder');
      const [n] = await notes();
      assert.equal(n.title, 'General Chemistry starts in 15 min');
      assert.match(n.body, /^12:30, .*214$/);
      await page.clock.fastForward(120e3);
      await page.reload({ waitUntil: 'commit' });
      await page.waitForSelector('.service');
      await page.waitForTimeout(300);
      assert.equal((await notes()).length, 1);
    }),
    it('clicking an alert opens the right page', async (go) => {
      const s = portal();
      const { page, notes } = await go('/notice', { alerts: 'granted', settings: on({ mail: false, exams: false, classes: false }), override: s.override });
      await checked(page);
      s.changed = true;
      await page.clock.fastForward(TEN);
      await until(async () => (await notes()).length === 1, 'alert');
      await page.evaluate(() => window.lastNote.onclick());
      await page.waitForSelector('.big-score');
      assert.equal(new URL(page.url()).search, '?course=9001');
    }),
    it('blocked or refused permission is explained and alerts stay off', async (go) => {
      const a = await go('/', { lang: 2, alerts: 'denied denied' });
      await a.page.getByRole('button', { name: 'Menu' }).first().click();
      await a.page.getByText('Your browser is blocking alerts').waitFor();
      await a.page.getByRole('switch').click();
      assert.equal(await a.page.getByRole('switch').isChecked(), false);
      const b = await go('/', { lang: 2, alerts: 'default default' });
      await b.page.getByRole('button', { name: 'Menu' }).first().click();
      assert.equal(await b.page.locator('.alerts [role=status]').count(), 0);
      await b.page.getByRole('switch').click();
      await b.page.getByText('choose Allow').waitFor();
      assert.equal((await stored(b.page, 'alerts'))?.on ?? false, false);
    }),
    it('the classic portal checks too, and an expired session there never moves the page', async (go) => {
      const s = portal();
      const { page, notes, calls } = await go('/', { classic: true, alerts: 'granted', settings: on(), override: s.override });
      await checked(page);
      s.changed = true;
      await page.clock.fastForward(TEN);
      await until(async () => (await notes()).length === 4, 'alerts');
      for (const k of [TT, EX, EV, UN, 'Card/StudentProfile']) s.override[k] = () => ({ fail: 1, status: 401 });
      const before = calls.length;
      await page.clock.fastForward(TEN);
      await until(() => calls.length > before, 'a check with an expired session');
      await page.waitForTimeout(200);
      assert.equal(new URL(page.url()).pathname, '/');
      assert.ok(await page.evaluate(() => localStorage.getItem('currentUser')));
      assert.equal((await notes()).length, 4);
    }),
    it('exam season: every course by date, what it needs, and the one to prepare first', async (go) => {
      const { page } = await go('/schedule?view=exams', { lang: 2, settings: { '1:goals': { 9000: 61 } } });
      await page.waitForSelector('.season .needs');
      await page.getByText('days until your next exam').waitFor();
      const rows = page.locator('.season > li');
      assert.equal(await rows.count(), 6);
      assert.match(await rows.first().innerText(), /Statistics[^]*Sector 8, Seat 12[^]*5 points short of the 21/);
      const row = (name) => rows.filter({ hasText: name });
      assert.match(await row('Geography Basics').innerText(), /No date yet[^]*28 of 40 on the final[^]*For your target \(61\)[^]*38 of 40/);
      assert.match(await row('General Chemistry').innerText(), /already reached/);
      assert.match(await row('Introduction to Philosophy').innerText(), /can't sit the final/);
      assert.equal(await page.locator('.prepare').count(), 1);
      assert.match(await rows.first().innerText(), /Prepare first[^]*21 days left, 35 points short of a pass/);
    }),
    it('exam season without dates, and the countdown on Today', async (go) => {
      const none = { [EX]: () => [] };
      const a = await go('/schedule?view=exams', { lang: 2, override: none });
      await a.page.getByText('days until final exams start').waitFor();
      await a.page.getByText('Finals start on 11 January').waitFor();
      assert.equal(await a.page.locator('.season > li').count(), 6);
      const b = await go('/', { lang: 2, override: none });
      await b.page.locator('.bar-link').getByText('days until final exams start').waitFor();
      await b.page.locator('.bar-link').click();
      await b.page.waitForSelector('.season');
      const c = await go('/', { lang: 2, now: '2026-12-20T11:00:00' });
      await c.page.waitForSelector('.dates li');
      assert.equal(await c.page.locator('.bar-link').count(), 0, 'not before three weeks');
    }),
    it('exam dates still show when scores fail to load', async (go) => {
      const { page } = await go('/schedule?view=exams', { lang: 2, override: { 'Card/StudentProfile': () => ({ fail: 1, status: 500 }) } });
      await page.locator('.season li').getByText('სტატისტიკა').waitFor();
    }),
  ]);
});
