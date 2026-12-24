// npm run preview -- <folder>: writes a screenshot of every page.
import { mkdir } from 'node:fs/promises';
import { launch, open } from './harness.mjs';

const out = process.argv[2] ?? 'preview';
await mkdir(out, { recursive: true });
const P = { width: 390, height: 844 };
const T = { width: 834, height: 1100 };
const c = (course, name, type, day, start, end, room) => ({ course, name, type, day, date: null, start, end, room, remote: '' });
const known = { '1:known': { at: {}, wait: {}, scores: { 9001: { 90010: 20, 90011: null, 90012: null }, 9000: { 90000: null, 90002: 8 } }, files: { 9003: [1] },
  exams: { 2: { course: 9003, name: 'სტატისტიკა', type: 'დასკვნითი გამოცდა', at: '2027-01-12T10:00:00', room: 6, remote: '', seat: 12 } },
  classes: { 5: c(9003, 'სტატისტიკა', 'ლექცია', 2, 720, 830, 7), 7: c(9000, 'გეოგრაფიის საწყისები', 'ლაბორატორიული', 1, 630, 740, 3), 11: c(9004, 'ფილოსოფიის შესავალი', 'ლექცია', 5, 840, 950, 3), 10: c(9004, 'ფილოსოფიის შესავალი', 'პრაქტიკული', 5, 720, 830, 3) } }, '1:goals': { 9000: 71, 9002: 81, 9005: 91 } };
