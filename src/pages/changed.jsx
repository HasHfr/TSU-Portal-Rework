import { useEffect, useMemo, useState } from 'preact/hooks';
import { useQuery } from '../api.js';
import { allMaterials, courses, deadlines, exams, place, rooms, term, timetable } from '../queries.js';
import { GAP, review } from '../changes.js';
import { clock } from '../domain.js';
import { changeHref, describe } from '../describe.js';
import { monthShort, t } from '../i18n.js';
import { Leaf, useHues } from '../ui.jsx';
import { Count } from '../motion.jsx';
import { A } from '../router.jsx';
import { markSeen, readKnown, saveKnown } from '../watch.js';

const SHOWN = 6;

function useChanges() {
  const mine = useQuery(courses);
  const slots = useQuery(timetable);
  const dates = useQuery(exams);
  const procs = useQuery(deadlines);
  const tree = useQuery(rooms);
  const files = useQuery(mine.data ? allMaterials(mine.data) : null);
  const [seen, bump] = useState(0);
  const ready = !procs.loading && !tree.loading;
  const part = (q) => q.data && { at: q.at, list: q.data };
  const state = useMemo(
    () => ready && review(readKnown(), { scores: part(mine), classes: part(slots), exams: part(dates), files: part(files) }, { term: term(procs.data), room: (id) => place(tree.data, id).text }),
    [ready, mine.at, slots.at, dates.at, files.at, seen],
  );
  useEffect(() => void (state && saveKnown(state.copy)), [state]);
  // Something is missing: look again soon, because one empty answer proves nothing.
  const waiting = state && state.waiting;
  useEffect(() => {
    if (!waiting) return;
    const id = setTimeout(() => {
      slots.refresh();
      dates.refresh();
    }, GAP + 1000);
    return () => clearTimeout(id);
  }, [waiting, slots.at, dates.at]);
  return {
    list: state ? state.changes : [],
    names: mine.data,
    tree: tree.data,
    clear: () => {
      markSeen(state.changes);
      bump(seen + 1);
    },
  };
}

function Lead({ c }) {
  const x = c.next ?? c.old;
  if (c.kind === 'score')
    return (
      <b>
        <Count value={c.mark} />
        <small> / {c.max}</small>
      </b>
    );
  if (c.kind === 'files') return <b>{c.items.length}</b>;
  if (c.kind === 'class') return <b class="time">{clock(x.start)}</b>;
  const at = new Date(x.at);
  return <Leaf date={at} month={monthShort(at)} />;
}

export function WhatChanged() {
  const hue = useHues();
  const { list, names, tree, clear } = useChanges();
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  const shown = all ? list : list.slice(0, SHOWN);
  return (
    <section class="panel fresh" aria-labelledby="fresh-h">
      <h2 id="fresh-h">{t('whatChanged')}</h2>
      <ul>
        {shown.map((c, i) => {
          const d = describe(c, tree);
          return (
            <li key={c.id} class={`hue k-${c.kind}` + (c.what === 'removed' ? ' removed' : '')} style={{ '--h': hue(c.course), '--i': Math.min(i, SHOWN) }}>
              {c.kind === 'score' && (
                <span class="burst" aria-hidden="true">
                  {Array.from({ length: 10 }, (_, k) => (
                    <i key={k} style={{ '--k': k }} />
                  ))}
                </span>
              )}
              <Lead c={c} />
              <div>
                <A href={changeHref(c)}>{names?.find((x) => x.id === c.course)?.name ?? c.name}</A>
                {d.parts.map((p, k) => (
                  <p key={k}>
                    {p.now}
                    {p.was != null && <span>, {t('was', { n: p.was })}</span>}
                  </p>
                ))}
                {d.note && <small>{d.note}</small>}
              </div>
            </li>
          );
        })}
      </ul>
      {list.length > shown.length && (
        <button type="button" class="link more" onClick={() => setAll(true)}>
          {t('showAll', { n: list.length - shown.length })}
        </button>
      )}
      <button type="button" class="btn" onClick={clear}>
        {t('markSeen')}
      </button>
    </section>
  );
}
