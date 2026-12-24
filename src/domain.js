// Pure logic: scores, timetable, calendar. No DOM, so test/domain.test.mjs covers it.

export const PASS = 51;
export const FINAL_GATE = 21;
export const RETAKE_GATE = 41;

/* Scores */

export const KIND = { 1: 'class', 2: 'midterm', 6: 'midterm', 3: 'final', 4: 'retake', 5: 'appeal' };

// Bands and points are the portal's own, from its GPA calculator.
export const GRADES = [
  { min: 91, letter: 'A', gpa: 4 },
  { min: 81, letter: 'B', gpa: 3 },
  { min: 71, letter: 'C', gpa: 2 },
  { min: 61, letter: 'D', gpa: 1 },
  { min: 51, letter: 'E', gpa: 0.5 },
  { min: 41, letter: 'FX', gpa: 0 },
  { min: 0, letter: 'F', gpa: 0 },
];
export const gradeOf = (score) => GRADES.find((g) => Math.round(score) >= g.min) ?? GRADES[GRADES.length - 1];

export function average(rows) {
  const valid = rows.filter((r) => r.credit > 0 && r.score != null);
  const credits = valid.reduce((s, r) => s + r.credit, 0);
  if (!credits) return null;
  return {
    credits,
    score: valid.reduce((s, r) => s + r.score * r.credit, 0) / credits,
    gpa: valid.reduce((s, r) => s + gradeOf(r.score).gpa * r.credit, 0) / credits,
  };
}

const round = (n) => Math.round(n * 100) / 100;

// Splits a course's 100 points into earned, still open and lost.
export function standing(course) {
  const comps = course.comps ?? [];
  const earned = course.score ?? 0;
  const retaken = comps.some((c) => c.kind === 'retake' && c.mark != null);
  const base = comps.filter((c) => c.kind === 'class' || c.kind === 'midterm' || c.kind === 'final');
  const pending = course.current ? base.filter((c) => c.mark == null && !(c.kind === 'final' && retaken)) : [];
  const sum = (list) => list.reduce((s, c) => s + c.max, 0);
  const openFinal = Math.min(sum(pending.filter((c) => c.kind === 'final')), 100 - earned);
  const openClass = Math.min(sum(pending.filter((c) => c.kind !== 'final')), 100 - earned - openFinal);
  const open = openFinal + openClass;
  return {
    earned: round(earned),
    openClass: round(openClass),
    openFinal: round(openFinal),
    open: round(open),
    lost: round(Math.max(0, 100 - earned - open)),
    max: round(earned + open),
    parts: base.filter((c) => c.mark > 0).map((c) => ({ name: c.name, mark: c.mark, max: c.max })),
  };
}

export function outlook(course) {
  const s = standing(course);
  if (!course.current || (!course.comps?.length && s.earned === 0)) return { state: 'none', ...s };
  if (s.earned >= PASS) return { state: 'passed', ...s };
  if (s.max < PASS) return { state: s.max >= RETAKE_GATE ? 'retake' : 'failing', ...s };
  return { state: 'open', need: round(PASS - s.earned), ...s };
}

// Where the GPA is heading. "Pace" assumes the points still open go as well as those already graded.
// A course without marks borrows the pace of the others. Null until something is graded.
export function gpaForecast(now, past = []) {
  const taken = now.filter((c) => c.credit > 0);
  const graded = (c) => (c.comps ?? []).filter((k) => k.mark != null && k.max > 0 && ['class', 'midterm', 'final'].includes(k.kind));
  const share = (list) => list.reduce((s, k) => s + k.mark, 0) / list.reduce((s, k) => s + k.max, 0);
  const every = taken.flatMap(graded);
  if (!every.length) return null;
  const rows = taken.map((c) => {
    const s = standing(c);
    const max = c.comps?.length ? s.max : 100;
    const own = graded(c);
    const pace = own.length ? share(own) : share(every);
    return { id: c.id, name: c.name, credit: c.credit, earned: s.earned, max: Math.floor(max), projected: round(Math.min(max, s.earned + (max - s.earned) * pace)) };
  });
  const done = past.filter((c) => c.credit > 0 && c.score >= PASS);
  const gpa = (key) => average([...done, ...rows.map((r) => ({ credit: r.credit, score: r[key] }))]).gpa;
  return { rows, done, low: gpa('earned'), pace: gpa('projected'), high: Math.max(gpa('max'), gpa('projected')), guessed: taken.some((c) => !graded(c).length) };
}

