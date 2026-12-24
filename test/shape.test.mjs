import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { mismatch } from '../src/shape.js';
import { launch, open } from './harness.mjs';
import { api } from './fixtures.mjs';

test('shapes: what fits and what does not', () => {
  const row = { id: 'id', name: 'text?', mark: 'number?', at: 'time' };
  const good = { id: 1, name: null, mark: 0, at: '09:00:00', extra: 'ignored' };
  assert.equal(mismatch([], [row]), null, 'an empty list is a normal answer');
  assert.equal(mismatch([good], [row]), null);
  assert.equal(mismatch(null, [row]), 'answer: expected list, got null');
  assert.equal(mismatch({ data: [good] }, [row]), 'answer: expected list, got object');
  assert.equal(mismatch([good, { ...good, mark: '12' }], [row]), 'answer[1].mark: expected number, got string');
  const { name, ...renamed } = good;
  assert.equal(mismatch([{ ...renamed, title: 'x' }], [row]), 'answer[0].name: expected text, got nothing', 'null is allowed, a missing field is not');
  assert.equal(mismatch([[]], [{ id: 'id' }]), 'answer[0]: expected object, got a list');
  for (const [type, yes, no] of [['date', '2026-12-24T00:00:00', 'soon'], ['time', '9:05', '25:00'], ['weekday', 7, 0], ['id', 'a1', ''], ['number', 1.5, NaN], ['flag', false, 0], ['list', [], {}], ['object', {}, []]]) {
    assert.equal(mismatch(yes, type), null, type);
    assert.ok(mismatch(no, type), type);
  }
});
test('shapes: the explanation never contains a value', () => {
  assert.doesNotMatch(mismatch({ person: { phone: '555 12 34 56' } }, { person: { phone: 'number' } }), /555/);
});

let browser;
before(async () => (browser = await launch()));
after(() => browser.close());

const TT = 'Registration/GetSelectedCoursesTimeTable';
const EX = 'Registration/GetExamTimeTable';
const EV = 'StudentEvaluation/GetStudentEvaluationListOnLecture';
const CARD = 'Card/StudentProfile';
const ROOMS = 'Sheared/GetClassRooms';
const rename = (from, to) => (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k === from ? to : k, v]));
const each = (path, fn) => (b) => api[path](b).map(fn);
const inside = (path, key, fn) => (b) => ({ ...api[path](b), [key]: api[path](b)[key].map(fn) });

// One changed answer, the page it belongs to, where its classic button leads, and what must not be shown.
const CASES = [
  ['timetable: renamed time', '/schedule', TT, each(TT, rename('startTime', 'start')), '/schedule', '.agenda, .week-nav, .empty'],
  ['timetable: wrapped in an object', '/schedule', TT, () => ({ items: api[TT]() }), '/schedule', '.empty'],
  ['timetable: no answer at all', '/schedule', TT, () => null, '/schedule', '.empty'],
  ['timetable: neither day nor date', '/schedule', TT, each(TT, (s) => ({ ...s, weekId: null })), '/schedule', '.agenda, .empty'],
  ['exams: date is not a date', '/schedule?view=exams', EX, each(EX, (e) => ({ ...e, date: 'soon' })), '/schedule', '.season'],
  ['scores: renamed total', '/card', CARD, inside(CARD, 'studentProfile', rename('sumMark', 'total')), '/card', '.course, .cover'],
  ['scores: marks as text', '/card', EV, (b) => ({ ...api[EV](b), studentListOnLecture: [{ ed: b.enrollId, eM: api[EV](b).evaluationHeader.map(() => '5') }] }), '/card', '.course'],
  ['scores: one mark too few', '/card', EV, (b) => ({ ...api[EV](b), studentListOnLecture: [{ ed: b.enrollId, eM: [1] }] }), '/card', '.course'],
  ['scores: somebody else\'s marks', '/card', EV, (b) => ({ ...api[EV](b), studentListOnLecture: [{ ...api[EV](b).studentListOnLecture[0], ed: 1 }] }), '/card', '.course'],
  ['materials', '/card?course=9001', 'StudyMaterial/GetStudyMaterialByGroups', () => ({}), '/registration', '.aside .empty'],
  ['syllabus', '/card?course=9001', 'Sheared/GetSyllabusDocuments', () => [{ id: 1 }], '/registration', '.aside .empty'],
  ['programme: no top level', '/program', 'StudyPrograms/GetStudyProgramStrucutre', (b) => { const p = api['StudyPrograms/GetStudyProgramStrucutre'](b); return { ...p, data: p.data.filter((r) => r.parentId) }; }, '/program', '.degree'],
  ['mail list', '/mail', 'Correspondence/GetIncomingOutgonigCorrespondence', () => ({ count: 3, statementData: null, categoryGroup: [] }), '/mail', '.letters .empty'],
  ['one message', '/mail?box=in&m=700', 'Correspondence/GetCorrespondence', () => ({ data: 'x' }), '/mail', '.letter .empty'],
  ['notices', '/?view=notices', 'InformationBoard/GetInfoList', () => [], '/', '.empty'],
  ['bills', '/finance', 'StudentFinance/GetStudentPaymentSessions', () => ({ debt: 0, paymentList: [{ id: 1, sum: 5 }] }), '/finance', '.bill'],
  ['grants', '/finance', 'StudentFinance/GetStudentGrants', () => ({ grants: [] }), '/finance', '.bill'],
  ['services: registration', '/notice', 'Registration/EnabledRegistrationStatus', () => [{ process: 1, open: true }], '/', '.service'],
  ['services: not JSON types', '/notice', 'Quiz/QuizList', () => 'maintenance', '/', '.service'],
  ['profile', '/profile', 'Profile/StudentAnkData', () => ({ person: {}, student: null }), '/profile', '.profile'],
];

