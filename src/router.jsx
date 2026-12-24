import { useEffect, useState } from 'preact/hooks';
import { transition } from './motion.jsx';

const subs = new Set();
const here = () => ({ path: location.pathname.replace(/\/+$/, '') || '/', query: Object.fromEntries(new URLSearchParams(location.search)) });

// Pages have an order, so moving between them has a direction.
const ORDER = ['/', '/schedule', '/card', '/program', '/mail', '/finance', '/notice', '/profile'];
let last = here();
function kindOf(a, b) {
  if (b.query.course && a.query.course !== b.query.course) return 'open';
  if (a.query.course && !b.query.course) return 'shut';
  if (a.path === b.path) return 'swap';
  return ORDER.indexOf(b.path) < ORDER.indexOf(a.path) ? 'back' : 'forward';
}
function show(after) {
  const next = here();
  const kind = kindOf(last, next);
  last = next;
  transition(() => {
    subs.forEach((fn) => fn());
    after?.();
  }, kind);
}

export function go(url, { replace = false, keepScroll = false } = {}) {
  history[replace ? 'replaceState' : 'pushState'](null, '', url);
  show(() => !keepScroll && window.scrollTo(0, 0));
}
window.addEventListener('popstate', (e) => {
  if (!e.hasUAVisualTransition) return show();
  last = here();
  subs.forEach((fn) => fn());
});

export function useRoute() {
  const [route, set] = useState(here);
  useEffect(() => {
    const fn = () => set(here());
    subs.add(fn);
    return () => subs.delete(fn);
  }, []);
  return route;
}

export function A({ href, keepScroll, onClick, ...rest }) {
  return (
    <a
      href={href}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
        e.preventDefault();
        go(href, { keepScroll });
      }}
      {...rest}
    />
  );
}