// The scores that reach a GPA with the fewest points above the current pace. Tries every
// combination of grades, keeping only the cheapest way to each total. Null if out of reach.
export function gpaPlan({ rows, done }, goal) {
  const worth = (credit, gpa) => Math.round(credit * gpa * 100);
  const credits = [...done, ...rows].reduce((s, r) => s + r.credit, 0);
  const need = goal * credits * 100 - done.reduce((s, r) => s + worth(r.credit, gradeOf(r.score).gpa), 0);
  let ways = new Map([[0, { cost: 0, picks: [] }]]);
  for (const r of rows) {
    const base = gradeOf(r.projected);
    const options = [{ to: Math.round(r.projected), extra: 0, grade: base }];
    for (const g of GRADES) if (g.gpa > base.gpa && g.min <= r.max) options.push({ to: g.min, extra: round(g.min - r.projected), grade: g });
    const next = new Map();
    for (const [sum, way] of ways)
      for (const o of options) {
        const total = sum + worth(r.credit, o.grade.gpa);
        const cost = way.cost + o.extra + (o.extra ? 0.001 : 0); // between equals, change fewer courses
        if (!(next.get(total)?.cost <= cost)) next.set(total, { cost, picks: [...way.picks, { id: r.id, name: r.name, projected: r.projected, to: o.to, extra: o.extra, letter: o.grade.letter }] });
      }
    ways = next;
  }
  let best = null;
  for (const [sum, way] of ways) if (sum >= need - 0.01 && !(best?.cost <= way.cost)) best = way;
  return best?.picks ?? null;
}

// Points needed on the final to reach a goal, given expected points from class work.
export function neededOnFinal(course, goal, expectedClass) {
  const s = standing(course);
  const before = round(s.earned + Math.min(expectedClass, s.openClass));
  const need = round(Math.max(0, goal - before));
  return { before, need, possible: need <= s.openFinal, admitted: before >= FINAL_GATE, outOf: s.openFinal };
}

// Marks that appeared or changed since the student last looked.
export const snapshot = (courses) =>
  Object.fromEntries(courses.filter((c) => c.comps?.length).map((c) => [c.id, Object.fromEntries(c.comps.map((k) => [k.id, k.mark]))]));

export function newMarks(seen, courses) {
  if (!seen) return [];
  const out = [];
  for (const c of courses) {
    const before = seen[c.id];
    if (!before) continue;
    for (const k of c.comps ?? []) {
      if (k.mark != null && before[k.id] !== k.mark) out.push({ course: c, comp: k, from: before[k.id] ?? null });
    }
  }
  return out;
}

/* Exam season */

export const SEASON_DAYS = 21;

// The portal's own finals period. Its process type is 5.
export function finalsOf(procs) {
  const p = procs?.find((x) => x.type === 5);
  return p ? { start: new Date(p.start), end: new Date(p.end) } : null;
}

export const inSeason = (finals, now) => !!finals && daysBetween(now, finals.start) <= SEASON_DAYS && now < finals.end;

// Days to the next exam, or to the start of finals while no exam has a date.
export function countdown(exams, finals, now) {
  const exam = exams.filter((e) => e.at >= now).sort((a, b) => a.at - b.at)[0];
  if (exam) return { days: daysBetween(now, exam.at), exam };
  if (finals && finals.start > now) return { days: daysBetween(now, finals.start), start: finals.start };
  return null;
}

// What the final has to bring, counted from the points a course has now.
export function finalNeeds(course, goal) {
  const s = standing(course);
  const final = course.comps?.find((c) => c.kind === 'final');
  return {
    state: !course.comps?.length ? 'none' : !final ? 'noFinal' : final.mark != null ? 'done' : 'ahead',
    earned: s.earned,
    openClass: s.openClass,
    short: round(Math.max(0, FINAL_GATE - s.earned)),
    barred: s.earned + s.openClass < FINAL_GATE,
    reachable: s.max >= PASS,
    pass: neededOnFinal(course, PASS, 0),
    target: goal > PASS ? { goal, max: s.max, ...neededOnFinal(course, goal, 0) } : null,
  };
}

