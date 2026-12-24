import { useMemo, useState } from 'preact/hooks';
import { Check } from 'lucide-preact';
import { useQuery } from '../api.js';
import { courses, deadlines, exams, notices, place, rooms, services, term, timetable, unread } from '../queries.js';
import { addDays, classesOn, clock, countdown, daysBetween, dayStart, finalsOf, holiday, inSeason, iso, nextClassDay } from '../domain.js';
import { dayName, fmtDate, fmtDay, fmtIn, fmtInDays, langId, monthShort, t } from '../i18n.js';
import { Classic, Leaf, Load, procName, useHues, useNow } from '../ui.jsx';
import { still } from '../motion.jsx';
import { Shell } from '../shell.jsx';
import { A } from '../router.jsx';
import { read, studentKey, write } from '../store.js';
import { Covers } from './scores.jsx';
import { WhatChanged } from './changed.jsx';
import { Countdown } from './season.jsx';
import { useArchive } from '../archive.jsx';

const nowMinutes = (d) => d.getHours() * 60 + d.getMinutes();

function DayTrack({ list, tree, now, label }) {
  const hue = useHues();
  const from = Math.floor(list[0].start / 60) * 60;
  const to = Math.ceil(Math.max(...list.map((s) => s.end)) / 60) * 60;
  const pos = (m) => ((m - from) / (to - from)) * 100 + '%';
  const at = now ? nowMinutes(now) : null;
  const hours = [];
  for (let h = from; h <= to; h += 60) hours.push(h);
  return (
    <section class="panel day-panel" aria-label={label}>
    <h2>{label}</h2>
    <ol class="track" style={{ '--hours': hours.length - 1 }}>
      {hours.map((h) => (
        <li key={'h' + h} class="hour" aria-hidden="true" style={{ left: pos(h) }}>
          {clock(h)}
        </li>
      ))}
      {at != null && at > from && at < to && <li class="now-line" aria-hidden="true" style={{ left: pos(at) }} />}
      {list.map((s, i) => {
        const where = s.remote || place(tree, s.roomId).short;
        const state = at == null ? '' : at >= s.end ? ' past' : at >= s.start ? ' now' : '';
        return (
          <li key={s.id} class={'slot hue' + state} style={{ '--h': hue(s.enrollId), '--i': i, '--done': state === ' now' ? (at - s.start) / (s.end - s.start) : 0, left: pos(s.start), width: `calc(${((s.end - s.start) / (to - from)) * 100}% - 3px)` }}>
            <A href={'/card?course=' + s.enrollId} title={`${s.name}, ${s.type}`}>
              <time>
                {clock(s.start)}
                <span> – {clock(s.end)}</span>
              </time>
              <strong>{s.name}</strong>
              <span>{s.type}</span>
              <span>{where}</span>
            </A>
          </li>
        );
      })}
    </ol>
    </section>
  );
}

function useDay(now) {
  const slots = useQuery(timetable);
  const tree = useQuery(rooms).data;
  const procs = useQuery(deadlines);
  const period = term(procs.data);
  if (!slots.data || procs.loading) return { slots, lede: null };
  const list = classesOn(slots.data, now, period);
  const at = nowMinutes(now);
  const next = list.find((s) => s.end > at);
  const where = (s) => s.remote || place(tree, s.roomId).text;
  if (next) {
    const lede =
      next.start <= at
        ? t('nowIn', { name: next.name, left: t('minLeft', { n: next.end - at }) }) + ' ' + where(next)
        : t('nextIs', { name: next.name, when: fmtIn(next.start - at), place: where(next) });
    return { slots, tree, list, lede, live: true, label: t('today') };
  }
  const off = holiday(now);
  const why = off ? t('holidayToday', { name: t(off) }) : t(list.length ? 'doneToday' : 'noneToday');
  const later = nextClassDay(slots.data, addDays(now, 1), period);
  if (!later) return { slots, lede: `${why} ${slots.data.length ? t('noMoreClasses') : ''}` };
  const gap = daysBetween(now, later.date);
  const day = gap === 1 ? `${t('tomorrow')}, ${dayName(((later.date.getDay() + 6) % 7) + 1)}` : fmtDay(later.date);
  return { slots, tree, list: later.list, lede: `${why} ${t('nextDay', { day, time: clock(later.list[0].start) })}`, live: false, label: langId() === 2 ? day[0].toUpperCase() + day.slice(1) : day };
}

// A short countdown from three weeks before finals until they end.
function SeasonBar({ now }) {
  const finals = finalsOf(useQuery(deadlines).data);
  const list = useQuery(exams).data;
  if (!list || !inSeason(finals, now)) return null;
  const next = countdown(list.map((e) => ({ ...e, at: new Date(e.at) })), finals, now);
  return next && <Countdown next={next} href="/schedule?view=exams" />;
}

export function useTasks() {
  const key = studentKey('tasks');
  const [tasks, set] = useState(() => read(key, []));
  const save = (next) => {
    write(key, next);
    set(next);
  };
  return {
    tasks,
    add: (task) => save([...read(key, []), { id: Date.now(), ...task }]),
    remove: (id) => save(read(key, []).filter((x) => x.id !== id)),
  };
}

function TaskForm({ list, onAdd, onClose, now }) {
  return (
    <form
      class="task-form"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const text = String(f.get('text')).trim();
        if (!text) return;
        onAdd({ text, due: f.get('due'), courseId: Number(f.get('course')) || null });
        onClose();
      }}
    >
      <label>
        {t('taskWhat')}
        <input name="text" required maxLength={140} autofocus />
      </label>
      <label>
        {t('taskDue')}
        <input name="due" type="date" required min={iso(now)} defaultValue={iso(addDays(now, 7))} />
      </label>
      <label>
        {t('taskCourse')}
        <select name="course">
          <option value="">{t('noCourse')}</option>
          {(list ?? []).filter((c) => c.current).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <div class="row">
        <button class="btn main">{t('add')}</button>
        <button type="button" class="btn" onClick={onClose}>
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}

