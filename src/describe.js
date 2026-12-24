// Puts a change into words, for the panel on Today and for alerts.
import { clock, iso } from './domain.js';
import { dayName, fmtDate, fmtIn, fmtNum, t } from './i18n.js';
import { place } from './queries.js';

const mins = (d) => d.getHours() * 60 + d.getMinutes();
const day = (s) => (s.date ? fmtDate(new Date(s.date + 'T00:00')) : dayName(s.day));
const span = (s) => `${clock(s.start)} – ${clock(s.end)}`;
const examTime = (e) => {
  const at = new Date(e.at);
  return `${fmtDate(at)}, ${clock(mins(at))}`;
};
export const spot = (tree, x) => {
  if (x.remote) return x.remote;
  const p = place(tree, x.room);
  return [p.short, p.sector && t('sector', { n: p.sector })].filter(Boolean).join(', ');
};

const timeText = {
  class: (next, old) => ({ now: `${day(next)}, ${span(next)}`, was: old && (day(old) === day(next) ? span(old) : `${day(old)}, ${span(old)}`) }),
  exam: (next, old) => ({ now: examTime(next), was: old && (iso(new Date(old.at)) === iso(new Date(next.at)) ? clock(mins(new Date(old.at))) : examTime(old)) }),
};

// "Room 209, was 305". The building is named only when it changed too.
function roomText(tree, next, old) {
  const a = next.remote ? {} : place(tree, next.room);
  const b = old.remote ? {} : place(tree, old.room);
  const moved = a.building !== b.building;
  const join = (list) => list.filter(Boolean).join(', ');
  const sector = (p) => p.sector && t('sector', { n: p.sector });
  return {
    now: next.remote || join([moved && a.building, /^\d/.test(a.room ?? '') ? t('room', { n: a.room }) : a.room, sector(a)]) || t('roomChanged'),
    was: old.remote || join([moved && b.building, b.room, sector(b)]) || null,
  };
}

export const changeHref = (c) => (c.kind === 'exam' ? '/schedule?view=exams' : c.kind === 'class' ? '/schedule' : c.kind === 'mail' ? '/mail' : '/card?course=' + c.course);

// parts: what is new, each with its old value. note: enough to recognise the class or exam.
export function describe(c, tree) {
  if (c.kind === 'score') return { parts: [{ now: c.part, was: c.was == null ? null : fmtNum(c.was) }], note: '' };
  if (c.kind === 'files') return { parts: [{ now: c.items.length === 1 ? t('newFile') : t('newFiles', { n: c.items.length }) }], note: c.items.map((m) => m.name).filter(Boolean).slice(0, 3).join(', ') };
  const x = c.next ?? c.old;
  const time = timeText[c.kind](x).now;
  if (c.what !== 'changed') return { parts: [{ now: t(c.kind + (c.what === 'added' ? 'Added' : 'Removed')) }], note: [x.type, time, spot(tree, x)].filter(Boolean).join(', '), time };
  const parts = c.fields.map((f) => (f === 'time' ? timeText[c.kind](c.next, c.old) : f === 'room' ? roomText(tree, c.next, c.old) : { now: t('seat', { n: c.next.seat }), was: c.old.seat }));
  const same = c.fields.includes('time') ? '' : time;
  return { parts, note: [x.type, same].filter(Boolean).join(', '), time: same };
}

export const partText = (p) => (p.was == null ? p.now : `${p.now}, ${t('was', { n: p.was })}`);

const LINES = 4;
const lines = (list) => (list.length > LINES ? [...list.slice(0, LINES - 1), t('andMore', { n: list.length - LINES + 1 })] : list).join('\n');

// At most one alert per type for each check. nameOf gives the course name in the chosen language.
export function changeAlerts(changes, wanted, { tree, nameOf = (id, name) => name } = {}) {
  const out = [];
  const of = (kind) => changes.filter((c) => c.kind === kind);
  const add = (type, list, title, body, url) => wanted[type] && list.length && out.push({ type, title, body, url });
  const scores = of('score');
  const courses = [...new Set(scores.map((c) => c.course))];
  // The course, never the mark: other people may see the screen.
  add('scores', scores, t('newScores'), lines(courses.map((id) => nameOf(id, scores.find((c) => c.course === id).name))), courses.length === 1 ? changeHref(scores[0]) : '/card');
  for (const [type, kind] of [['exams', 'exam'], ['classes', 'class']]) {
    const text = (c) => {
      const d = describe(c, tree);
      return `${nameOf(c.course, c.name)}${d.time ? `, ${d.time}` : ''}: ${d.parts.map(partText).join('; ')}`;
    };
    add(type, of(kind), t('alert_' + type), lines(of(kind).map(text)), of(kind).length && changeHref(of(kind)[0]));
  }
  const [mail] = of('mail');
  if (mail) add('mail', [mail], t('alert_mail'), mail.count === 1 ? t('alertUnread1') : t('alertUnread', { n: mail.count }), '/mail');
  return out;
}

export function reminderAlert(r, { tree, nameOf = (id, name) => name } = {}) {
  const name = nameOf(r.course, r.name);
  if (r.kind === 'classSoon') return { type: 'classSoon', title: t('alertClassSoon', { name, when: fmtIn(r.left) }), body: [clock(r.next.start), r.next.type, spot(tree, r.next)].filter(Boolean).join(', '), url: '/schedule' };
  return { type: 'examSoon', title: t(r.today ? 'alertExamToday' : 'alertExamTomorrow', { name }), body: [clock(mins(new Date(r.next.at))), spot(tree, r.next), r.next.seat && t('seat', { n: r.next.seat })].filter(Boolean).join(', '), url: '/schedule?view=exams' };
}
