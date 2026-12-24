import test from 'node:test';
import assert from 'node:assert/strict';
import { GAP, accept, reminders, review } from '../src/changes.js';
import { countdown, examSeason, finalNeeds, inSeason } from '../src/domain.js';

// The wording asks localStorage for the language. 2 is English.
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'language' ? '2' : null) }, configurable: true });
const { changeAlerts, describe, partText, reminderAlert } = await import('../src/describe.js');

const T0 = +new Date(2026, 11, 24, 11, 40);
const now = new Date(T0);
const term = { start: new Date(2026, 8, 21), end: new Date(2027, 0, 11) };
const tree = { 1: [null, 'I', 1], 2: [1, '214', 3], 3: [1, '317', 3], 4: [1, '214', 3], 5: [null, 'II', 1], 6: [5, '12', 3], 7: [2, '22', 9] };
const names = { 2: 'I, 214', 3: 'I, 317', 4: 'I, 214' };
const ctx = { now, term, room: (id) => names[id] ?? '' };
const slot = (id, more) => ({ id, enrollId: 1, name: 'Statistics', type: 'Lecture', day: 4, date: null, start: 660, end: 770, roomId: 2, remote: '', ...more });
const exam = (id, more) => ({ id, enrollId: 1, name: 'Statistics', type: 'Final', at: '2027-01-14T12:00:00', roomId: 2, seat: 5, remote: '', ...more });
const comp = (id, mark, kind = 'class', max = 20) => ({ id, name: 'Part ' + id, kind, max, mark });
const course = (id, score, comps, more) => ({ id, name: 'Course ' + id, current: true, score, comps, ...more });
const files = (...ids) => [{ course: 1, name: 'Statistics', items: ids.map((id) => ({ id, name: 'File ' + id })) }];

const full = (at = T0) => ({
  scores: { at, list: [course(1, 8, [comp(1, 8), comp(2, null)])] },
  classes: { at, list: [slot(1), slot(2, { day: 5, type: 'Lab' })] },
  exams: { at, list: [exam(1)] },
  files: { at, list: files(1, 2) },
  mail: { at, count: 2 },
});
const base = review(null, full(), ctx).copy;
const later = (n = 1) => T0 + n * 10 * 60e3;
const see = (patch, copy = base, opts = ctx) => review(copy, patch, opts);
const words = (c) => describe(c, tree).parts.map(partText);

