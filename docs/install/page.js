// The install page: one step at a time. The browser and the step are remembered,
// because every step opens another tab and people come back to this one.
const SCRIPT = 'https://raw.githubusercontent.com/HasHfr/TSU-Portal-Rework/main/dist/tsu-portal.user.js';
const BROWSERS = {
  chrome: { name: 'Chrome', store: 'https://chromewebstore.google.com/detail/violentmonkey/jinjaccalgkegednnccohejagnlnfdag', site: 'chromewebstore.google.com', add: 'Add to Chrome', confirm: 'Add extension', page: 'chrome://extensions/?id=jinjaccalgkegednnccohejagnlnfdag', steps: ['pick', 'ext', 'allow', 'script', 'open'] },
  edge: { name: 'Edge', store: 'https://microsoftedge.microsoft.com/addons/detail/violentmonkey/eeagobfjdenkkddmbclomhiblgggliao', site: 'microsoftedge.microsoft.com', add: 'Get', confirm: 'Add extension', page: 'edge://extensions/?id=eeagobfjdenkkddmbclomhiblgggliao', steps: ['pick', 'ext', 'allow', 'script', 'open'] },
  firefox: { name: 'Firefox', store: 'https://addons.mozilla.org/firefox/addon/violentmonkey/', site: 'addons.mozilla.org', add: 'Add to Firefox', confirm: 'Add', steps: ['pick', 'ext', 'script', 'open'] },
  android: { name: 'Android', store: 'https://play.google.com/store/apps/details?id=org.mozilla.firefox', site: 'play.google.com', steps: ['pick', 'app'] },
};
// [Georgian, English]
const T = {
  title: ['თსუ-ის პორტალი, ახალი დიზაინით', 'The TSU portal, redesigned'],
  brand: ['თსუ-ის პორტალი', 'TSU Portal Rework'],
  lang: ['English', 'ქართული'],
  pickText: ['ცხრილი, ქულები და გამოცდები ერთ ადგილას. უფასოა.', 'Your timetable, marks and exams in one place. Free.'],
  ask: ['რომელ ბრაუზერს იყენებ?', 'Which browser do you use?'],
  yours: ['შენი ბრაუზერი', 'Your browser'],
  phone: ['ტელეფონი', 'Phone'],
  iphone: ['iPhone-ზე ეს არ მუშაობს. გახსენი ეს გვერდი კომპიუტერში ან Android-ზე.', 'This doesn’t work on iPhone. Open this page on a computer or an Android phone.'],
  app: ['დააყენე Firefox', 'Install Firefox'],
  appText: ['Android-ზე ახალი პორტალი Firefox-ში მუშაობს. დააყენე და ეს გვერდი იქ გახსენი.', 'On Android the new portal works in Firefox. Install it, then open this page there.'],
  appDo: ['Firefox-ის გახსნა', 'Get Firefox'],
  ext: ['დააყენე Violentmonkey', 'Install Violentmonkey'],
  extText: ['ეს უფასო დანამატი ახალ დიზაინს ამუშავებს. დააჭირე {add}, შემდეგ დაადასტურე.', 'This free extension runs the new design. Press {add}, then confirm.'],
  extDo: ['დანამატის გახსნა', 'Open the extension'],
  allow: ['ჩართე ნებართვა', 'Turn on the permission'],
  allowText: ['დააკოპირე მისამართი, ჩასვი მისამართის ველში და ჩართე Allow User Scripts.', 'Copy the address, paste it into the address bar and turn on Allow User Scripts.'],
  allowDo: ['მისამართის კოპირება', 'Copy the address'],
  copied: ['დაკოპირდა', 'Copied'],
  script: ['დააყენე პორტალი', 'Install the portal'],
  scriptText: ['გაიხსნება Violentmonkey-ის გვერდი. დააჭირე Install.', 'A Violentmonkey page opens. Press Install.'],
  scriptDo: ['დაყენების გვერდი', 'Open the install page'],
  open: ['გახსენი პორტალი', 'Open the portal'],
  openText: ['შედი ისე, როგორც ყოველთვის. ენას და ფერს იქვე აირჩევ.', 'Sign in as usual. You choose your language and colour there.'],
  openDo: ['uni.tsu.ge', 'uni.tsu.ge'],
  next: ['შემდეგი', 'Next'],
  back: ['უკან', 'Back'],
  replay: ['თავიდან ნახვა', 'Play again'],
  r_pick: ['ბრაუზერი', 'Browser'], r_app: ['Firefox', 'Firefox'], r_ext: ['დანამატი', 'Extension'], r_allow: ['ნებართვა', 'Permission'], r_script: ['დაყენება', 'Install'], r_open: ['პორტალი', 'Portal'],
  route: ['ნაბიჯები', 'Steps'],
  today: ['დღეს', 'Today'], week: ['ცხრილი', 'Schedule'], scores: ['ქულები', 'Scores'],
  shot: ['ახალი პორტალი: {name}', 'The new portal: {name}'],
  welcomeShot: ['პირველი გვერდი: ფერისა და თემის არჩევა', 'The first page: choosing a colour and theme'],
  demo: ['ანიმაცია: სად უნდა დააჭირო', 'Animation showing where to press'],
  helpTitle: ['თუ რამე არ გამოვიდა', 'If something doesn’t work'],
  end: ['სტუდენტის პროექტია და უნივერსიტეტის ოფიციალური გვერდი არ არის. სურათებში მონაცემები გამოგონილია.', 'A student project, not an official university site. The data in the pictures is invented.'],
};
const HELP = [
  [['ისევ ძველი პორტალი ჩანს', 'I still see the old portal'], ['განაახლე პორტალის გვერდი. თუ არ შეიცვალა, შეამოწმე, რომ Allow User Scripts ჩართულია.', 'Reload the portal page. If nothing changes, check that Allow User Scripts is on.']],
  [['Install-ის ნაცვლად კოდი გაიხსნა', 'I see code instead of an Install button'], ['ამ ბრაუზერში Violentmonkey ჯერ არ არის დაყენებული ან ჩართული. დაბრუნდი დანამატის ნაბიჯზე.', 'Violentmonkey isn’t installed or turned on in this browser yet. Go back to the extension step.']],
  [['Allow User Scripts ვერ ვიპოვე', 'I can’t find Allow User Scripts'], ['ძველ Chrome-ში ის არ არის. გახსენი <code>chrome://extensions</code> და ზედა კუთხეში ჩართე Developer mode.', 'Older versions of Chrome don’t have it. Open <code>chrome://extensions</code> and turn on Developer mode in the top corner.']],
  [['პაროლს ხედავს?', 'Does it see my password?'], ['სკრიპტი პაროლს არ კითხულობს და არ ინახავს. შესვლის ფორმა ისევ უნივერსიტეტისაა. კოდი ღიაა <a href="https://github.com/HasHfr/TSU-Portal-Rework" target="_blank" rel="noopener">GitHub-ზე</a>.', 'The script doesn’t read or save it. The sign-in form is still the university’s own. The code is public on <a href="https://github.com/HasHfr/TSU-Portal-Rework" target="_blank" rel="noopener">GitHub</a>.']],
  [['როგორ დავაბრუნო ძველი პორტალი?', 'How do I go back to the old portal?'], ['პორტალის მენიუში აირჩიე „ძველი პორტალი“. სულ მოსაშორებლად სკრიპტი Violentmonkey-ში წაშალე.', 'Choose Classic portal in the portal’s menu. To remove the new design completely, delete the script in Violentmonkey.']],
];

