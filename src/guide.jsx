// Everything that introduces the portal: which of these is open, the update pop-up,
// the letter, the version in the menu and the tour. The welcome screen is in welcome.jsx.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { isGeorgian, t } from './i18n.js';
import { still, transition } from './motion.jsx';
import { due, NEWS, newsSince } from './news.js';
import { go } from './router.jsx';
import { currentUser, read, studentKey, write } from './store.js';
import { Dialog } from './ui.jsx';
import { HOME, INSTALL, isNewer, newest, VERSION } from './version.js';

const usedBefore = () => ['known', 'seen', 'goals', 'tasks'].some((k) => read(studentKey(k), null)) || read('colour', null) != null || read('theme', null) != null;
export const intro = () => read('intro', null);
export const guide = { at: currentUser() ? due(intro(), usedBefore(), VERSION) : null };
const subs = new Set();

export function show(at) {
  guide.at = at;
  subs.forEach((fn) => fn(at));
}
export function useGuide() {
  const [at, set] = useState(guide.at);
  useEffect(() => {
    subs.add(set);
    set(guide.at);
    return () => subs.delete(set);
  }, []);
  return at;
}

const markSeen = () => write('intro', { seen: VERSION });
export function finishWelcome(tour) {
  markSeen();
  if (tour) history.replaceState(null, '', '/');
  transition(() => show(tour ? 'tour' : null), 'swap');
}

export function Guide() {
  const at = useGuide();
  if (at === 'news' || at === 'allNews') return <News key={at} all={at === 'allNews'} />;
  if (at === 'thanks') return <Thanks />;
  if (at === 'tour') return <Tour />;
  return null;
}