const goals = { '1:goals': known['1:goals'] };
const E = '/schedule?view=exams';
const alerts = { ...goals, '1:alerts': { on: true, mail: false } };
const seen = { '1:seen': { 9001: { 90010: 26, 90011: null, 90012: null }, 9000: { 90000: null, 90002: 8 } } };
const shots = [
  ['home', '/'], ['home-new', '/', { settings: seen }], ['home-m', '/', P], ['home-dark', '/', { dark: true }],
  ['week', '/schedule'], ['week-m', '/schedule', P], ['exams', '/schedule?view=exams'],
  ['scores', '/card'], ['scores-m', '/card', P], ['course', '/card?course=9001'], ['course-m', '/card?course=9001', P],
  ['program', '/program'], ['mail', '/mail'], ['mail-open', '/mail?box=in&m=700'], ['mail-m', '/mail', P],
  ['finance', '/finance'], ['services', '/notice'], ['profile', '/profile'], ['notices', '/?view=notices'],
  ['home-t', '/', T], ['week-t', '/schedule', T], ['course-t', '/card?course=9001', T], ['mail-t', '/mail', T], ['finance-t', '/finance', T],
  ['home-dusk', '/', { now: '2026-12-24T17:25:00' }], ['home-night', '/', { now: '2026-12-24T21:00:00', dark: true }], ['home-m-night', '/', { ...P, now: '2026-12-24T21:00:00' }],
  ['spring', '/profile', { now: '2027-04-20T07:40:00' }], ['autumn', '/finance', { now: '2026-10-20T15:00:00' }],
  ['home-violet', '/', { settings: { colour: 'violet' } }], ['week-orange', '/schedule', { settings: { colour: 'orange' } }], ['scores-graphite-m', '/card', { ...P, settings: { colour: 'graphite' } }], ['home-min', '/', { settings: { motion: 'minimal', colour: 'red' } }], ['home-teal-dark', '/', { dark: true, settings: { colour: 'teal' } }],
  ['menu', '/', { click: '.me' }], ['menu-m', '/', { ...P, click: '.me' }], ['notices-open', '/?view=notices', { click: '.archive summary' }], ['services-open', '/notice', { ...P, click: '.archive summary' }],
  ['changed', '/', { settings: known }], ['changed-m', '/', { ...P, settings: known }], ['changed-dark-en', '/', { dark: true, lang: 2, settings: { ...known, colour: 'teal' } }], ['changed-m-min', '/', { ...P, lang: 2, dark: true, settings: { ...known, motion: 'minimal', colour: 'pink' } }],
  ['season', E, { settings: goals }], ['season-m', E, { ...P, settings: goals }], ['season-dark-en', E, { dark: true, lang: 2, settings: { ...goals, colour: 'orange' } }], ['season-m-en', E, { ...P, lang: 2, settings: { ...goals, colour: 'graphite', motion: 'minimal' } }], ['season-t', E, { ...T, settings: goals }],
  ['alerts', '/', { click: '.me', alerts: 'granted', settings: alerts }], ['alerts-m', '/', { ...P, height: 1300, click: '.me', alerts: 'granted', settings: alerts }], ['alerts-blocked-m', '/', { ...P, dark: true, lang: 2, click: '.me', alerts: 'denied' }],
  ['home-en', '/', { lang: 2, faculty: 15 }], ['scores-dark', '/card', { dark: true, faculty: 12 }],
];
const F = { fresh: true };
const W = (step, more) => ({ ...F, settings: { intro: { step } }, ...more });
shots.push(
  ['w0', '/', W(0)], ['w0-m', '/', W(0, P)], ['w1', '/', W(1)], ['w1-m', '/', W(1, P)], ['w1-m-en-dark', '/', W(1, { ...P, lang: 2, dark: true })], ['w2-en', '/', W(2, { lang: 2, alerts: 'granted' })], ['w2-m', '/', W(2, P)], ['w3-en', '/', W(3, { lang: 2, now: '2026-12-24T21:00:00', dark: true })], ['w3-m', '/', W(3, P)],
  ['news', '/', { ...F, settings: { colour: 'teal' } }], ['news-m-en', '/', { ...P, ...F, lang: 2, dark: true, settings: { colour: 'violet' } }],
  ['thanks', '/', { click: ['.me', '.about-links button:last-child'] }], ['thanks-m-en', '/', { ...P, lang: 2, dark: true, click: ['.me', '.about-links button:last-child'] }],
  ['about-m', '/', { ...P, height: 1500, click: '.me' }], ['about-new-en', '/', { lang: 2, height: 1300, published: '9.0.0', click: '.me' }],
  ...[0, 1, 2, 3, 4, 5, 6].flatMap((n) => [['t' + n, '/', { view: true, click: ['.me', '.about-links button:nth-child(2)', ...Array(n).fill('.tour .btn.main')] }], [`t${n}-m`, '/', { ...P, lang: n % 2 ? 1 : 2, dark: n > 3, view: true, click: ['.me', '.about-links button:nth-child(2)', ...Array(n).fill('.tour .btn.main')] }]]),
);
shots.push(['fc', '/card', { click: '.forecast .segment button' }], ['fc-m', '/card', P], ['fc-dark-en', '/card', { dark: true, lang: 2, settings: { colour: 'violet', '1:gpaGoal': 2.75 } }], ['fc-m-dark', '/card', { ...P, dark: true, settings: { colour: 'orange' } }], ['fc-320', '/card', { width: 320, height: 640, lang: 2 }]);
const only = process.argv[3]?.split(',');
const browser = await launch();
const queue = shots.filter(([n]) => !only || only.includes(n));
let bad = 0;
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let job; (job = queue.shift()); ) {
      const [name, path, opts] = job;
      const { page, context, errors } = await open(browser, path, opts);
      await page.waitForSelector('#tp-root h1');
      for (const c of [opts?.click ?? []].flat()) await page.locator(c).first().click();
      await page.waitForTimeout(500);
      await page.clock.runFor(1500);
      await page.waitForTimeout(700);
      // Everything that has an end should have ended.
      await page.evaluate(() => Promise.race([Promise.allSettled(document.getAnimations().filter((a) => a.effect.getComputedTiming().iterations !== Infinity).map((a) => a.finished)), new Promise((ok) => setTimeout(ok, 4000))]));
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (errors.length || over > 0) {
        bad++;
        console.log(name, errors, over > 0 ? `overflows by ${over}px` : '');
      }
      await page.screenshot({ path: `${out}/${name}.png`, fullPage: !opts?.view, animations: 'disabled' });
      await context.close();
    }
  }),
);
await browser.close();
console.log(bad ? `${bad} with problems` : 'all pages clean');
