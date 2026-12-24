// Movement shared by the pages. Everything here is instant when the student has
// chosen minimal motion here or in their system.
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { fmtNum } from './i18n.js';

export const still = () => document.documentElement.dataset.motion === 'minimal';

let running;
// Runs a state change inside a view transition; `kind` picks the animation in CSS.
export function transition(update, kind) {
  const root = document.documentElement;
  if (!document.startViewTransition || still() || document.hidden) return void update();
  root.dataset.vt = kind;
  const vt = document.startViewTransition(async () => {
    update();
    await new Promise((ok) => setTimeout(ok)); // let Preact finish rendering
  });
  running = vt;
  vt.ready.catch(() => {}); // skipped by a newer transition
  vt.finished.catch(() => {}).then(() => {
    if (running === vt) delete root.dataset.vt;
  });
}

// A number that counts up the first time its page is seen, and rolls to new values after that.
export function Count({ value, format = fmtNum, digits }) {
  const ref = useRef();
  const shown = useRef(null);
  const text = (n) => (digits == null ? format(n) : n.toFixed(digits));
  useLayoutEffect(() => {
    const el = ref.current;
    const from = shown.current ?? (el.closest('.first') ? 0 : value);
    const node = el.firstChild;
    if (from === value || still()) {
      shown.current = value;
      return;
    }
    const span = shown.current == null ? 900 : 260;
    const whole = digits == null;
    let id;
    const start = performance.now() - 16;
    const step = (now) => {
      const k = Math.min(1, Math.max(0, now - start) / span);
      const n = from + (value - from) * (1 - (1 - k) ** 4);
      shown.current = k < 1 ? n : value;
      node.data = text(k < 1 && whole ? Math.round(n) : shown.current);
      if (k < 1) id = requestAnimationFrame(step);
    };
    step(start + 16); // move at once, or a dragged slider restarts this before its first frame
    return () => {
      cancelAnimationFrame(id);
      node.data = text(value);
    };
  }, [value]);
  return <span ref={ref}>{text(value)}</span>;
}

// Choice between a few options, with a thumb that slides to the chosen one.
export function Segment({ label, options, value, onChange }) {
  const box = useRef();
  const [thumb, setThumb] = useState(null);
  useLayoutEffect(() => {
    const place = () => {
      const on = box.current?.querySelector('[aria-pressed="true"]');
      setThumb(on ? { width: on.offsetWidth + 'px', transform: `translateX(${on.offsetLeft}px)` } : null);
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(box.current);
    return () => ro.disconnect();
  }, [value]);
  return (
    <div class="segment" role="group" aria-label={label} ref={box}>
      {thumb && <i class="thumb" style={thumb} />}
      {options.map(([id, content, more]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={(e) => value !== id && onChange(id, e)} {...more}>
          {content}
        </button>
      ))}
    </div>
  );
}