function ComingUp({ now, list }) {
  const procs = useQuery(deadlines);
  const ex = useQuery(exams).data;
  const tree = useQuery(rooms).data;
  const { tasks, add, remove } = useTasks();
  const [adding, setAdding] = useState(false);
  const [done, setDone] = useState(null);
  const finish = (id) => {
    setDone(id);
    setTimeout(() => remove(id), still() ? 0 : 520);
  };
  const items = useMemo(() => {
    const out = [];
    const today = dayStart(now);
    for (const e of ex ?? []) {
      const at = new Date(e.at);
      const where = place(tree, e.roomId);
      if (at >= now) out.push({ id: 'e' + e.id, at, title: `${e.name}: ${e.type}`, note: `${clock(nowMinutes(at))}, ${e.remote || where.short}`, strong: true });
    }
    for (const p of procs.data ?? []) {
      const start = new Date(p.start);
      const end = new Date(p.end);
      if (end < today) continue;
      const begun = start <= now;
      out.push({ id: 'p' + p.id, at: begun ? end : start, title: procName(p), note: t(begun ? 'ends' : 'starts') });
    }
    for (const x of tasks) out.push({ id: 't' + x.id, at: new Date(x.due + 'T00:00'), title: x.text, note: list?.find((c) => c.id === x.courseId)?.name, task: x });
    for (let i = 0; i < 45; i++) {
      const d = addDays(today, i);
      const h = holiday(d);
      if (h) {
        out.push({ id: 'h' + i, at: d, title: t(h), note: t('holiday') });
        break;
      }
    }
    return out.sort((a, b) => a.at - b.at);
  }, [ex, procs.data, tasks, tree, list, iso(now)]);
  return (
    <section class="panel" aria-labelledby="up-h">
      <div class="sec-head">
        <h2 id="up-h">{t('comingUp')}</h2>
        {!adding && (
          <button type="button" class="btn small" onClick={() => setAdding(true)}>
            {t('addTask')}
          </button>
        )}
      </div>
      {adding && <TaskForm list={list} now={now} onAdd={add} onClose={() => setAdding(false)} />}
      <Load q={procs}>
        {() =>
          items.length ? (
            <ol class="dates">
              {items.map((x, i) => {
                const days = daysBetween(now, x.at);
                return (
                  <li key={x.id} class={(x.strong ? 'strong' : '') + (x.task ? ' task' : '') + (done === x.task?.id && x.task ? ' done' : '')} style={{ '--i': i }}>
                    <Leaf date={x.at} month={monthShort(x.at)} />
                    <div>
                      <span class="what">{x.title}</span>
                      {x.note && <small>{x.note}</small>}
                      <span class={'when' + (days < 0 ? ' late' : days <= 3 ? ' soon' : '')}>{days < 0 ? t('taskLate') : fmtInDays(days)}</span>
                    </div>
                    {x.task && (
                      <button type="button" class="tick-off" aria-label={t('taskDone', { name: x.title })} onClick={() => finish(x.task.id)}>
                        <Check size={18} aria-hidden="true" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ol>
          ) : (
            <p class="empty">{t('nothingComing')}</p>
          )
        }
      </Load>
    </section>
  );
}

export function Today() {
  const now = useNow();
  const day = useDay(now);
  const mine = useQuery(courses);
  const mail = useQuery(unread).data;
  const quizzes = useQuery(services);
  const svc = quizzes.data;
  const board = useQuery(notices);
  const relies = [useQuery(timetable), useQuery(exams), useQuery(rooms), board, quizzes];
  const archive = useArchive();
  const latest = (board.data ?? []).filter((n) => n.kind === 'news' && !archive.has(n)).slice(0, 3);
  return (
    <Shell title={fmtDay(now)} lede={day.lede} relies={relies}>
      {day.list?.length ? <DayTrack list={day.list} tree={day.tree} now={day.live ? now : null} label={day.label} /> : null}
      {svc?.quizzes > 0 && (
        <p class="panel notice-bar">
          {t('quizWaiting')} <Classic path="/quiz" />
        </p>
      )}
      <SeasonBar now={now} />
      <WhatChanged />
      <section aria-labelledby="c-h" class={day.list?.length ? '' : 'panel'}>
        <h2 id="c-h">{t('yourCourses')}</h2>
        <Load q={mine} rows={3}>
          {(list) => <Covers list={list.filter((c) => c.current)} />}
        </Load>
      </section>
      <div class="split">
        <ComingUp now={now} list={mine.data} />
        <div class="aside">
          {mail > 0 && (
            <A class="unread" href="/mail">
              {mail === 1 ? t('unread1') : t('unread', { n: mail })}
            </A>
          )}
          {latest.length > 0 && (
            <section class="panel" aria-labelledby="n-h">
              <h2 id="n-h">{t('latestNotices')}</h2>
              <ul class="plain">
                {latest.map((n) => (
                  <li key={n.id}>
                    <A href={'/?view=notices&id=' + n.id}>{n.title}</A>
                    <small>{fmtDate(new Date(n.date))}</small>
                  </li>
                ))}
              </ul>
              <A class="btn small" href="/?view=notices">
                {t('allNotices')}
              </A>
            </section>
          )}
        </div>
      </div>
    </Shell>
  );
}