test('unexpected portal data', { concurrency: 4 }, async (suite) => {
  const it = (name, fn) => suite.test(name, async () => {
    const opened = [];
    const go = async (...a) => { const o = await open(browser, ...a); opened.push(o.context); return o; };
    try { await fn(go); } finally { await Promise.all(opened.map((c) => c.close())); }
  });
  const MESSAGE = /in a form we don't recognise/;
  await Promise.all([
    ...CASES.map(([name, path, call, answer, classic, never]) =>
      it(`says so and links to the classic portal: ${name}`, async (go) => {
        const { page, errors } = await go(path, { lang: 2, override: { [call]: answer } });
        const box = page.getByRole('alert').filter({ hasText: MESSAGE }).first();
        await box.waitFor();
        assert.equal(await page.locator(never).count(), 0, 'nothing wrong or empty is shown');
        assert.deepEqual(errors, []);
        await box.getByRole('button', { name: 'Open in classic portal' }).click();
        await page.getByText('OLD PORTAL').waitFor();
        assert.equal(new URL(page.url()).pathname, classic);
      }),
    ),
    it('Today names what is missing and keeps the rest', async (go) => {
      const { page } = await go('/', { lang: 2, override: { [TT]: () => ({}), [ROOMS]: each(ROOMS, rename('parentid', 'parentId')) } });
      const box = page.locator('.unreadable');
      await box.getByText('Class timetable, Rooms').waitFor();
      await page.waitForSelector('.cover');
      assert.equal(await page.getByRole('alert').count(), 1);
      assert.doesNotMatch(await page.locator('.hero').innerText(), /No (more )?classes/i, 'does not claim the day is free');
    }),
    it('exams that cannot be read are named on the week view', async (go) => {
      const { page } = await go('/schedule', { lang: 2, override: { [EX]: () => null } });
      await page.locator('.unreadable').getByText('Exams').waitFor();
      await page.waitForSelector('.block');
    }),
    it('trying again works once the portal is back to normal', async (go) => {
      let odd = true;
      const { page } = await go('/schedule', { lang: 2, override: { [TT]: () => (odd ? {} : api[TT]()) } });
      const box = page.getByRole('alert');
      await box.waitFor();
      odd = false;
      await box.getByRole('button', { name: 'Try again' }).click();
      await page.waitForSelector('.block');
      assert.equal(await box.count(), 0);
    }),
    it('saved data stays, with a note, and is not overwritten', async (go) => {
      let odd = false;
      const { page } = await go('/schedule', { lang: 2, override: { [TT]: () => (odd ? {} : api[TT]()) } });
      await page.waitForSelector('.block');
      odd = true;
      await page.clock.fastForward(31 * 60e3);
      await page.reload({ waitUntil: 'commit' });
      await page.locator('.stale').getByText('Showing the last saved data').waitFor();
      assert.equal(await page.locator('.stale').getByRole('button', { name: 'Open in classic portal' }).count(), 1);
      assert.ok((await page.locator('.block').count()) > 0);
    }),
    it('unreadable data never becomes a change or an alert', async (go) => {
      let odd = false;
      const bad = (path) => (b) => (odd ? {} : api[path](b));
      const { page, calls, notes } = await go('/notice', { lang: 2, alerts: 'granted', settings: { '1:alerts': { on: true, classSoon: false, examSoon: false } }, override: { [TT]: bad(TT), [EX]: bad(EX), [CARD]: bad(CARD) } });
      const checks = () => calls.filter((c) => c === TT).length;
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('gm:1:told') ?? 'null')?.classes);
      odd = true;
      for (let n = 1; n <= 2; n++) {
        await page.clock.fastForward(10 * 60e3 + 31e3);
        // A jump that lands while the previous check is finishing is skipped, so time keeps passing as it would.
        for (let i = 1; i <= 100 && checks() < n + 1; i++) {
          await page.waitForTimeout(50);
          if (i % 10 === 0) await page.clock.fastForward(31e3);
        }
      }
      await page.waitForTimeout(200);
      assert.ok(checks() >= 3, 'it did check again');
      assert.deepEqual(await notes(), []);
    }),
    it('empty lists and empty fields are still normal', async (go) => {
      const { page } = await go('/schedule', { lang: 2, override: { [TT]: () => [], [EX]: () => [] } });
      await page.waitForSelector('.empty');
      assert.equal(await page.getByRole('alert').count(), 0);
      const b = await go('/schedule', { lang: 2, override: { [TT]: each(TT, (s) => ({ ...s, fullName: null, classRoomsId: null })) } });
      await b.page.waitForSelector('.block');
      assert.equal(await b.page.getByRole('alert').count(), 0);
    }),
  ]);
});
