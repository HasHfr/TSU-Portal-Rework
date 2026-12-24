// Finds what is new on the portal since a saved copy. No DOM and no storage, so
// test/changes.test.mjs covers it. Two copies use it: what the student has seen
// (the panel on Today) and what alerts have already covered.
import { addDays, classesOn, dayStart, iso, newMarks, snapshot } from './domain.js';

// The portal sometimes answers with nothing when it fails. Something missing only
// counts once two checks in a row agree, and a quick retry is not a second check.
export const GAP = 2 * 60e3;
export const REMIND_BEFORE = 15; // minutes
const EXAM_REMINDER_HOUR = 9; // on the day before

const slotCopy = (s) => ({ course: s.enrollId, name: s.name, type: s.type, day: s.day, date: s.date ?? null, start: s.start, end: s.end, room: s.roomId ?? null, remote: s.remote || '' });
const examCopy = (e) => ({ course: e.enrollId, name: e.name, type: e.type, at: e.at, room: e.roomId ?? null, remote: e.remote || '', seat: e.seat ?? null });
const index = (list, copy) => Object.fromEntries(list.map((x) => [x.id, copy(x)]));

const sameTime = {
  class: (a, b) => a.day === b.day && a.date === b.date && a.start === b.start && a.end === b.end,
  exam: (a, b) => +new Date(a.at) === +new Date(b.at),
};

// A blank room or seat means the portal didn't say, not that it was taken away.
const filled = (next, old) => ({ ...next, room: next.room ?? (next.remote ? null : old.room), ...('seat' in next && { seat: next.seat ?? old.seat }) });

function differences(kind, old, next, room) {
  const out = [];
  if (!sameTime[kind](old, next)) out.push('time');
  const named = room(old.room);
  if (old.remote !== next.remote || (old.room !== next.room && !(named && named === room(next.room)))) out.push('room');
  if (kind === 'exam' && old.seat !== next.seat) out.push('seat');
  return out;
}

// Pairs saved entries with current ones. The portal may give a moved class a new
// id, so what is left over is matched by course and type before it counts as removed.
function pair(kind, known, current, room) {
  const pairs = [];
  const old = new Map(Object.entries(known));
  const fresh = new Map(Object.entries(current));
  const take = (a, b) => {
    pairs.push([a, b]);
    old.delete(a);
    fresh.delete(b);
  };
  for (const id of [...old.keys()]) if (fresh.get(id)?.course === old.get(id).course) take(id, id);
  const twin = (a, b) => a.course === b.course && a.type === b.type;
  for (const exact of [true, false])
    for (const [a, x] of [...old])
      for (const [b, y] of [...fresh])
        if (old.has(a) && twin(x, y) && (!exact || !differences(kind, x, filled(y, x), room).length)) take(a, b);
  return { pairs, removed: [...old.keys()], added: [...fresh.keys()] };
}

/* data: { scores, exams, classes, files, mail }, each { at, list } with the time it
   was fetched. A part that failed to load is left out and stays as it was. */
