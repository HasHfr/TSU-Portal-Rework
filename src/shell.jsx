import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { CalendarDays, GraduationCap, House, Mail, Menu, Search, Target } from 'lucide-preact';
import { A, go, useRoute } from './router.jsx';
import { currentUser, read, write } from './store.js';
import { langId, t } from './i18n.js';
import { signOut, switchLanguage, useQuery } from './api.js';
import { courses, imageUrl, programme, unread } from './queries.js';
import { Classic, Dialog, Unreadable } from './ui.jsx';
import { Segment, transition } from './motion.jsx';
import { Alerts } from './alerts.jsx';
import { COLOURS, facultyColour, hexOf, setLook, useLook } from './look.js';

const NAV = [
  ['/', 'today', House],
  ['/schedule', 'schedule', CalendarDays],
  ['/card', 'scores', Target],
  ['/program', 'program', GraduationCap],
  ['/mail', 'mail', Mail],
  ['/finance', 'finance'],
];
const REST = [
  ['/?view=notices', 'notices'],
  ['/notice', 'services'],
  ['/profile', 'profile'],
];
const TABS = [NAV[0], NAV[1], NAV[2], NAV[4]];

export function applyTheme(mode = read('theme', 'auto')) {
  if (mode === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = mode;
}

const isOn = (route, href) => (href === '/' ? route.path === '/' && !route.query.view : href === '/?view=notices' ? route.query.view === 'notices' : route.path === href);

// Reveals a new look in a circle from where it was picked.
function reveal(e, update) {
  const box = e.currentTarget.getBoundingClientRect();
  const root = document.documentElement.style;
  root.setProperty('--at-x', (e.clientX || box.left + box.width / 2) + 'px');
  root.setProperty('--at-y', (e.clientY || box.top + box.height / 2) + 'px');
  transition(update, 'theme');
}

function Colours() {
  const { colour } = useLook();
  const own = !COLOURS[colour] && colour !== 'faculty';
  const name = own ? t('colourOwn') : t('colour_' + colour);
  return (
    <fieldset>
      <legend>
        {t('colour')}: {name}
      </legend>
      <div class="colours">
        {['faculty', ...Object.keys(COLOURS)].map((id) => (
          <button
            key={id}
            type="button"
            aria-label={t('colour_' + id)}
            title={t('colour_' + id)}
            aria-pressed={colour === id}
            style={{ '--dot': id === 'faculty' ? facultyColour() : COLOURS[id] }}
            onClick={(e) => reveal(e, () => setLook('colour', id))}
          />
        ))}
        <label class={own ? 'own on' : 'own'} style={own ? { '--dot': colour } : undefined} title={t('colourOwn')}>
          <input type="color" aria-label={t('colourOwn')} value={hexOf(colour)} onInput={(e) => setLook('colour', e.currentTarget.value)} />
        </label>
      </div>
    </fieldset>
  );
}

function Settings() {
  const { motion } = useLook();
  const [theme, setTheme] = useState(read('theme', 'auto'));
  const [failed, setFailed] = useState(null);
  const lang = langId();
  return (
    <div class="settings">
      <Colours />
      <fieldset>
        <legend>{t('language')}</legend>
        <Segment
          label={t('language')}
          value={lang}
          options={[[1, 'ქართული', { lang: 'ka' }], [2, 'English', { lang: 'en' }]]}
          onChange={(id) => switchLanguage(id).catch((e) => setFailed(e.message))}
        />
      </fieldset>
      <fieldset>
        <legend>{t('theme')}</legend>
        <Segment
          label={t('theme')}
          value={theme}
          options={[['auto', t('themeAuto')], ['light', t('themeLight')], ['dark', t('themeDark')]]}
          onChange={(id, e) => {
            write('theme', id);
            reveal(e, () => {
              setTheme(id);
              applyTheme(id);
            });
          }}
        />
      </fieldset>
      <fieldset>
        <legend>{t('motion')}</legend>
        <Segment label={t('motion')} value={motion} options={[['lively', t('motionLively')], ['minimal', t('motionMinimal')]]} onChange={(id) => setLook('motion', id)} />
        <small>{t('motionHint')}</small>
      </fieldset>
      {failed && <p role="alert">{t(failed === 'offline' ? 'errOffline' : 'errServer')}</p>}
    </div>
  );
}

function MenuDialog({ onClose, route }) {
  const user = currentUser();
  const links = [...NAV, ...REST];
  return (
    <Dialog onClose={onClose} label={t('menu')} class="sheet">
      <div class="who">
        <Photo />
        <strong>
          {user.firstName} {user.lastName}
        </strong>
      </div>
      <ul class="menu">
        {links.map(([href, key]) => (
          <li key={href} class={NAV.some((n) => n[0] === href) ? 'in-nav' : ''}>
            <A href={href} onClick={onClose} aria-current={isOn(route, href) ? 'page' : undefined}>
              {t(key)}
            </A>
          </li>
        ))}
      </ul>
      <Alerts />
      <Settings />
      <div class="menu-end">
        <Classic path="/">{t('classic')}</Classic>
        <button type="button" class="btn" onClick={signOut}>
          {t('signOut')}
        </button>
      </div>
    </Dialog>
  );
}

function Photo() {
  const user = currentUser();
  const [bad, setBad] = useState(false);
  const id = user?.student?.profileImageFileStream;
  return id && !bad ? (
    <img class="photo" src={imageUrl(id)} alt="" onError={() => setBad(true)} />
  ) : (
    <span class="photo" aria-hidden="true">
      {(user?.firstName ?? '').slice(0, 1)}
    </span>
  );
}

function Palette({ onClose }) {
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);
  const mine = useQuery(courses).data;
  const prog = useQuery(programme(true)).data;
  const hits = useMemo(() => {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    const ok = (s) => words.every((w) => s.toLowerCase().includes(w));
    const out = [];
    (mine ?? []).filter((c) => ok(c.name + ' ' + c.lecturers.join(' '))).slice(0, 6).forEach((c) => out.push({ group: 'courses', name: c.name, href: '/card?course=' + c.id }));
    [...NAV, ...REST].filter(([, key]) => ok(t(key))).forEach(([href, key]) => out.push({ group: 'pages', name: t(key), href }));
    if (words.length) {
      const subjects = [];
      const walk = (list) => list.forEach((n) => (n.subject ? ok(n.name) && subjects.push(n) : walk(n.children)));
      walk(prog?.modules ?? []);
      subjects.slice(0, 8).forEach((s) => out.push({ group: 'inProgram', name: s.name, href: '/program?q=' + encodeURIComponent(s.name) }));
    }
    return out;
  }, [text, mine, prog]);
  const open = (h) => {
    onClose();
    go(h.href);
  };
  useEffect(() => document.getElementById('hit-' + at)?.scrollIntoView({ block: 'nearest' }), [at]);
  return (
    <Dialog onClose={onClose} label={t('search')} class="palette">
      <input
        type="search"
        autofocus
        role="combobox"
        aria-expanded="true"
        aria-controls="hits"
        aria-activedescendant={hits[at] ? 'hit-' + at : undefined}
        aria-label={t('search')}
        placeholder={t('searchHint')}
        value={text}
        onInput={(e) => {
          setText(e.currentTarget.value);
          setAt(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (hits.length) setAt((at + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length);
          } else if (e.key === 'Enter' && hits[at]) open(hits[at]);
        }}
      />
      <ul id="hits" role="listbox" aria-label={t('search')}>
        {hits.map((h, i) => (
          <li key={h.group + h.href} id={'hit-' + i} role="option" aria-selected={i === at} onMouseMove={() => setAt(i)} onClick={() => open(h)}>
            <span>{h.name}</span>
            <small>{t(h.group)}</small>
          </li>
        ))}
      </ul>
      {!hits.length && <p class="empty">{t('noMatches')}</p>}
    </Dialog>
  );
}

// Pages already seen in this visit skip their long opening animation.
const visited = new Set();

// relies: queries the page uses without showing their failures itself.
export function Shell({ title, lede, band, tools, children, cover, relies = [] }) {
  const route = useRoute();
  const [open, setOpen] = useState(null);
  const count = useQuery(unread).data ?? 0;
  const h1 = useRef();
  const first = useRef(true);
  const hero = useRef();
  const [opening] = useState(() => !visited.has(location.pathname + (route.query.course ?? '')));
  useEffect(() => void visited.add(location.pathname + (route.query.course ?? '')), []);
  // The sky sits behind the page and needs to know how far down to reach.
  useLayoutEffect(() => {
    const fit = () => document.documentElement.style.setProperty('--hero-h', hero.current.offsetHeight + 'px');
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(hero.current);
    return () => ro.disconnect();
  }, []);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const on = () => setStuck(scrollY > 20);
    on();
    addEventListener('scroll', on, { passive: true });
    return () => removeEventListener('scroll', on);
  }, []);
  useEffect(() => {
    document.title = `${count ? `(${count}) ` : ''}${title} | TSU`;
  }, [title, count]);
  useEffect(() => {
    if (first.current && !window.tpMoved) window.tpMoved = true;
    else h1.current?.focus({ preventScroll: true });
    first.current = false;
  }, [route.path, route.query.course, route.query.view]);
  useEffect(() => {
    const onKey = (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing)) {
        e.preventDefault();
        setOpen('search');
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
  const badge = count > 0 && <em class="badge">{count > 99 ? '99+' : count}</em>;

  return (
    <>
      <a class="skip" href="#content" onClick={(e) => { e.preventDefault(); document.getElementById('content').focus(); }}>
        {t('skip')}
      </a>
      <div class={'topbar' + (stuck ? ' stuck' : '')}>
        <div class="bar">
          <A href="/" class="logo" aria-label={t('today')}>
            <img src="/Logo_ge.png" alt="" width="40" height="40" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
          </A>
          <nav class="top" aria-label={t('menu')}>
            {NAV.map(([href, key]) => (
              <A key={href} href={href} aria-current={isOn(route, href) ? 'page' : undefined}>
                {t(key)}
                {key === 'mail' && badge}
              </A>
            ))}
          </nav>
          <button type="button" class="icon" aria-label={t('search')} title={t('search') + ' (Ctrl K)'} onClick={() => setOpen('search')}>
            <Search size={20} aria-hidden="true" />
          </button>
          <button type="button" class="me" aria-label={t('menu')} onClick={() => setOpen('menu')}>
            <Photo />
          </button>
        </div>
      </div>
      <header class={'hero' + (cover ? ' covered hue' : '')} ref={hero} style={cover && { '--h': cover.hue, '--vt': cover.vt }}>
        <div class="hero-in">
          <h1 ref={h1} tabIndex={-1}>
            {title}
          </h1>
          {lede && <p class="lede">{lede}</p>}
          {tools && <div class="tools">{tools}</div>}
          {band}
        </div>
      </header>
      <main id="content" tabIndex={-1} class={opening ? 'first' : ''}>
        <Unreadable of={relies} />
        {children}
      </main>
      <nav class="tabs" aria-label={t('menu')}>
        {TABS.map(([href, key, Icon]) => (
          <A key={href} href={href} aria-current={isOn(route, href) ? 'page' : undefined}>
            <Icon size={22} aria-hidden="true" />
            <span>{t(key)}</span>
            {key === 'mail' && badge}
          </A>
        ))}
        <button type="button" onClick={() => setOpen('menu')}>
          <Menu size={22} aria-hidden="true" />
          <span>{t('more')}</span>
        </button>
      </nav>
      {open === 'menu' && <MenuDialog route={route} onClose={() => setOpen(null)} />}
      {open === 'search' && <Palette onClose={() => setOpen(null)} />}
    </>
  );
}