test('the first run saves everything and reports nothing', () => {
  const r = review(null, full(), ctx);
  assert.deepEqual(r.changes, []);
  assert.deepEqual(Object.keys(r.copy.classes), ['1', '2']);
  assert.equal(r.copy.scores[1][1], 8);
  assert.deepEqual(review(r.copy, full(later()), ctx).changes, []);
});
test('scores: new and corrected marks', () => {
  const r = see({ scores: { at: later(), list: [course(1, 24, [comp(1, 9), comp(2, 15)])] } });
  assert.deepEqual(r.changes.map((c) => [c.comp, c.mark, c.was]), [[1, 9, 8], [2, 15, null]]);
  assert.deepEqual(words(r.changes[0]), ['Part 1, was 8']);
  assert.equal(see({ scores: { at: later(), list: [course(1, null, [comp(1, null), comp(2, null)])] } }).changes.length, 0, 'marks that vanish are not news');
});
test('marks seen before 2.2 carry over', () => {
  const r = see({ scores: { at: T0, list: [course(1, 8, [comp(1, 8)])] } }, { scores: { 1: { 1: 5 } } });
  assert.deepEqual(r.changes.map((c) => c.was), [5]);
});
test('a course that arrives with points but no marks waits for a second look', () => {
  const half = { list: [course(7, 12, [comp(1, null)])] };
  const a = see({ scores: { at: later(), ...half } });
  assert.equal(a.copy.scores[7], undefined);
  assert.deepEqual(see({ scores: { at: later(2), list: [course(7, 12, [comp(1, 12)])] } }, a.copy).changes, []);
});
test('classes: room, time, a new one, and one moved under a new id', () => {
  const room = see({ classes: { at: later(), list: [slot(1, { roomId: 3 }), slot(2, { day: 5, type: 'Lab' })] } }).changes;
  assert.deepEqual(room.map((c) => [c.what, c.fields]), [['changed', ['room']]]);
  assert.deepEqual(words(room[0]), ['Room 317, was 214']);
  const time = see({ classes: { at: later(), list: [slot(1, { start: 780, end: 890 }), slot(2, { type: 'Lab', day: 1 })] } }).changes;
  assert.deepEqual(time.map((c) => words(c)[0]), ['Thursday, 13:00 – 14:50, was 11:00 – 12:50', 'Monday, 11:00 – 12:50, was Friday, 11:00 – 12:50']);
  const added = see({ classes: { at: later(), list: [slot(1), slot(2, { day: 5, type: 'Lab' }), slot(3, { type: 'Seminar', day: 2 })] } }).changes;
  assert.deepEqual(added.map((c) => c.what), ['added']);
  const moved = see({ classes: { at: later(), list: [slot(9, { day: 1 }), slot(2, { day: 5, type: 'Lab' })] } }).changes;
  assert.deepEqual(moved.map((c) => [c.what, c.from, c.to]), [['changed', '1', '9']]);
  const building = see({ classes: { at: later(), list: [slot(1, { roomId: 6 }), slot(2, { day: 5, type: 'Lab' })] } }).changes;
  assert.deepEqual(words(building[0]), ['II, Room 12, was I, 214']);
});
test('exams: date, room and seat, a new one and a removed one', () => {
  const r = see({ exams: { at: later(), list: [exam(1, { at: '2027-01-16T14:00:00', roomId: 3, seat: 8 }), exam(2, { enrollId: 2 })] } }).changes;
  assert.deepEqual(r.map((c) => c.what), ['changed', 'added']);
  assert.deepEqual(words(r[0]), ['16 January, 14:00, was 14 January, 12:00', 'Room 317, was 214', 'Seat 8, was 5']);
  const a = see({ exams: { at: later(), list: [] } });
  assert.deepEqual([a.changes.length, a.waiting], [0, true]);
  assert.deepEqual(see({ exams: { at: later(2), list: [] } }, a.copy).changes.map((c) => c.what), ['removed']);
});
test('materials: only files that were not there before', () => {
  const r = see({ files: { at: later(), list: files(1, 2, 3, 4) } });
  assert.deepEqual(r.changes[0].items.map((m) => m.id), [3, 4]);
  assert.deepEqual(words(r.changes[0]), ['2 new materials']);
  const blank = see({ files: { at: later(), list: files() } });
  assert.deepEqual(see({ files: { at: later(2), list: files(1, 2) } }, blank.copy).changes, []);
});
test('false alarms: an empty answer, once, says nothing', () => {
  const empty = { scores: { at: later(), list: [] }, classes: { at: later(), list: [] }, exams: { at: later(), list: [] }, files: { at: later(), list: files() }, mail: { at: later(), count: 0 } };
  const a = see(empty);
  assert.deepEqual(a.changes, []);
  const b = review(a.copy, full(later(2)), ctx);
  assert.deepEqual([b.changes, b.copy.wait, b.waiting], [[], {}, false]);
  const c = see({ classes: { at: later(3), list: [] } }, b.copy);
  assert.deepEqual(c.changes, [], 'the count starts again after a good answer');
});
test('false alarms: a retry within two minutes is not a second check', () => {
  const a = see({ classes: { at: later(), list: [slot(1)] } });
  assert.deepEqual(see({ classes: { at: later(), list: [slot(1)] } }, a.copy).changes, []);
  assert.deepEqual(see({ classes: { at: later() + GAP - 1, list: [slot(1)] } }, a.copy).changes, []);
  const b = see({ classes: { at: later() + GAP, list: [slot(1)] } }, a.copy);
  assert.deepEqual(b.changes.map((c) => [c.what, c.from]), [['removed', '2']]);
  assert.deepEqual(see({ classes: { at: later() + GAP, list: [slot(1)] } }, b.copy).changes.length, 1, 'stays until it is marked as seen');
  assert.deepEqual(see({ classes: { at: later() + GAP, list: [slot(1)] } }, accept(b.copy, b.changes)).changes, []);
});
test('false alarms: an empty first run is not a baseline until confirmed', () => {
  const a = review(null, { classes: { at: T0, list: [] }, exams: { at: T0, list: [] } }, ctx);
  assert.deepEqual(see({ classes: { at: later(), list: [slot(1)] }, exams: { at: later(), list: [exam(1)] } }, a.copy).changes, []);
  const b = see({ exams: { at: later(), list: [] } }, a.copy);
  assert.deepEqual(see({ exams: { at: later(2), list: [exam(1)] } }, b.copy).changes.map((c) => c.what), ['added'], 'dates published later are news');
});
test('false alarms: older data, blank rooms, past exams, the end of term and a new semester', () => {
  const newer = accept(base, see({ classes: { at: later(3), list: [slot(1, { roomId: 3 })] } }).changes);
  newer.at.classes = later(3);
  assert.deepEqual(see({ classes: { at: later(), list: [slot(1)] } }, newer).changes, [], 'another tab with older data');
  assert.deepEqual(see({ classes: { at: later(), list: [slot(1, { roomId: null }), slot(2, { day: 5, type: 'Lab', roomId: 4 })] } }).changes, [], 'blank room, or the same room under another id');
  const twice = (copy, opts, list, part) => see({ [part]: { at: later(2), list } }, see({ [part]: { at: later(), list } }, copy, opts).copy, opts);
  const old = review(null, { exams: { at: T0, list: [exam(1, { at: '2026-11-02T09:30:00' })] } }, ctx).copy;
  assert.deepEqual(twice(old, ctx, [], 'exams').changes, []);
  const after = { ...ctx, now: new Date(2027, 0, 12) };
  const off = twice(base, after, [], 'classes');
  assert.deepEqual(off.changes, []);
  const next = [slot(50, { enrollId: 70 }), slot(51, { enrollId: 71 })];
  assert.deepEqual(see({ classes: { at: later(3), list: next } }, off.copy, after).changes, []);
  assert.deepEqual(see({ classes: { at: later(), list: next } }).changes, []);
});
test('marking as seen touches only what was shown', () => {
  const r = see({ classes: { at: later(), list: [slot(1, { roomId: 3 }), slot(2, { day: 5, type: 'Lab', roomId: 3 })] } });
  const after = accept(r.copy, [r.changes[0]]);
  assert.deepEqual(see({ classes: { at: later(2), list: [slot(1, { roomId: 3 }), slot(2, { day: 5, type: 'Lab', roomId: 3 })] } }, after).changes.map((c) => c.from), ['2']);
  assert.equal(base.classes[1].room, 2, 'the saved copy itself is never edited');
});
test('mail: only a higher unread count is news', () => {
  const m = (n, copy, at) => see({ mail: { at, count: n } }, copy);
  assert.deepEqual(m(3, base, later()).changes.map((c) => c.count), [3]);
  assert.deepEqual(m(1, base, later()).changes, []);
  const zero = m(0, base, later());
  assert.deepEqual(m(2, zero.copy, later(2)).changes, [], 'one zero in between was a failure');
  assert.deepEqual(m(1, zero.copy, later(2)).changes.map((c) => c.count), [1], 'read them all, then a new one came');
  assert.deepEqual(m(2, m(0, zero.copy, later(2)).copy, later(3)).changes.map((c) => c.count), [2]);
});