const $ = (s) => document.querySelector(s);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const memory = {
  get() { try { return JSON.parse(localStorage.getItem('install')) ?? {}; } catch { return {}; } },
  set(v) { try { localStorage.setItem('install', JSON.stringify(v)); } catch { /* private mode: the page works without it */ } },
};
const ua = navigator.userAgent;
const iphone = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const mine = iphone ? null : /Firefox/.test(ua) ? 'firefox' : /Android/.test(ua) ? 'android' : /Edg\//.test(ua) ? 'edge' : /Chrome/.test(ua) ? 'chrome' : null;

const saved = memory.get();
const state = { lang: saved.lang === 1 ? 1 : 0, browser: Object.hasOwn(BROWSERS, saved.browser ?? '') ? saved.browser : null, step: 0, shot: 'today' };
const b = () => BROWSERS[state.browser ?? mine ?? 'chrome'] ?? BROWSERS.chrome;
const steps = () => b().steps;
if (state.browser) state.step = Math.min(Math.max(0, saved.step | 0), steps().length - 1);
const t = (k, v = {}) => Object.entries(v).reduce((s, [a, x]) => s.replaceAll(`{${a}}`, x), T[k][state.lang]);
const code = () => (state.lang ? 'en' : 'ka');
const keep = () => memory.set({ lang: state.lang, browser: state.browser, step: state.step });

const frame = (address, body, extra = '') => `<div class="window"><div class="top"><i></i><i></i><i></i><span>${address}</span>${extra}</div>${body}</div>`;
const demo = (address, body) => `<div role="img" aria-label="${t('demo')}">${frame(address, `<div class="demo">${body}<svg class="cursor" viewBox="0 0 24 24"><path d="M5 2l14 11-6.5 1 3.5 7-3 1.5-3.5-7L5 20Z" fill="#111" stroke="#fff" stroke-width="1.5"/></svg></div>`, '<u>VM</u>')}</div><div class="replay"><button type="button" data-replay>${t('replay')}</button></div>`;
const shot = (name, alt) => `<img src="install/${name}-${code()}.webp" width="1200" height="750" alt="${alt}"`;

