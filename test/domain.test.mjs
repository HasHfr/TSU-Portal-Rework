import test from 'node:test';
import assert from 'node:assert/strict';
import { average, calendar, classesOn, easter, gradeOf, holiday, iso, lanes, neededOnFinal, newMarks, nextClassDay, outlook, snapshot, standing, weekPlan, gpaForecast, gpaPlan } from '../src/domain.js';
import { moonPhase, sun } from '../src/heavens.js';

const comp = (id, kind, max, mark = null) => ({ id, name: 'c' + id, kind, max, mark });
const course = (score, comps, extra) => ({ id: 1, name: 'X', credit: 5, current: true, score, comps, ...extra });
const half = course(24, [comp(1, 'midterm', 30, 24), comp(2, 'class', 30), comp(3, 'final', 40), comp(4, 'appeal', 40), comp(5, 'retake', 40)]);

test('splits 100 points into earned, open and lost, ignoring retakes and appeals', () => {
  const s = standing(half);
  assert.deepEqual([s.earned, s.openClass, s.openFinal, s.lost, s.max], [24, 30, 40, 6, 94]);
});
test('never exceeds 100', () => {
  const s = standing(course(70, [comp(1, 'class', 60), comp(2, 'final', 45)]));
  assert.equal(s.earned + s.open + s.lost, 100);
});
test('outlook covers each state', () => {
  assert.equal(outlook(half).need, 27);
  assert.equal(outlook(course(55, [comp(1, 'final', 40)])).state, 'passed');
  assert.equal(outlook(course(5, [comp(1, 'class', 60, 5), comp(2, 'final', 40)])).state, 'retake');
  assert.equal(outlook(course(3, [comp(1, 'class', 60, 3), comp(2, 'final', 40, 0)])).state, 'failing');
  assert.equal(outlook(course(null, [])).state, 'none');
});
test('final exam calculator applies the 21 point gate', () => {
  assert.deepEqual(neededOnFinal(half, 71, 20), { before: 44, need: 27, possible: true, admitted: true, outOf: 40 });
  assert.equal(neededOnFinal(half, 91, 10).possible, false);
  assert.equal(neededOnFinal(course(7, half.comps), 51, 5).admitted, false);
});
test('grades and GPA follow the portal calculator', () => {
  assert.deepEqual([91, 90, 81, 71, 61, 51, 50, 40].map((n) => gradeOf(n).letter), ['A', 'B', 'B', 'C', 'D', 'E', 'FX', 'F']);
  const a = average([{ credit: 5, score: 95 }, { credit: 5, score: 55 }]);
  assert.deepEqual([a.gpa, a.score, a.credits], [2.25, 75, 10]);
  assert.equal(average([]), null);
});
test('reports only marks that changed', () => {
  const seen = snapshot([half]);
  const later = { ...half, comps: half.comps.map((c) => (c.id === 2 ? { ...c, mark: 9 } : c)) };
  assert.equal(newMarks(seen, [half]).length, 0);
  assert.deepEqual(newMarks(seen, [later]).map((n) => [n.comp.id, n.from]), [[2, null]]);
  assert.equal(newMarks(null, [later]).length, 0);
});
test('Orthodox Easter and holidays', () => {
  assert.equal(iso(easter(2024)), '2024-05-05');
  assert.equal(iso(easter(2025)), '2025-04-20');
  assert.equal(iso(easter(2026)), '2026-04-12');
  assert.equal(iso(easter(2027)), '2027-05-02');
  assert.equal(holiday(new Date(2027, 3, 30)), 'easter');
  assert.equal(holiday(new Date(2027, 0, 7)), 'christmas');
  assert.equal(holiday(new Date(2027, 0, 8)), null);
});
const slot = (id, day, start, end) => ({ id, day, start, end, name: 'Statistics', type: 'Lecture', place: 'XI, 214', lecturer: 'A; B' });
const term = { start: new Date(2026, 8, 21), end: new Date(2027, 0, 11) };
test('timetable respects term and holidays', () => {
  const s = [slot(1, 4, 660, 770)];
  assert.equal(classesOn(s, new Date(2026, 11, 24), term).length, 1);
  assert.equal(classesOn(s, new Date(2027, 0, 7), term).length, 0);
  assert.equal(classesOn(s, new Date(2027, 0, 14), term).length, 0);
  assert.equal(iso(nextClassDay(s, new Date(2026, 11, 25), term).date), '2026-12-31');
  assert.equal(nextClassDay(s, new Date(2027, 0, 1), term), null);
});
test('the week plan has every class once, holiday or not, and drops one-offs that are over', () => {
  const s = [slot(1, 4, 780, 890), slot(2, 4, 660, 770), slot(3, 6, 600, 700), { ...slot(4, 1, 600, 700), date: '2027-01-05' }, { ...slot(5, 1, 600, 700), date: '2026-12-01' }];
  const plan = weekPlan(s, new Date(2027, 0, 1));
  assert.deepEqual(plan.map((d) => [d.n, d.items.map((x) => x.id)]), [[1, []], [2, [4]], [3, []], [4, [2, 1]], [5, []], [6, [3]]]);
});
test('overlapping classes get lanes', () => {
  const r = lanes([slot(1, 1, 60, 120), slot(2, 1, 90, 150), slot(3, 1, 150, 200)]);
  assert.deepEqual(r.map((x) => [x.id, x.lane, x.lanes]), [[1, 0, 2], [2, 1, 2], [3, 0, 1]]);
});
test('calendar file: UTC times, weekly rule, holidays excluded, escaped and folded', () => {
  const ics = calendar({ term, slots: [slot(1, 4, 660, 770)], exams: [{ id: 9, name: 'ფილოსოფიის შესავალი', type: 'ფინალური', at: new Date(2027, 0, 20, 9, 30), duration: 120, place: 'Library' }] });
  assert.match(ics, /DTSTART:20260924T070000Z/);
  assert.match(ics, /RRULE:FREQ=WEEKLY;UNTIL=20270110T195900Z/);
  assert.match(ics, /EXDATE:20270107T070000Z/);
  assert.match(ics, /DTSTART:20270120T053000Z\r\nDTEND:20270120T073000Z/);
  assert.match(ics, /A\\; B/);
  assert.ok(ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
});

test('the sky follows Tbilisi time', () => {
  const at = (t) => sun(new Date(t + '+04:00'));
  assert.ok(!at('2026-12-24T08:15:00').up && at('2026-12-24T08:35:00').up, 'winter sunrise is about 08:25');
  assert.ok(at('2026-12-24T17:25:00').up && !at('2026-12-24T17:45:00').up, 'winter sunset is about 17:33');
  assert.ok(at('2026-06-21T20:30:00').up && !at('2026-06-21T20:50:00').up, 'summer sunset is about 20:40');
  assert.ok(Math.abs(at('2026-06-21T13:03:00').along - 0.5) < 0.02);
  assert.ok(Math.abs(moonPhase(new Date('2026-12-24T01:28:00Z')) - 0.5) < 0.03, 'full moon on 24 December 2026');
});

const C = (id, credit, score, comps, current = true) => ({ id, name: 'c' + id, credit, score, current, comps: comps.map(([kind, max, mark], k) => ({ id: k, kind, max, mark })) });
test('GPA forecast: pace, range and courses without marks', () => {
  const a = C(1, 5, 30, [['midterm', 40, 30], ['class', 20, null], ['final', 40, null]]); // 75% so far
  const b = C(2, 5, 0, [['midterm', 60, null], ['final', 40, null]]);
  const f = gpaForecast([a, b]);
  assert.deepEqual(f.rows.map((r) => [r.projected, r.max]), [[75, 90], [75, 100]]);
  assert.deepEqual([f.low, f.pace, f.high, f.guessed], [0, 2, 3.5, true]);
  assert.equal(gpaForecast([a, b], [C(9, 10, 95, [], false), C(8, 10, 30, [], false)]).pace, 3, 'passed courses count, failed ones do not');
  assert.equal(gpaForecast([b]), null, 'nothing graded yet');
  assert.equal(gpaForecast([]), null);
});
test('GPA plan is the cheapest of all combinations', () => {
  const list = [C(1, 5, 23, [['midterm', 30, 23], ['final', 70, null]]), C(2, 6, 12, [['midterm', 30, 12], ['final', 70, null]]), C(3, 3, 57, [['class', 60, 57], ['final', 40, null]]), C(4, 5, 20, [['class', 40, 20], ['final', 60, null]])];
  const past = [C(9, 10, 72, [], false)];
  const f = gpaForecast(list, past);
  const bands = [91, 81, 71, 61, 51, 41, 0];
  for (let goal = 0; goal <= f.high; goal += 0.05) {
    // The slow way: every combination.
    let least = Infinity;
    const walk = (i, extra, rows) => {
      if (i === f.rows.length) return void (average([...past, ...rows]).gpa >= goal - 1e-6 && (least = Math.min(least, extra)));
      const r = f.rows[i];
      walk(i + 1, extra, [...rows, { credit: r.credit, score: r.projected }]);
      for (const g of bands) if (g > r.projected && g <= r.max) walk(i + 1, extra + g - r.projected, [...rows, { credit: r.credit, score: g }]);
    };
    walk(0, 0, []);
    const plan = gpaPlan(f, goal);
    assert.ok(Math.abs(plan.reduce((s, p) => s + p.extra, 0) - least) < 0.1, `goal ${goal}`);
    assert.ok(average([...past, ...plan.map((p, i) => ({ credit: f.rows[i].credit, score: p.to }))]).gpa >= goal - 1e-6, `reaches ${goal}`);
  }
  assert.equal(gpaPlan(f, 4), null, 'out of reach');
});