/* Reminders */

const at = (d, h, m) => new Date(2026, 11, d, h, m);
const ids = (when, given, copy = base) => reminders(copy, given, { now: when, term }).map((r) => r.id);
test('a class reminder comes 15 minutes before and only once', () => {
  assert.deepEqual(ids(at(24, 10, 44)), []);
  assert.deepEqual(ids(at(24, 10, 45)), ['class:1:2026-12-24:660']);
  assert.deepEqual(ids(at(24, 10, 59)), ['class:1:2026-12-24:660'], 'late is better than never');
  assert.deepEqual(ids(at(24, 11, 0)), []);
  assert.deepEqual(ids(at(24, 10, 50), { 'class:1:2026-12-24:660': 1 }), []);
  assert.deepEqual(ids(at(31, 10, 45)), ['class:1:2026-12-31:660'], 'again next week');
});
test('no class reminders on holidays or outside the term', () => {
  assert.deepEqual(ids(new Date(2027, 0, 7, 10, 50)), []);
  assert.deepEqual(ids(new Date(2027, 0, 21, 10, 50)), []);
});
test('an exam reminder comes the day before', () => {
  const j = (d, h) => new Date(2027, 0, d, h);
  const id = 'exam:1:2027-01-14T12:00:00';
  assert.deepEqual([ids(j(13, 8)), ids(j(13, 9)), ids(j(13, 22)), ids(j(14, 8)), ids(j(14, 12))], [[], [id], [id], [id], []]);
  assert.deepEqual(ids(j(13, 9), { [id]: 1 }), []);
  const moved = structuredClone(base);
  moved.exams[1].at = '2027-01-16T12:00:00';
  assert.deepEqual(ids(j(15, 9), { [id]: 1 }, moved), ['exam:1:2027-01-16T12:00:00'], 'a moved exam gets a new reminder');
  const [r] = reminders(base, {}, { now: j(13, 9), term });
  const a = reminderAlert(r, { tree });
  assert.deepEqual([a.title, a.body, a.url], ['Exam tomorrow: Statistics', '12:00, I, 214, Seat 5', '/schedule?view=exams']);
});
test('reminders survive one empty answer from the portal', () => {
  assert.deepEqual(ids(at(24, 10, 45), {}, see({ classes: { at: later(), list: [] } }).copy).length, 1);
});

