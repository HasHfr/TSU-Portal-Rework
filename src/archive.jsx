// Outdated things stay reachable but out of the way, in a closed fold.
import { useState } from 'preact/hooks';
import { t } from './i18n.js';
import { read, studentKey, write } from './store.js';

const DAYS = 30;

// News goes to the archive by itself after a month. The student can overrule that for any notice.
export function isOld(n, now = new Date(), saved = {}) {
  return saved[n.id] ?? (n.kind === 'news' && now - new Date(n.date) > DAYS * 864e5);
}

export function useArchive() {
  const key = studentKey('archived');
  const [saved, set] = useState(() => read(key, {}));
  return {
    has: (n) => isOld(n, new Date(), saved),
    put: (n, on) => {
      const next = { ...read(key, {}), [n.id]: on };
      write(key, next);
      set(next);
    },
  };
}

export function Archive({ count, title, open = false, children }) {
  const [shown, setShown] = useState(open);
  if (!count) return null;
  return (
    <details class="panel archive" open={open} onToggle={(e) => e.currentTarget.open && setShown(true)}>
      <summary>
        <h2>{title ?? t('archive')}</h2>
        <span>{count}</span>
      </summary>
      {shown && <div class="archive-in">{children()}</div>}
    </details>
  );
}
