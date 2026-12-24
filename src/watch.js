// What the student has seen, and the background check behind alerts. Everything
// here reads from the portal. For mail it asks only for the unread count.
import { fetchedAt, load } from './api.js';
import { isClassic } from './boot.js';
import { accept, reminders, review } from './changes.js';
import { changeAlerts, reminderAlert } from './describe.js';
import { langId, t } from './i18n.js';
import { courses, deadlines, exams, place, rooms, term, timetable, unread } from './queries.js';
import { go } from './router.jsx';
import { currentUser, read, studentKey, write } from './store.js';

const CHECK_EVERY = 10 * 60e3;
const TICK = 30e3;

/* Seen by the student */

// Up to 2.1 only marks were remembered, under "seen".
export const readKnown = () => read(studentKey('known'), null) ?? { scores: read(studentKey('seen'), null) ?? {} };

export function saveKnown(copy) {
  if (JSON.stringify(copy) !== JSON.stringify(read(studentKey('known'), null))) write(studentKey('known'), copy);
}

// What was seen on the page doesn't need an alert any more.
export function markSeen(changes) {
  saveKnown(accept(readKnown(), changes));
  const told = read(studentKey('told'), null);
  if (told) write(studentKey('told'), accept(told, changes));
}

// Opening a course counts as having seen its scores. Returns the ones that were new.
export function seeCourse(course, at) {
  const { copy, changes } = review(readKnown(), { scores: { at, list: [course] } });
  saveKnown(copy);
  if (changes.length) markSeen(changes);
  return changes;
}

/* Alerts */

export const ALERTS = ['scores', 'mail', 'exams', 'classes', 'classSoon', 'examSoon'];
const DEFAULTS = { on: false, ...Object.fromEntries(ALERTS.map((k) => [k, true])) };
export const alertSettings = () => ({ ...DEFAULTS, ...read(studentKey('alerts'), {}) });

export const permission = () => ('Notification' in window && navigator.locks ? Notification.permission : 'unsupported');

export function setAlert(key, on) {
  if (key === 'on' && on) {
    // Start from today's state, so turning alerts on doesn't bring up old news.
    write(studentKey('told'), null);
    write(studentKey('checked'), 0);
  }
  write(studentKey('alerts'), { ...alertSettings(), [key]: on });
  if (on) lead?.();
}

// Asks the browser, then shows one alert so the student sees that it works.
export async function turnOn() {
  if (permission() === 'default') await Notification.requestPermission();
  if (permission() !== 'granted') return permission();
  try {
    show({ type: 'ready', title: t('alertsReady'), body: t('alertsReadyBody'), url: '/' }, 'ready');
  } catch {
    return 'unsupported'; // Chrome on Android has the setting but not the alerts
  }
  setAlert('on', true);
  return 'granted';
}

function show({ title, body, url }, tag) {
  const n = new Notification(title, { body, tag, icon: '/favicon.ico', lang: langId() === 1 ? 'ka' : 'en' });
  n.onclick = () => {
    n.close();
    // A classic page may hold a half-written form, so it stays as it is.
    if (isClassic()) return void window.open(url, '_blank', 'noopener');
    window.focus();
    go(url);
  };
}

const context = async () => {
  const [tree, list] = await Promise.all([load(rooms).catch(() => null), load(courses).catch(() => null)]);
  return { tree, nameOf: (id, name) => list?.find((c) => c.id === id)?.name ?? name };
};

async function check(now) {
  const key = studentKey('told');
  const get = (query) => load(query, true).then((list) => ({ at: fetchedAt(query), list })).catch(() => null);
  const [scores, slots, dates, mail, procs] = await Promise.all([get(courses), get(timetable), get(exams), get(unread), load(deadlines).catch(() => null)]);
  const ctx = await context();
  // Alerts may have been turned off, or the student changed, while this was loading.
  if (studentKey('told') !== key || !alertSettings().on) return;
  const saved = read(key, null);
  const period = term(procs);
  const { copy, changes } = review(saved, { scores, classes: slots, exams: dates, mail: mail && { at: mail.at, count: mail.list } }, { now, term: period, room: (id) => place(ctx.tree, id).text });
  // Saved before anything is shown: an alert may be lost if the tab closes here, but never repeats.
  write(key, { ...accept(copy, changes), term: period ?? copy.term });
  for (const a of changeAlerts(changes, alertSettings(), ctx)) show(a, `${a.type}:${+now}`);
}

async function remind(now) {
  const saved = read(studentKey('told'), null);
  const wanted = alertSettings();
  if (!saved || !wanted.on) return;
  const period = saved.term && { start: new Date(saved.term.start), end: new Date(saved.term.end) };
  const key = studentKey('reminded');
  const given = read(key, {});
  const due = reminders(saved, given, { now, term: period }).filter((r) => wanted[r.kind]);
  if (!due.length) return;
  const recent = Object.entries(given).filter(([, at]) => now - at < 3 * 864e5);
  write(key, { ...Object.fromEntries(recent), ...Object.fromEntries(due.map((r) => [r.id, +now])) });
  const ctx = await context();
  for (const r of due) show(reminderAlert(r, ctx), r.id);
}

let lead = null; // set only in the tab that does the checking
let busy = false;
async function tick() {
  if (!currentUser() || !alertSettings().on || permission() !== 'granted') return;
  const now = new Date();
  remind(now).catch(() => {});
  const checked = studentKey('checked');
  if (busy || Math.abs(now - read(checked, 0)) < CHECK_EVERY) return;
  busy = true;
  write(checked, +now);
  try {
    await check(now);
    await remind(new Date());
  } catch {
    // The next check tries again.
  } finally {
    busy = false;
  }
}

// One tab holds this lock for as long as it is open and does all the checking.
// When it closes, the browser hands the lock to another open tab.
export function startWatch() {
  if (!navigator.locks) return;
  navigator.locks
    .request('tsu-portal-alerts', () => {
      lead = tick;
      setInterval(tick, TICK);
      tick();
      return new Promise(() => {});
    })
    .catch(() => {});
}