// One row per current course, by exam date, with the one to prepare for first.
export function examSeason({ courses, exams, finals, goals = {}, now }) {
  const dated = [...exams].sort((a, b) => a.at - b.at);
  const rows = courses
    .filter((c) => c.current)
    .map((course) => {
      const mine = dated.filter((e) => e.enrollId === course.id);
      const [exam = null, ...later] = mine.filter((e) => e.at >= now);
      const needs = finalNeeds(course, goals[course.id]);
      const taken = !exam && needs.state === 'ahead' && !!finals && mine.some((e) => e.at >= finals.start);
      return { id: course.id, name: course.name, course, exam, later, needs, taken };
    });
  // An exam whose course isn't on the card still has to be visible.
  for (const e of dated) if (e.at >= now && !courses.some((c) => c.current && c.id === e.enrollId)) rows.push({ id: 'e' + e.id, name: e.name, course: null, exam: e, later: [], needs: null, taken: false });
  const group = (r) => (r.exam ? 0 : r.taken || r.needs.state !== 'ahead' ? 2 : 1);
  rows.sort((a, b) => group(a) - group(b) || (a.exam?.at ?? 0) - (b.exam?.at ?? 0));
  return { rows, first: prepareFirst(rows, finals, now) };
}

// Points still needed, weighed against the days left. Passing comes before targets,
// and a course whose final can't be taken or can't help is left out.
function prepareFirst(rows, finals, now) {
  const open = rows.filter((r) => r.needs?.state === 'ahead' && !r.taken && !r.needs.barred);
  const pick = (list, need, goal) => {
    const scored = list.map((r) => {
      // Without a date, count from the end of finals, so known dates come first.
      const days = r.exam ? daysBetween(now, r.exam.at) : finals ? Math.max(0, daysBetween(now, finals.end)) : 60;
      return { id: r.id, days: r.exam ? days : null, need: need(r), goal: goal(r), weight: need(r) / (days + 3) };
    });
    return scored.sort((a, b) => b.weight - a.weight)[0] ?? null;
  };
  return (
    pick(open.filter((r) => r.needs.reachable && r.needs.pass.need > 0), (r) => r.needs.pass.need, () => null) ??
    pick(open.filter((r) => r.needs.target?.possible && r.needs.target.need > 0), (r) => r.needs.target.need, (r) => r.needs.target.goal)
  );
}

/* Time */

export const minutes = (hms) => {
  const [h, m] = String(hms).split(':').map(Number);
  return h * 60 + (m || 0);
};
export const clock = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
export const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const weekday = (d) => ((d.getDay() + 6) % 7) + 1; // Monday is 1, as in the portal's weekId
export const monday = (d) => addDays(d, 1 - weekday(d));
export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const daysBetween = (a, b) => Math.round((dayStart(b) - dayStart(a)) / 864e5);

// Orthodox Easter (Meeus, Julian calendar, shifted 13 days; valid 1900 to 2099).
export function easter(year) {
  const d = (19 * (year % 19) + 15) % 30;
  const e = (2 * (year % 4) + 4 * (year % 7) - d + 34) % 7;
  const n = d + e + 114;
  return new Date(year, Math.floor(n / 31) - 1, (n % 31) + 1 + 13);
}

const FIXED_HOLIDAYS = {
  '01-01': 'newYear', '01-02': 'newYear', '01-07': 'christmas', '01-19': 'epiphany', '03-03': 'mothersDay',
  '03-08': 'womensDay', '04-09': 'unityDay', '05-09': 'victoryDay', '05-12': 'andrewDay', '05-17': 'familyDay',
  '05-26': 'independenceDay', '08-28': 'mariamoba', '10-14': 'svetitskhovloba', '11-23': 'giorgoba',
};
export function holiday(date) {
  const fixed = FIXED_HOLIDAYS[iso(date).slice(5)];
  if (fixed) return fixed;
  const off = daysBetween(easter(date.getFullYear()), date);
  return off >= -2 && off <= 1 ? 'easter' : null;
}

// Classes on a given date. Outside the teaching period there are none.
export function classesOn(slots, date, term) {
  if (holiday(date)) return [];
  const day = iso(date);
  if (term && (day < iso(term.start) || day >= iso(term.end))) return [];
  return slots
    .filter((s) => (s.date ? s.date === day : s.day === weekday(date)))
    .sort((a, b) => a.start - b.start);
}