/* Alerts */

const everything = see({
  scores: { at: later(), list: [course(1, 23, [comp(1, 8), comp(2, 15)])] },
  classes: { at: later(), list: [slot(1, { roomId: 3 }), slot(2, { day: 5, type: 'Lab' })] },
  exams: { at: later(), list: [exam(1, { roomId: 3 })] },
  files: { at: later(), list: files(1, 2, 3) },
  mail: { at: later(), count: 5 },
}).changes;
const on = { scores: true, mail: true, exams: true, classes: true };
test('each switch silences its own type and nothing else', () => {
  const types = (w) => changeAlerts(everything, w, { tree }).map((a) => a.type).sort();
  assert.deepEqual(types(on), ['classes', 'exams', 'mail', 'scores']);
  for (const k in on) assert.deepEqual(types({ ...on, [k]: false }), Object.keys(on).filter((x) => x !== k).sort());
});
test('alerts say enough, and a score alert never gives the mark', () => {
  const by = Object.fromEntries(changeAlerts(everything, on, { tree }).map((a) => [a.type, a]));
  assert.deepEqual([by.scores.title, by.scores.body, by.scores.url], ['New scores', 'Course 1', '/card?course=1']);
  assert.ok(!/15|23/.test(JSON.stringify(by.scores)));
  assert.equal(by.classes.body, 'Statistics, Thursday, 11:00 – 12:50: Room 317, was 214');
  assert.equal(by.exams.url, '/schedule?view=exams');
  assert.deepEqual([by.mail.body, by.mail.url], ['You have 5 unread messages', '/mail']);
});
test('many changes at once make one alert', () => {
  const r = see({ exams: { at: later(), list: [exam(1), ...[2, 3, 4, 5, 6, 7].map((i) => exam(i, { enrollId: i, name: 'C' + i }))] } }).changes;
  const a = changeAlerts(r, on, { tree });
  assert.equal(a.length, 1);
  assert.deepEqual(a[0].body.split('\n').length, 4);
  assert.match(a[0].body, /and 3 more$/);
});

/* Exam season */