export function review(saved, data, { now = new Date(), term = null, room = () => '' } = {}) {
  const copy = structuredClone(saved ?? {});
  copy.wait ??= {};
  copy.at ??= {};
  const changes = [];
  // Another tab may hold older data than the copy has already seen. That is not news.
  data = Object.fromEntries(Object.entries(data).filter(([part, d]) => d && !(d.at < copy.at[part])));
  for (const part in data) copy.at[part] = data[part].at;
  const twice = (key, at) => at - (copy.wait[key] ??= at) >= GAP;
  const present = (key) => delete copy.wait[key];

  if (data.scores) {
    const { at, list } = data.scores;
    copy.scores ??= {};
    for (const c of list.filter((x) => x.comps?.length)) {
      if (copy.scores[c.id]) continue;
      // Points without a single mark behind them is an incomplete answer.
      const doubtful = c.score > 0 && c.comps.every((k) => k.mark == null);
      if (doubtful && !twice('scores:' + c.id, at)) continue;
      present('scores:' + c.id);
      Object.assign(copy.scores, snapshot([c]));
    }
    for (const { course, comp, from } of newMarks(copy.scores, list))
      changes.push({ kind: 'score', id: `score:${course.id}:${comp.id}`, course: course.id, name: course.name, comp: comp.id, part: comp.name, mark: comp.mark, max: comp.max, was: from });
  }

  for (const [part, kind, make] of [['exams', 'exam', examCopy], ['classes', 'class', slotCopy]]) {
    if (!data[part]) continue;
    const { at, list } = data[part];
    const current = index(list, make);
    const known = copy[part];
    if (list.length) present(part);
    if (!known) {
      if (list.length || twice(part, at)) copy[part] = current;
      continue;
    }
    // A timetable that shares no course with the saved one is a new semester.
    const courses = new Set(Object.values(known).map((x) => x.course));
    if (kind === 'class' && list.length && !list.some((s) => courses.has(s.enrollId))) {
      copy[part] = current;
      for (const key in copy.wait) if (key.startsWith(part + ':')) present(key);
      continue;
    }
    const over = (x) => (kind === 'exam' ? new Date(x.at) < now : term ? now >= term.end : false) || (x.date && x.date < iso(now));
    const { pairs, removed, added } = pair(kind, known, current, room);
    for (const [from, to] of pairs) {
      present(`${part}:${from}`);
      const old = known[from];
      const next = filled(current[to], old);
      const fields = differences(kind, old, next, room);
      if (fields.length && !(over(old) && over(next))) changes.push({ kind, what: 'changed', id: `${kind}:${from}`, from, to, course: next.course, name: next.name, old, next, fields });
      else {
        delete known[from];
        known[to] = next;
      }
    }
    for (const to of added) {
      const next = current[to];
      if (over(next)) known[to] = next;
      else changes.push({ kind, what: 'added', id: `${kind}:${to}`, to, course: next.course, name: next.name, next });
    }
    for (const from of removed) {
      const old = known[from];
      const key = `${part}:${from}`;
      if (!twice(key, at)) continue;
      if (over(old)) {
        delete known[from];
        present(key);
      } else changes.push({ kind, what: 'removed', id: `${kind}:${from}`, from, course: old.course, name: old.name, old });
    }
  }

  if (data.files) {
    copy.files ??= {};
    for (const { course, name, items, at = data.files.at } of data.files.list) {
      const key = 'files:' + course;
      const known = copy.files[course];
      if (items.length) present(key);
      if (!known) {
        if (items.length || twice(key, at)) copy.files[course] = items.map((m) => m.id);
        continue;
      }
      const fresh = items.filter((m) => m.id != null && !known.includes(m.id));
      if (fresh.length) changes.push({ kind: 'files', id: key, course, name, items: fresh.map((m) => ({ id: m.id, name: m.name })) });
    }
  }

  if (data.mail) {
    const { at, count } = data.mail;
    const was = copy.mail;
    if (count === 0) {
      if (was !== 0 && twice('mail', at)) copy.mail = 0;
    } else {
      // Back to the same number after one zero: a failed answer, not new mail.
      const read = 'mail' in copy.wait && count !== was;
      present('mail');
      if (was == null) copy.mail = count;
      else if (count > was || read) changes.push({ kind: 'mail', id: 'mail', count });
      else copy.mail = count;
    }
    if (copy.mail === 0) present('mail');
  }

  const waiting = Object.keys(copy.wait).some((k) => /^(exams|classes):/.test(k) && !changes.some((c) => c.what === 'removed' && k.endsWith(':' + c.from)));
  return { copy, changes, waiting };
}

// Marks exactly these changes as known. Anything not listed keeps its saved state.
export function accept(saved, changes) {
  const copy = structuredClone(saved ?? {});
  for (const c of changes) {
    if (c.kind === 'score') ((copy.scores ??= {})[c.course] ??= {})[c.comp] = c.mark;
    else if (c.kind === 'files') (copy.files ??= {})[c.course] = [...new Set([...(copy.files[c.course] ?? []), ...c.items.map((m) => m.id)])];
    else if (c.kind === 'mail') copy.mail = c.count;
    else {
      const part = c.kind === 'exam' ? 'exams' : 'classes';
      copy[part] ??= {};
      if (c.from != null) {
        delete copy[part][c.from];
        if (copy.wait) delete copy.wait[`${part}:${c.from}`];
      }
      if (c.to != null) copy[part][c.to] = c.next;
    }
  }
  return copy;
}

// Reminders due now and not given yet. They run on the saved copy, so one failed
// answer from the portal can't swallow them.
export function reminders(copy, given = {}, { now = new Date(), term = null } = {}) {
  const out = [];
  const at = now.getHours() * 60 + now.getMinutes();
  const slots = Object.entries(copy?.classes ?? {}).map(([id, s]) => ({ ...s, id }));
  for (const s of classesOn(slots, now, term))
    if (at >= s.start - REMIND_BEFORE && at < s.start) out.push({ kind: 'classSoon', id: `class:${s.id}:${iso(now)}:${s.start}`, course: s.course, name: s.name, next: s, left: s.start - at });
  for (const [id, e] of Object.entries(copy?.exams ?? {})) {
    const when = new Date(e.at);
    const from = addDays(dayStart(when), -1);
    from.setHours(EXAM_REMINDER_HOUR);
    if (now >= from && now < when) out.push({ kind: 'examSoon', id: `exam:${id}:${e.at}`, course: e.course, name: e.name, next: e, today: iso(now) === iso(when) });
  }
  return out.filter((r) => !given[r.id]);
}
