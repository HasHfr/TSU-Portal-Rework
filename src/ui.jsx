import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { sanitize } from './html.js';
import { t, fmtNum, has } from './i18n.js';
import { standing } from './domain.js';
import { openClassic } from './boot.js';
import { useQuery } from './api.js';
import { about, courses, fileUrl, timetable } from './queries.js';
import { still } from './motion.jsx';
import { showFile } from './viewer.jsx';
import { courseHues, look } from './look.js';

export function useNow(every = 20000) {
  const [now, set] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => set(new Date()), every);
    return () => clearInterval(id);
  }, [every]);
  return now;
}

export function Html({ html }) {
  const ref = useRef();
  useLayoutEffect(() => ref.current.replaceChildren(sanitize(html)), [html]);
  return <div class="prose" ref={ref} />;
}

export function Dialog({ onClose, label, class: cls = '', children }) {
  const ref = useRef();
  useLayoutEffect(() => {
    const el = ref.current;
    const opener = document.activeElement;
    el.showModal();
    return () => {
      el.close();
      opener?.focus?.();
    };
  }, []);
  const leave = () => {
    ref.current.classList.add('leaving');
    setTimeout(onClose, still() ? 0 : 150);
  };
  return (
    <dialog
      ref={ref}
      class={cls}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        leave();
      }}
      onClick={(e) => e.target === ref.current && leave()}
    >
      <div class="dialog-in">{children}</div>
    </dialog>
  );
}

export const Classic = ({ path, children, class: cls = 'btn' }) => (
  <button type="button" class={cls} onClick={() => openClassic(path)}>
    {children ?? t('classicOpen')}
  </button>
);

// Opens a file of the portal here. Ctrl, middle click and "save link as" still work as on any link.
export const FileLink = ({ id, url = fileUrl(id), name, label = name, class: cls = 'file' }) => (
  <a
    class={cls}
    href={url}
    target="_blank"
    rel="noopener"
    onClick={(e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
      e.preventDefault();
      showFile({ url, name });
    }}
  >
    {label}
  </a>
);

// What to say when a query failed and there is nothing older to show.
export function Fail({ q }) {
  const odd = q.error.message === 'shape';
  return (
    <div class="fail" role="alert">
      <p>{t(odd ? 'errShape' : q.error.message === 'offline' ? 'errOffline' : 'errServer')}</p>
      <div class="row">
        {odd && <Classic path={about(q.key).path} class="btn main" />}
        <button type="button" class="btn" onClick={q.refresh}>
          {t('retry')}
        </button>
      </div>
    </div>
  );
}

// For data a page uses without a <Load> of its own: names what can't be trusted
// here, so a missing class or exam isn't taken for "there is none".
export function Unreadable({ of }) {
  const odd = of.filter((q) => q?.error?.message === 'shape');
  if (!odd.length) return null;
  const names = [...new Set(odd.map((q) => t(about(q.key).name)))].join(', ');
  return (
    <div class="fail unreadable" role="alert">
      <p>{t('unreadable', { list: names })}</p>
      <div class="row">
        <Classic path={about(odd[0].key).path} class="btn main" />
        <button type="button" class="btn" onClick={() => odd.forEach((q) => q.refresh())}>
          {t('retry')}
        </button>
      </div>
    </div>
  );
}

// One place for loading, failure and "failed but we have older data".
export function Load({ q, children, rows = 3 }) {
  if (q.loading)
    return (
      <div class="wait" role="status" aria-label={t('loading')}>
        {Array.from({ length: rows }, (_, i) => (
          <i key={i} style={{ '--i': i }} />
        ))}
      </div>
    );
  if (q.error && q.data === undefined)
    return <Fail q={q} />;
  return (
    <>
      {q.error && (
        <p class="stale" role="status">
          {t(q.error.message === 'shape' ? 'staleShape' : 'stale')}{' '}
          {q.error.message === 'shape' && <><Classic path={about(q.key).path} class="link" />{' '}</>}
          <button type="button" class="link" onClick={q.refresh}>
            {t('retry')}
          </button>
        </p>
      )}
      {children(q.data)}
    </>
  );
}

/* The 100-point ruler. Every TSU course uses the same scale, so 21 and 51
   always sit at the same place and line up down a list. */
export function Ruler({ course, goal, big }) {
  const s = standing(course);
  const known = s.parts.reduce((n, p) => n + p.mark, 0);
  const parts = Math.abs(known - s.earned) < 0.01 ? s.parts : [{ name: t('earned'), mark: s.earned }];
  return (
    <div
      class={'ruler' + (big ? ' big' : '')}
      role="img"
      aria-label={t('rulerLabel', { name: course.name, a: fmtNum(s.earned), b: fmtNum(s.open), c: fmtNum(s.lost) })}
    >
      <div class="scale">
        {parts.map((p, i) => (
          <i key={i} class="earned" style={{ width: p.mark + '%' }} title={big && p.max ? `${p.name}: ${fmtNum(p.mark)} / ${p.max}` : undefined}>
            {big && p.mark >= 4 && <span>{fmtNum(p.mark)}</span>}
          </i>
        ))}
        <i class="open" style={{ width: s.openClass + '%' }} />
        <i class="open final" style={{ width: s.openFinal + '%' }} />
        <i class="lost" style={{ width: s.lost + '%' }} />
      </div>
      <b class="tick" style={{ left: '21%' }} />
      <b class="tick pass" style={{ left: '51%' }} />
      {goal != null && <b class="goal" style={{ left: goal + '%' }} />}
      {big && (
        <div class="tick-labels" aria-hidden="true">
          <span style={{ left: '21%' }}>
            <i class="long">{t('gateLine')}</i>
            <i class="short">{t('gateShort')}</i>
          </span>
          <span style={{ left: '51%' }}>
            <i class="long">{t('passLine')}</i>
            <i class="short">{t('passShort')}</i>
          </span>
        </div>
      )}
    </div>
  );
}

export const Legend = () => (
  <ul class="legend">
    <li class="k-earned">{t('earned')}</li>
    <li class="k-open">{t('open')}</li>
    <li class="k-lost">{t('lost')}</li>
  </ul>
);

export const procName = (p) => (has('proc' + p.type) ? t('proc' + p.type) : p.name);

// A steady colour per course, so a subject looks the same on every page.
export function useHues() {
  const slots = useQuery(timetable).data;
  const list = useQuery(courses).data;
  const ids = [...new Set([...(list ?? []).filter((c) => c.current).map((c) => c.id), ...(slots ?? []).map((s) => s.enrollId)])].sort((a, b) => a - b);
  const hues = courseHues(look.hue);
  return (id) => {
    const at = ids.indexOf(id);
    return hues[(at < 0 ? Number(id) || 0 : at) % hues.length];
  };
}

// The course's colour beside its name. It grows into the course page's header.
export const Swatch = ({ course }) => (
  <span class="swatch" style={{ '--vt': 'c-' + course.id }} aria-hidden="true" />
);

// A torn-off calendar page.
export const Leaf = ({ date, month }) => (
  <time class="leaf" dateTime={date.toISOString().slice(0, 10)}>
    <b>{date.getDate()}</b>
    <span>{month}</span>
  </time>
);