const F = (mark = null, max = 40) => comp(99, mark, 'final', max);
const open = (id, score, openClass, more) => course(id, score, [...(openClass ? [comp(1, null, 'class', openClass)] : []), F()], more);
const finals = { start: new Date(2027, 0, 11), end: new Date(2027, 1, 20) };
const on14 = (enrollId, d = 14, more) => ({ id: enrollId * 10, enrollId, name: 'Course ' + enrollId, at: new Date(2027, 0, d, 12), ...more });
test('what the final has to bring', () => {
  const a = finalNeeds(open(1, 24, 30), 81);
  assert.deepEqual([a.pass.need, a.pass.possible, a.target.need, a.target.possible, a.short], [27, true, 57, false, 0]);
  assert.equal(finalNeeds(open(1, 24, 30)).target, null);
  assert.equal(finalNeeds(open(1, 24, 30), 51).target, null, 'the pass mark is not a second goal');
  assert.equal(finalNeeds(open(1, 60, 0), 71).pass.need, 0);
  const low = finalNeeds(open(1, 17, 30));
  assert.deepEqual([low.short, low.barred], [4, false]);
  assert.deepEqual([finalNeeds(open(1, 21, 0)).short, finalNeeds(open(1, 20.5, 0)).short, finalNeeds(open(1, 20.5, 0)).barred], [0, 0.5, true]);
  assert.deepEqual([[], [comp(1, 5)], [F(30)], [F()]].map((c) => finalNeeds(course(1, 30, c)).state), ['none', 'noFinal', 'done', 'ahead']);
});
test('courses go by exam date, undated ones next, finished ones last', () => {
  const list = [course(1, 80, [F(30)]), open(2, 30, 0), open(3, 30, 0), open(4, 30, 0), open(5, 30, 0, { current: false })];
  const s = examSeason({ courses: list, exams: [on14(3, 20), on14(4, 14), on14(8, 30)], finals, now });
  assert.deepEqual(s.rows.map((r) => r.id), [4, 3, 'e80', 2, 1]);
});
test('prepare first weighs days left against points needed', () => {
  const first = (courses, exams, goals, when = now) => { const f = examSeason({ courses, exams, finals, goals, now: when }).first; return f && [f.id, f.days, f.need, f.goal]; };
  const jan10 = new Date(2027, 0, 10, 10);
  assert.deepEqual(first([open(1, 41, 0), open(2, 41, 0)], [on14(1, 20), on14(2, 14)], {}, jan10), [2, 4, 10, null], 'same points: the sooner exam');
  assert.deepEqual(first([open(1, 46, 0), open(2, 22, 0)], [on14(1, 14), on14(2, 15)], {}, jan10), [2, 5, 29, null], 'far more points outweigh a day');
  assert.deepEqual(first([open(1, 30, 0), open(2, 30, 0)], [on14(2, 20)]), [2, 27, 21, null], 'a known date comes before no date');
  assert.deepEqual(first([open(1, 30, 0), open(2, 25, 0)], []), [2, null, 26, null]);
  assert.deepEqual(first([open(1, 6, 0), open(2, 45, 0)], [on14(1, 12), on14(2, 20)]), [2, 27, 6, null], 'not one whose final is out of reach');
  assert.deepEqual(first([open(1, 60, 0), open(2, 55, 0)], [on14(1), on14(2)], { 1: 71, 2: 91 }), [2, 21, 36, 91], 'all passed: the target decides');
  assert.equal(first([open(1, 60, 0)], [on14(1)]), null);
});
test('a final already sat waits for its score', () => {
  const s = examSeason({ courses: [open(1, 30, 0)], exams: [on14(1, 14)], finals, now: new Date(2027, 0, 15) });
  assert.deepEqual([s.rows[0].taken, s.first], [true, null]);
});
test('countdown: next exam, else the start of finals from the portal', () => {
  assert.equal(countdown([on14(1, 20), on14(2, 14)], finals, now).days, 21);
  assert.deepEqual([countdown([], finals, now).days, countdown([], finals, now).start], [18, finals.start]);
  assert.equal(countdown([], finals, new Date(2027, 0, 12)), null);
  assert.equal(countdown([], null, now), null);
  assert.deepEqual([new Date(2026, 11, 20), new Date(2026, 11, 21), new Date(2027, 1, 19), new Date(2027, 1, 20)].map((d) => inSeason(finals, d)), [false, true, true, false]);
});
