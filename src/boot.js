// Runs at document-start. Decides who owns the page: us, or the classic portal.
import { currentUser } from './store.js';

export const CLASSIC = 'tp-classic';
export const isClassic = () => sessionStorage.getItem(CLASSIC) === '1';

export function openClassic(path) {
  sessionStorage.setItem(CLASSIC, '1');
  location.assign(path);
}
export function leaveClassic() {
  sessionStorage.removeItem(CLASSIC);
  location.assign('/');
}

const root = () =>
  new Promise((ok) => {
    if (document.documentElement) return ok(document.documentElement);
    const mo = new MutationObserver(() => {
      if (document.documentElement) {
        mo.disconnect();
        ok(document.documentElement);
      }
    });
    mo.observe(document, { childList: true });
  });
const body = () =>
  new Promise((ok) => {
    if (document.body) return ok(document.body);
    const mo = new MutationObserver(() => {
      if (document.body) {
        mo.disconnect();
        ok(document.body);
      }
    });
    mo.observe(document, { childList: true, subtree: true });
  });

const addStyle = (parent, css) => {
  const s = document.createElement('style');
  s.dataset.tp = '';
  s.textContent = css;
  parent.append(s);
  return s;
};

// Stops the Angular app before its scripts run and leaves an empty page for ours.
async function takeOver(css) {
  const html = await root();
  try {
    window.stop();
  } catch {
    // Not critical: the observer below removes anything that still arrives.
  }
  const head = document.createElement('head');
  const page = document.createElement('body');
  html.replaceChildren(head, page);
  html.className = 'tp';
  head.innerHTML =
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">' +
    '<link rel="icon" type="image/x-icon" href="/favicon.ico"><title>TSU</title>';
  addStyle(head, css);
  const mount = document.createElement('div');
  mount.id = 'tp-root';
  page.append(mount);
  new MutationObserver((records) => {
    for (const r of records)
      for (const n of r.addedNodes)
        if (n.nodeType === 1 && n !== head && n !== page && !n.closest('#tp-root') && !('tp' in n.dataset) && /^(APP-ROOT|SCRIPT|LINK|HEAD|BODY)$/.test(n.tagName) && !(n.tagName === 'LINK' && n.rel === 'icon')) n.remove();
  }).observe(html, { childList: true, subtree: true });
  return mount;
}

// The sign-in form stays the portal's own, so passwords never pass through this
// script. It only gets new styles.
async function styleLogin(css, look) {
  const html = await root();
  look();
  html.classList.add('tp-login');
  addStyle(html, css);
  const started = !!currentUser();
  const timer = setInterval(() => {
    const signedIn = !!currentUser() && location.pathname !== '/login';
    if (signedIn && !started) {
      clearInterval(timer);
      location.reload();
    }
  }, 120);
}

async function classicButton(label, look) {
  const html = await root();
  look();
  addStyle(html, `#tp-return{position:fixed;left:16px;bottom:16px;z-index:99999;min-height:44px;padding:0 18px;border:0;border-radius:10px;
    background:oklch(.43 calc(.12*var(--tc)) var(--td));color:#fff;font:600 14px/1.2 sans-serif;box-shadow:0 6px 20px rgb(10 18 48/.35);cursor:pointer}
    #tp-return:focus-visible{outline:3px solid #f5b83d;outline-offset:2px}@media print{#tp-return{display:none}}`);
  const el = document.createElement('button');
  el.id = 'tp-return';
  el.type = 'button';
  el.textContent = label;
  el.addEventListener('click', leaveClassic);
  (await body()).append(el);
}

export async function boot({ css, loginCss, returnLabel, look, watch, mount }) {
  // Public page for employers and offices: leave it alone.
  if (/^\/checkIfDocumentIsValid/i.test(location.pathname)) return;
  if (!currentUser()) return styleLogin(loginCss, look);
  if (isClassic()) {
    watch(); // alerts work from any signed-in tab, the classic portal included
    return classicButton(returnLabel(), look);
  }
  if (location.pathname === '/login') history.replaceState(null, '', '/');
  mount(await takeOver(css));
  watch(); // after takeOver, which stops every request in progress
}
