// Opens the built script over an imitation of the portal. Nothing here reaches uni.tsu.ge.
import { chromium } from 'playwright-core';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { existsSync } from 'node:fs';
import { api, user } from './fixtures.mjs';

const candidates = [process.env.CHROME, `${homedir()}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`, '/usr/bin/google-chrome-stable', '/usr/bin/chromium'];
const script = await readFile(new URL('../dist/tsu-portal.user.js', import.meta.url), 'utf8');
export const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const SHELL = `<!doctype html><html lang="en"><head><base href="/"><title>old</title></head><body><app-root>Loading...</app-root>
<script>window.inlineRan = 1</script><script src="main.js" type="module"></script></body></html>`;
const OLD_APP = `window.oldAppRan = 1; document.querySelector('app-root').innerHTML = '<p>OLD PORTAL</p>';`;

export const launch = () => chromium.launch({ executablePath: candidates.find((p) => p && existsSync(p)), headless: true });

export async function open(browser, path, { width = 1280, height = 900, now = '2026-12-24T11:40:00', signedIn = true, dark = false, lang = 1, faculty = 14, classic = false, settings = {}, override = {}, late = false, calm = false, alerts = null, fresh = false, published = version } = {}) {
  // Most tests are about a student who has already seen the welcome screen and this version's news.
  if (!fresh) settings = { intro: { seen: version }, ...settings };
  const context = await browser.newContext({ viewport: { width, height }, timezoneId: 'Asia/Tbilisi', colorScheme: dark ? 'dark' : 'light', reducedMotion: calm ? 'reduce' : 'no-preference', hasTouch: width < 600 });
  context.setDefaultTimeout(8000);
  const calls = [];
  const errors = [];
  context.on('page', (p) => {
    p.on('pageerror', (e) => errors.push(String(e)));
    p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
  });
  const page = await context.newPage();
  await page.clock.install({ time: new Date(now + '+04:00') });
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === 'data:' || url.protocol === 'blob:') return route.continue();
    if (url.host === 'raw.githubusercontent.com') {
      calls.push('version check');
      return published ? route.fulfill({ json: { version: published }, headers: { 'access-control-allow-origin': '*' } }) : route.abort();
    }
    if (url.pathname.startsWith('/api/')) {
      const name = url.pathname.slice(5);
      calls.push(name);
      const fn = override[name] ?? api[name];
      if (!fn) return route.fulfill({ status: 404, body: '' });
      const body = fn(route.request().postDataJSON());
      if (body?.status && body.fail) return route.fulfill({ status: body.status, body: '' });
      if (body?.bytes) return route.fulfill({ headers: { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename=x' }, body: Buffer.from(body.bytes) });
      return body === null ? route.fulfill({ status: 204 }) : route.fulfill({ json: body });
    }
    if (url.pathname === '/main.js') return route.fulfill({ contentType: 'text/javascript', body: OLD_APP });
    if (/\.\w+$/.test(url.pathname)) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ contentType: 'text/html', body: SHELL });
  });
  await context.addInitScript(
    ({ user, signedIn, lang, faculty, classic, settings, alerts }) => {
      if (window !== top || !location.protocol.startsWith('http')) return;
      // A second tab shares localStorage with the first and must not reset it.
      if (signedIn && !sessionStorage.tpInit && !localStorage.getItem('currentUser')) {
        user.student.facultyId = faculty;
        localStorage.setItem('currentUser', JSON.stringify(user));
        localStorage.setItem('language', String(lang));
        for (const k in settings) localStorage.setItem('gm:' + k, JSON.stringify(settings[k]));
        if (classic) sessionStorage.setItem('tp-classic', '1');
      }
      sessionStorage.tpInit = 1;
      if (alerts) {
        // Stands in for the browser's notifications and records them where every tab can see them.
        window.Notification = class {
          static permission = localStorage.getItem('note:allowed') ?? alerts.split(' ')[0];
          static async requestPermission() {
            localStorage.setItem('note:allowed', (Notification.permission = alerts.split(' ')[1]));
            return Notification.permission;
          }
          constructor(title, { body, tag }) {
            localStorage.setItem('note:list', JSON.stringify([...JSON.parse(localStorage.getItem('note:list') ?? '[]'), { title, body, tag }]));
            window.lastNote = this;
          }
          close() {}
        };
      }
      // Violentmonkey's storage is separate, so wiping localStorage must not touch it.
      Storage.prototype.clear = function () {
        for (const k of Object.keys(this)) if (!k.startsWith('gm:')) this.removeItem(k);
      };
      window.GM_getValue = (k, d) => localStorage.getItem('gm:' + k) ?? d;
      window.GM_setValue = (k, v) => localStorage.setItem('gm:' + k, v);
    },
    { user: structuredClone(user), signedIn, lang, faculty, classic, settings, alerts },
  );
  if (!late) await context.addInitScript({ content: `if (location.protocol.startsWith('http')) {${script}}` });
  await page.goto('https://uni.tsu.ge' + path, { waitUntil: 'commit' });
  if (late) {
    await page.waitForFunction('window.oldAppRan');
    await page.evaluate(script);
  }
  const another = async (to) => {
    const p = await context.newPage();
    await p.goto('https://uni.tsu.ge' + to, { waitUntil: 'commit' });
    return p;
  };
  const notes = (p = page) => p.evaluate(() => JSON.parse(localStorage.getItem('note:list') ?? '[]'));
  return { page, context, calls, errors, another, notes };
}