const FIGURES = {
  pick: () => frame('uni.tsu.ge', `<div class="shots">${['today', 'week', 'scores'].map((s) => `${shot(s, t('shot', { name: t(s) }))} data-shot="${s}" class="${s === state.shot ? 'on' : ''}" ${s === state.shot ? '' : 'aria-hidden="true"'}>`).join('')}</div>`) + `<div class="tabs">${['today', 'week', 'scores'].map((s) => `<button type="button" data-show="${s}" aria-pressed="${s === state.shot}">${t(s)}</button>`).join('')}</div>`,
  app: () => demo(b().site, '<div class="item"><div class="mark">Fx</div><div>Firefox</div><span class="key" data-a>Install</span></div><div class="bars"><i></i><i></i><i></i></div>'),
  ext: () => demo(b().site, `<div class="item"><div class="mark">VM</div><div>Violentmonkey</div><span class="key" data-a>${b().add}</span></div><div class="bars"><i></i><i></i><i></i></div><div class="ask-box"><p>Add Violentmonkey?</p><div><span>Cancel</span><span class="key" data-b>${b().confirm}</span></div></div>`),
  allow: () => demo(`<span class="typed" style="all:unset">${b().page}</span>`, '<div class="item"><div class="mark">VM</div><div>Violentmonkey</div></div><div class="line"><span>On</span><span class="flip on"></span></div><div class="line want"><span>Allow User Scripts</span><span class="flip" data-b></span></div><div class="line"><span>Allow in Incognito</span><span class="flip"></span></div>'),
  script: () => demo('Violentmonkey', '<div class="item"><div class="mark">VM</div><div><small>Installing script</small><br>TSU Portal Rework</div></div><div class="keys"><span class="key" data-a>Install</span><span>Close</span><b class="done">Script installed.</b></div><div class="bars"><i></i><i></i><i></i></div>'),
  open: () => frame('uni.tsu.ge', `<div class="shots">${shot('welcome', t('welcomeShot'))} class="on"></div>`),
};
// What the cursor presses, and the state each press leads to.
const PLAY = { app: [['[data-a]', '']], ext: [['[data-a]', 's1'], ['[data-b]', 's2']], allow: [['', 's1'], ['[data-b]', 's2']], script: [['[data-a]', 's1']] };

function words() {
  const s = steps()[state.step];
  if (s === 'pick') {
    // Extensions don't work in Chrome on a phone, so it isn't offered there.
    const order = mine === 'android' ? ['android', 'firefox'] : ['chrome', 'edge', 'firefox', 'android'];
    return `<h1 tabindex="-1">${t('title')}</h1><p>${t('pickText')}</p>${iphone ? `<p class="ask">${t('iphone')}</p>` : ''}<p class="ask" id="ask">${t('ask')}</p>
      <div class="pick" role="group" aria-labelledby="ask">${order.map((k) => `<button type="button" class="btn ${k === mine ? 'lamp' : ''}" data-browser="${k}">${BROWSERS[k].name}${k === mine && k !== 'android' ? `<small>${t('yours')}</small>` : k === 'android' ? `<small>${t('phone')}</small>` : ''}</button>`).join('')}</div>`;
  }
  const link = { app: b().store, ext: b().store, script: SCRIPT, open: 'https://uni.tsu.ge/' }[s];
  const last = state.step === steps().length - 1;
  return `<h1 tabindex="-1">${t(s)}</h1><p>${t(s + 'Text', { add: b().add })}</p>
    ${s === 'allow' ? `<code class="address">${b().page}</code>` : ''}
    <div class="do">${link ? `<a class="btn lamp" data-main href="${link}" target="_blank" rel="noopener">${t(s + 'Do')}</a>` : `<button type="button" class="btn lamp" data-main data-copy>${t(s + 'Do')}</button>`}
    ${last ? '' : `<button type="button" class="btn" data-next>${t('next')}</button>`}</div>`;
}