export function nextClassDay(slots, from, term, limit = 60) {
  for (let i = 0; i <= limit; i++) {
    const date = addDays(from, i);
    const list = classesOn(slots, date, term);
    if (list.length) return { date, list };
  }
  return null;
}

// The regular week, Monday to Friday and any weekend day with classes. Holidays
// don't matter here. One-off classes stay until their date has passed.
export function weekPlan(slots, now) {
  const dayOf = (s) => (s.date ? weekday(new Date(s.date + 'T00:00')) : s.day);
  return [1, 2, 3, 4, 5, 6, 7]
    .map((n) => ({
      n,
      items: slots.filter((s) => dayOf(s) === n && !(s.date && s.date < iso(now))).sort((a, b) => a.start - b.start || (a.date ?? '').localeCompare(b.date ?? '')),
    }))
    .filter((d) => d.n <= 5 || d.items.length);
}

// Puts overlapping blocks side by side.
export function lanes(items) {
  const out = [];
  let group = [];
  let end = -1;
  const flush = () => {
    const width = Math.max(0, ...group.map((g) => g.lane + 1));
    group.forEach((g) => out.push({ ...g, lanes: width }));
    group = [];
  };
  for (const it of [...items].sort((a, b) => a.start - b.start)) {
    if (it.start >= end) flush();
    const taken = new Set(group.filter((g) => g.end > it.start).map((g) => g.lane));
    let lane = 0;
    while (taken.has(lane)) lane++;
    group.push({ ...it, lane });
    end = Math.max(end, it.end);
  }
  flush();
  return out;
}

/* Calendar export. Tbilisi is UTC+4 all year, so times are written in UTC. */

const stamp = (y, mo, d, min) => new Date(Date.UTC(y, mo, d, 0, min - 240)).toISOString().replace(/[-:]|\.\d{3}/g, '');
const icsText = (s) => String(s ?? '').replace(/[\\;,]/g, (c) => '\\' + c).replace(/\r?\n/g, '\\n');
const fold = (line) => {
  const enc = new TextEncoder();
  let out = '';
  let size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > 74) {
      out += '\r\n ';
      size = 1;
    }
    out += ch;
    size += n;
  }
  return out;
};

export function calendar({ slots, exams, term, now = new Date() }) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TSU Portal Rework//EN', 'X-WR-TIMEZONE:Asia/Tbilisi'];
  const made = stamp(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() * 60 + now.getMinutes());
  const at = (d, min) => stamp(d.getFullYear(), d.getMonth(), d.getDate(), min);
  const event = (uid, from, to, title, place, note, extra = []) =>
    lines.push('BEGIN:VEVENT', `UID:${uid}@tsu-portal-rework`, `DTSTAMP:${made}`, `DTSTART:${from}`, `DTEND:${to}`,
      `SUMMARY:${icsText(title)}`, `LOCATION:${icsText(place)}`, `DESCRIPTION:${icsText(note)}`, ...extra, 'END:VEVENT');

  if (term) {
    for (const s of slots) {
      if (s.date) {
        const d = new Date(s.date + 'T00:00');
        event(`class-${s.id}`, at(d, s.start), at(d, s.end), `${s.name} (${s.type})`, s.place, s.lecturer);
        continue;
      }
      let first = term.start;
      while (weekday(first) !== s.day) first = addDays(first, 1);
      const off = [];
      for (let d = first; d < term.end; d = addDays(d, 7)) if (holiday(d)) off.push(at(d, s.start));
      const rule = [`RRULE:FREQ=WEEKLY;UNTIL=${at(addDays(term.end, -1), 1439)}`];
      if (off.length) rule.push(`EXDATE:${off.join(',')}`);
      event(`class-${s.id}`, at(first, s.start), at(first, s.end), `${s.name} (${s.type})`, s.place, s.lecturer, rule);
    }
  }
  for (const e of exams) {
    const min = e.at.getHours() * 60 + e.at.getMinutes();
    event(`exam-${e.id}`, at(e.at, min), at(e.at, min + e.duration), `${e.type}: ${e.name}`, e.place, '',
      ['BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-P1D', `DESCRIPTION:${icsText(e.name)}`, 'END:VALARM']);
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