function News({ all }) {
  const [list] = useState(() => (all ? NEWS : newsSince(intro()?.seen)));
  const close = (next = null) => {
    if (!all) markSeen();
    show(next);
  };
  return (
    <Dialog onClose={() => close()} label={t('news')} class="news">
      <h2>{t(all ? 'news' : 'updated')}</h2>
      <div class="news-list">
        {list.map(([v, lines]) => (
          <section key={v}>
            <h3>{t('version', { v })}</h3>
            <ul>
              {lines.map((l) => (
                <li key={l[1]}>{l[isGeorgian() ? 0 : 1]}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div class="ends">
        <button type="button" class="btn main" autofocus onClick={() => close()}>
          {t('gotIt')}
        </button>
        <button type="button" class="btn" onClick={() => close('tour')}>
          {t('tourStart')}
        </button>
      </div>
      <button type="button" class="link" onClick={() => close('thanks')}>
        {t('thanks')}
      </button>
    </Dialog>
  );
}

const Thanks = () => (
  <Dialog onClose={() => show(null)} label={t('thanks')} class="thanks">
    <h2>{t('dear', { name: currentUser().firstName })}</h2>
    <p>{t('thanks1')}</p>
    <p>{t('thanks2')}</p>
    <p>{t('thanks3')}</p>
    <p class="signed">HasHfr</p>
    <div class="ends">
      <button type="button" class="btn main" autofocus onClick={() => show(null)}>
        {t('close')}
      </button>
      <a class="btn" href={HOME + '/issues'} target="_blank" rel="noopener noreferrer">
        {t('thanksWrite')}
      </a>
    </div>
  </Dialog>
);

// Bottom of the menu: the version, whether it is the newest, and ways back to the texts above.
export function About({ onClose }) {
  const [found, setFound] = useState('checking');
  const alive = useRef(true);
  const check = (again) => {
    setFound('checking');
    newest(again).catch(() => 'failed').then((v) => alive.current && setFound(v));
  };
  useEffect(() => {
    check();
    return () => (alive.current = false);
  }, []);
  const more = found !== 'checking' && found !== 'failed' && isNewer(found);
  const open = (at) => {
    onClose();
    show(at);
  };
  return (
    <section class="about" aria-label={t('version', { v: VERSION })}>
      <div class="about-version">
        <p>
          <strong>{t('version', { v: VERSION })}</strong>
          <small role="status">{found === 'checking' ? t('versionChecking') : found === 'failed' ? t('versionFailed') : more ? t('versionNew', { v: found }) : t('versionLatest')}</small>
        </p>
        {more ? (
          <a class="btn small main" href={INSTALL} target="_blank" rel="noopener noreferrer">
            {t('versionUpdate')}
          </a>
        ) : (
          <button type="button" class="btn small" disabled={found === 'checking'} onClick={() => check(true)}>
            {t('versionCheck')}
          </button>
        )}
      </div>
      {more && <small>{t('versionHint')}</small>}
      <div class="about-links">
        {[['allNews', 'news'], ['tour', 'tour'], ['thanks', 'thanks']].map(([at, key]) => (
          <button key={at} type="button" class="link" onClick={() => open(at)}>
            {t(key)}
          </button>
        ))}
      </div>
    </section>
  );
}

// Each stop: its name, the page it is on, and what to point at. The first element
// that is visible wins, so a day without classes still has something to show.
export const STOPS = [
  ['day', '/', ['.day-panel', '.hero-in']],
  ['nav', '/', ['.top', '.tabs']],
  ['week', '/schedule', ['.hero .tools']],
  ['season', '/schedule?view=exams', ['.season > li', '.hero-in']],
  ['scores', '/card', ['.hero .tools']],
  ['search', '/', ['.bar .icon']],
  ['menu', '/', ['.me']],
];
const GAP = 14;

function Tour() {
  const [i, setI] = useState(0);
  const [place, setPlace] = useState(null);
  const box = useRef();
  const card = useRef();
  const [key, href, targets] = STOPS[i];
  const last = i === STOPS.length - 1;

  useLayoutEffect(() => {
    const opener = document.activeElement;
    box.current.showModal();
    return () => {
      box.current?.close();
      opener?.focus?.();
    };
  }, []);
  useEffect(() => {
    if (location.pathname + location.search !== href) go(href);
  }, [href]);
  // Pages load, scroll and resize underneath, so the target is looked up again and again.
  useEffect(() => {
    let seen;
    const look = () => {
      const el = targets.map((s) => document.querySelector(s)).find((x) => x?.checkVisibility({ visibilityProperty: true }));
      if (!el || !card.current) return;
      if (el !== seen) {
        seen = el;
        if (!el.closest('.topbar, .tabs')) el.scrollIntoView({ block: el.closest('.hero') ? 'end' : el.offsetHeight > innerHeight * 0.4 ? 'start' : 'center', behavior: still() ? 'auto' : 'smooth' });
      }
      const r = el.getBoundingClientRect().toJSON();
      // These rows stretch across the page, so only their buttons count.
      if (el.matches('.top, .tools')) r.right = Math.max(...[...el.children].map((x) => x.getBoundingClientRect().right));
      const [w, h] = [innerWidth, innerHeight];
      const top = Math.max(8, r.top - 8);
      const left = Math.max(8, r.left - 8);
      const spot = { top, left, width: Math.min(w - 8, r.right + 8) - left, height: Math.max(0, Math.min(h - 8, r.bottom + 8) - top) };
      const own = card.current.offsetHeight;
      const below = top + spot.height + GAP;
      const y = below + own <= h - 12 ? below : top - GAP - own >= 12 ? top - GAP - own : h - own - 12;
      const x = Math.min(Math.max(12, left), w - card.current.offsetWidth - 12);
      const next = { spot, card: { transform: `translate(${Math.round(x)}px, ${Math.round(y)}px)` } };
      setPlace((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    };
    look();
    const timer = setInterval(look, 100);
    addEventListener('scroll', look, { passive: true });
    addEventListener('resize', look);
    return () => {
      clearInterval(timer);
      removeEventListener('scroll', look);
      removeEventListener('resize', look);
    };
  }, [i]);

  const move = (by) => (i + by === STOPS.length ? show('thanks') : setI(Math.max(0, i + by)));
  const px = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v + 'px']));
  return (
    <dialog
      ref={box}
      class={place ? 'tour' : 'tour unplaced'}
      aria-label={t('tour')}
      onCancel={(e) => {
        e.preventDefault();
        show(null);
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') move(1);
        else if (e.key === 'ArrowLeft') move(-1);
      }}
    >
      {place && <i class="spot" style={px(place.spot)} />}
      <div class="tour-card" ref={card} style={place?.card}>
        <div aria-live="polite" key={key} class="tour-text">
          <h2>{t('tour_' + key)}</h2>
          <p>{t(`tour_${key}Text`)}</p>
        </div>
        <div class="tour-end">
          <button type="button" class="link" onClick={() => show(null)}>
            {t('tourSkip')}
          </button>
          <small>{t('stepOf', { i: i + 1, n: STOPS.length })}</small>
          {i > 0 && (
            <button type="button" class="btn" onClick={() => move(-1)}>
              {t('back')}
            </button>
          )}
          <button type="button" class="btn main" autofocus onClick={() => move(1)}>
            {t(last ? 'tourFinish' : 'next')}
          </button>
        </div>
      </div>
    </dialog>
  );
}