let run = 0;
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
// Shows where to press, once. "Play again" repeats it.
async function play() {
  const id = ++run;
  const list = PLAY[steps()[state.step]];
  const win = $('#figure .window');
  if (!list || !win) return;
  const cursor = win.querySelector('.cursor');
  const area = win.querySelector('.demo');
  win.classList.remove('s1', 's2');
  let at = { x: area.clientWidth * 0.6, y: area.clientHeight - 56 };
  const place = (p) => `translate(${p.x}px, ${p.y}px)`;
  cursor.style.transform = place(at);
  const quick = calm.matches;
  if (!quick) await wait(900);
  for (const [target, becomes] of list) {
    if (id !== run) return;
    const el = target && win.querySelector(target);
    if (el) {
      const [r, o] = [el.getBoundingClientRect(), area.getBoundingClientRect()];
      const to = { x: r.left - o.left + r.width * 0.6, y: r.top - o.top + r.height * 0.55 };
      if (!quick) await cursor.animate([{ transform: place(at) }, { transform: place(to) }], { duration: 800, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' }).finished.catch(() => {});
      if (id !== run) return;
      cursor.style.transform = place((at = to));
      if (!quick) {
        await wait(150);
        el.classList.add('hit');
        await wait(170);
        el.classList.remove('hit');
      }
    }
    if (becomes && !(quick && becomes === 's2' && steps()[state.step] === 'ext')) win.classList.add(becomes);
    if (!quick) await wait(900);
  }
}

function route() {
  const list = steps();
  const p = list.length > 1 ? state.step / (list.length - 1) : 0;
  const el = $('#route');
  el.setAttribute('aria-label', t('route'));
  const html = list.map((s, i) => `<li class="${i < state.step ? 'past' : ''}"><button type="button" data-go="${i}" ${i === state.step ? 'aria-current="step"' : ''} ${state.browser || i === 0 ? '' : 'disabled'}>${t('r_' + s)}</button></li>`).join('');
  // The line and the sun stay in the page, so they move instead of jumping.
  if (!el.firstChild) el.innerHTML = '<ol></ol><div class="track" aria-hidden="true"><i></i><div class="sun"></div></div>';
  el.querySelector('ol').innerHTML = html;
  el.querySelector('.track').style.cssText = `--n:${list.length};--p:${p}`;
  $('.scene').style.setProperty('--day', p);
}

function draw() {
  document.documentElement.lang = code();
  document.title = t('title');
  $('[data-t="brand"]').textContent = t('brand');
  $('#lang').textContent = t('lang');
  $('#lang').lang = state.lang ? 'ka' : 'en';
  $('#words').innerHTML = words();
  $('#figure').innerHTML = FIGURES[steps()[state.step]]();
  route();
  play();
}
function help() {
  $('#help').innerHTML = `<h2>${t('helpTitle')}</h2>${HELP.map(([q, a]) => `<details><summary>${q[state.lang]}</summary><p>${a[state.lang]}</p></details>`).join('')}<p class="end">${t('end')}</p>`;
}

let moving = 0;
async function go(step) {
  const from = state.step;
  state.step = Math.min(Math.max(0, step), steps().length - 1);
  keep();
  const id = ++moving;
  const side = state.step < from ? -1 : 1;
  const parts = [$('#words'), $('#figure')];
  route(); // the sun leaves first
  if (!calm.matches) await Promise.all(parts.map((el) => el.animate([{ opacity: 1 }, { opacity: 0, transform: `translateX(${-24 * side}px)` }], { duration: 150, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {})));
  if (id !== moving) return;
  draw();
  parts.forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
  if (!calm.matches) parts.forEach((el, i) => el.animate([{ opacity: 0, transform: `translateX(${32 * side}px)` }, { opacity: 1, transform: 'none' }], { duration: 480, delay: i * 60, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' }));
  $('h1').focus({ preventScroll: true });
  if (scrollY > 0) scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' });
}
// After the main button is used, the next one takes over the bright colour.
function used() {
  $('[data-main]')?.classList.remove('lamp');
  $('[data-next]')?.classList.add('lamp');
}

addEventListener('click', async (e) => {
  const el = e.target.closest('button, a');
  if (!el) return;
  const d = el.dataset;
  if (el.id === 'lang') {
    state.lang = 1 - state.lang;
    keep();
    draw();
    help();
  } else if (d.browser) {
    state.browser = d.browser;
    go(1);
  } else if (d.go) {
    if (Number(d.go) !== state.step) go(Number(d.go));
  } else if ('next' in d) go(state.step + 1);
  else if ('replay' in d) play();
  else if (d.show) {
    state.shot = d.show;
    document.querySelectorAll('[data-shot]').forEach((i) => {
      i.classList.toggle('on', i.dataset.shot === d.show);
      i.dataset.shot === d.show ? i.removeAttribute('aria-hidden') : i.setAttribute('aria-hidden', 'true');
    });
    document.querySelectorAll('[data-show]').forEach((x) => x.setAttribute('aria-pressed', x === el));
  } else if ('copy' in d) {
    try {
      await navigator.clipboard.writeText(b().page);
      el.textContent = t('copied');
      used();
    } catch {
      getSelection().selectAllChildren($('.address')); // ready for Ctrl C
    }
  } else if ('main' in d) used();
});
draw();
help();
