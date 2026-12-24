import { useState } from 'preact/hooks';
import { ChevronLeft, ChevronRight } from 'lucide-preact';
import { load, useQuery } from '../api.js';
import { courses, deadlines, exams, place, rooms, term, timetable } from '../queries.js';
import { addDays, calendar, classesOn, clock, countdown, examSeason, finalsOf, holiday, iso, lanes, monday, weekPlan } from '../domain.js';
import { cardsPicture, weekPicture } from '../picture.js';
import { dayName, dayShort, fmtDate, fmtDay, fmtShort, fmtSpan, monthShort, t } from '../i18n.js';
import { Dialog, Leaf, Load, useHues, useNow } from '../ui.jsx';
import { Segment, still, transition } from '../motion.jsx';
import { Shell } from '../shell.jsx';
import { Archive } from '../archive.jsx';
import { A, go, useRoute } from '../router.jsx';
import { read, studentKey } from '../store.js';
import { Countdown, ExamPlace, Season } from './season.jsx';

const mins = (d) => d.getHours() * 60 + d.getMinutes();
const PX = 0.95; // pixels per minute

function toExam(e, tree) {
  const at = new Date(e.at);
  const where = place(tree, e.roomId);
  return { ...e, at, where, start: mins(at), end: mins(at) + e.duration };
}

function Block({ item, hue, tree, from, live, done, i }) {
  const where = item.exam ? item.where.short : place(tree, item.roomId).short;
  return (
    <A
      href={'/card?course=' + item.enrollId}
      class={'block hue' + (item.exam ? ' exam' : '') + (item.end - item.start < 60 ? ' tiny' : '') + (live ? ' now' : '')}
      style={{
        '--h': hue,
        '--i': i,
        '--done': done,
        top: (item.start - from) * PX + 'px',
        height: (item.end - item.start) * PX - 3 + 'px',
        left: (item.lane / item.lanes) * 100 + '%',
        width: `calc(${100 / item.lanes}% - 3px)`,
      }}
      title={`${item.name}, ${item.type}, ${clock(item.start)} – ${clock(item.end)}`}
    >
      <time>
        {clock(item.start)} – {clock(item.end)}
      </time>
      <strong>{item.name}</strong>
      <span>{item.type}</span>
      <span>{item.remote || where}</span>
    </A>
  );
}

function Week({ days, tree, hue, now }) {
  const [all7, setAll] = useState(false);
  const all = days.flatMap((d) => d.items);
  if (!all.length) return <p class="empty panel board">{t('termOver')}</p>;
  const from = Math.floor(Math.min(...all.map((s) => s.start)) / 60) * 60;
  const to = Math.ceil(Math.max(...all.map((s) => s.end)) / 60) * 60;
  const hours = [];
  for (let h = from; h <= to; h += 60) hours.push(h);
  const at = mins(now);
  const past = days.some((d) => iso(d.date) >= iso(now)) ? days.filter((d) => iso(d.date) < iso(now)) : [];
  return (
    <>
      <div class="week panel board" style={{ '--days': days.length, '--tall': (to - from) * PX + 'px', '--hour': 60 * PX + 'px' }}>
        <div class="hours" aria-hidden="true">
          {hours.map((h) => (
            <span key={h} style={{ top: (h - from) * PX + 'px' }}>
              {clock(h)}
            </span>
          ))}
        </div>
        {days.map((d, n) => {
          const today = iso(d.date) === iso(now);
          return (
            <section key={iso(d.date)} class={'day' + (today ? ' today' : '')} aria-label={fmtDay(d.date)}>
              <h2>
                {dayName(d.n)} <small>{fmtShort(d.date)}</small>
              </h2>
              <div class="col">
                {d.off && <p class="off">{t(d.off)}</p>}
                {today && at > from && at < to && <i class="now-line" style={{ top: (at - from) * PX + 'px' }} />}
                {lanes(d.items).map((s, i) => (
                  <Block key={(s.exam ? 'e' : 'c') + s.id} item={s} hue={hue(s.enrollId)} tree={tree} from={from} live={today && at >= s.start && at < s.end} done={Math.min(1, (at - s.start) / (s.end - s.start))} i={n + i} />
                ))}
              </div>
            </section>
          );
        })}
      </div>
      <div class={'agenda board-m' + (all7 ? ' all' : '')}>
        {past.length > 0 && !all7 && (
          <button type="button" class="btn show-earlier" onClick={() => setAll(true)}>
            {t('earlierDays')}
          </button>
        )}
        {days.map((d) => (
          <section key={iso(d.date)} id={'day-' + d.n} class={(iso(d.date) === iso(now) ? 'today' : '') + (past.includes(d) ? ' earlier' : '')}>
            <h2>{fmtDay(d.date)}</h2>
            {d.items.length ? (
              <ol>
                {d.items.map((s, i) => {
                  const gap = i ? s.start - d.items[i - 1].end : 0;
                  return (
                    <li key={(s.exam ? 'e' : 'c') + s.id} style={{ '--h': hue(s.enrollId), '--i': i }} class={'hue' + (s.exam ? ' exam' : '')}>
                      {gap >= 30 && <p class="gap">{t('freeFor', { t: fmtSpan(gap) })}</p>}
                      <A href={'/card?course=' + s.enrollId}>
                        <time>
                          {clock(s.start)}
                          <span>{clock(s.end)}</span>
                        </time>
                        <div>
                          <strong>{s.name}</strong>
                          <small>
                            {s.type}, {s.remote || (s.exam ? s.where.short : place(tree, s.roomId).text)}
                          </small>
                          <small>{s.lecturer}</small>
                        </div>
                      </A>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p class="empty">{d.off ? t(d.off) : t('noClassesDay')}</p>
            )}
          </section>
        ))}
      </div>
    </>
  );
}

function Exams({ list, now, finals, courses }) {
  const past = list.filter((e) => e.at < now).reverse();
  const season = examSeason({ courses, exams: list, finals, goals: read(studentKey('goals'), {}), now });
  return (
    <>
      <section class="panel" aria-labelledby="x-h">
        <h2 id="x-h">{t('yourExams')}</h2>
        {finals && finals.start > now && !list.some((e) => e.at >= now) && <p class="hint">{t('finalsNoDates', { date: fmtDate(finals.start) })}</p>}
        {season.rows.length ? <Season {...season} /> : <p class="empty">{t('noUpcomingExams')}</p>}
      </section>
      <Archive count={past.length} title={t('pastExams')}>
        {() => (
          <ol class="exams">
            {past.map((e) => (
              <li key={e.id}>
                <Leaf date={e.at} month={monthShort(e.at)} />
                <div>
                  <strong>{clock(e.start)}</strong>
                  <A href={'/card?course=' + e.enrollId}>{e.name}</A>
                  <small>
                    {e.type}, {t('duration', { n: e.duration })}
                  </small>
                </div>
                <ExamPlace e={e} />
              </li>
            ))}
          </ol>
        )}
      </Archive>
    </>
  );
}

function save(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60e3); // phones may ask before saving
}

export function Schedule() {
  const now = useNow();
  const { query } = useRoute();
  const view = query.view === 'exams' ? 'exams' : 'week';
  const q = useQuery(timetable);
  const eq = useQuery(exams);
  const pq = useQuery(deadlines);
  const mine = useQuery(courses);
  const rq = useQuery(rooms);
  const tree = rq.data;
  const period = term(pq.data);
  const slots = q.data ?? [];
  const list = (eq.data ?? []).map((e) => toExam(e, tree)).sort((a, b) => a.at - b.at);
  // On a weekend without classes, the coming week is the useful one.
  const start = () => {
    const m = monday(now);
    const rest = Array.from({ length: 7 }, (_, i) => addDays(m, i)).filter((d) => iso(d) >= iso(now));
    return rest.some((d) => slots.some((s) => s.day === ((d.getDay() + 6) % 7) + 1)) || !slots.length ? 0 : 7;
  };
  const [shift, setShift] = useState(null);
  const from = addDays(monday(now), shift ?? start());
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(from, i);
    const items = [
      ...classesOn(slots, date, period),
      ...list.filter((e) => iso(e.at) === iso(date)).map((e) => ({ ...e, exam: true })),
    ].sort((a, b) => a.start - b.start);
    return { n: i + 1, date, items, off: holiday(date) };
  }).filter((d) => d.n <= 5 || d.items.length || slots.some((s) => s.day === d.n));
  const finals = finalsOf(pq.data);
  const next = eq.data && countdown(list, finals, now);
  const hue = useHues();
  const [drawing, setDrawing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const picture = async (draw, shape) => {
    setChoosing(false);
    setDrawing(true);
    setFailed(false);
    try {
      const all = tree ?? (await load(rooms).catch(() => null)); // a picture without rooms would be little use
      const blob = await draw({ shape, days: weekPlan(slots, now), term: period, where: (s) => s.remote || place(all, s.roomId)[draw === weekPicture ? 'short' : 'text'], hue: (s) => hue(s.enrollId) });
      save(blob, shape ? `tsu-schedule-${shape}.png` : 'tsu-schedule.png');
    } catch {
      setFailed(true);
    }
    setDrawing(false);
  };
  const move = (n) => transition(() => setShift((shift ?? start()) + n), n > 0 ? 'week-next' : 'week-prev');
  return (
    <Shell
      title={t('schedule')}
      relies={view === 'exams' ? [pq, rq, mine] : [eq, pq, rq]}
      lede={view === 'week' ? `${fmtDate(from)} – ${fmtDate(addDays(from, 6))}` : null}
      tools={
        <>
          <Segment
            label={t('schedule')}
            value={view}
            options={[['week', t('week')], ['exams', t('exams')]]}
            onChange={(v) => go(v === 'week' ? '/schedule' : '/schedule?view=exams', { keepScroll: true })}
          />
          {view === 'week' && slots.length > 0 && (
            <button type="button" class="btn" title={t('pictureHint')} disabled={drawing} onClick={() => setChoosing(true)}>
              {t('savePicture')}
            </button>
          )}
          {choosing && (
            <Dialog label={t('savePicture')} class="sheet" onClose={() => setChoosing(false)}>
              <h2>{t('savePicture')}</h2>
              <div class="choices">
                {[[weekPicture, 'pictureTall', 'tall'], [weekPicture, 'pictureWide', 'wide'], [cardsPicture, 'pictureCards']].map(([draw, key, shape]) => (
                  <button key={key} type="button" onClick={() => picture(draw, shape)}>
                    <strong>{t(key)}</strong>
                    <small>{t(key + 'Hint')}</small>
                  </button>
                ))}
              </div>
            </Dialog>
          )}
          {(slots.length > 0 || list.length > 0) && (
            <button
              type="button"
              class="btn"
              title={t('calendarHint')}
              onClick={() =>
                save(
                  new Blob(
                    [
                      calendar({
                        term: period,
                        slots: slots.map((s) => ({ ...s, place: s.remote || place(tree, s.roomId).text })),
                        exams: list.filter((e) => e.at > now).map((e) => ({ ...e, place: e.remote || e.where.text })),
                      }),
                    ],
                    { type: 'text/calendar;charset=utf-8' },
                  ),
                  'tsu-schedule.ics',
                )
              }
            >
              {t('addToCalendar')}
            </button>
          )}
          {failed && <p role="alert">{t('pictureFailed')}</p>}
        </>
      }
      band={
        view === 'exams' ? (
          next && <Countdown next={next} />
        ) : slots.length > 0 && (
          <div class="week-nav">
            <button type="button" class="icon" aria-label={t('prevWeek')} onClick={() => move(-7)}>
              <ChevronLeft size={22} aria-hidden="true" />
            </button>
            <button type="button" class="btn" disabled={iso(from) === iso(monday(now))} onClick={() => transition(() => setShift(0), from > now ? 'week-prev' : 'week-next')}>
              {t('thisWeek')}
            </button>
            <button type="button" class="icon" aria-label={t('nextWeek')} onClick={() => move(7)}>
              <ChevronRight size={22} aria-hidden="true" />
            </button>
            <div class="jump">
              {days.map((d) => (
                <a
                  key={d.n}
                  href={'#day-' + d.n}
                  class={(iso(d.date) === iso(now) ? 'today' : '') + (d.items.length ? '' : ' none')}
                  onClick={(e) => {
                    e.preventDefault();
                    document.querySelector('.agenda')?.classList.add('all');
                    document.getElementById('day-' + d.n)?.scrollIntoView({ behavior: still() ? 'auto' : 'smooth' });
                  }}
                >
                  {dayShort(d.n)}
                  <b>{d.date.getDate()}</b>
                </a>
              ))}
            </div>
          </div>
        )
      }
    >
      {view === 'exams' ? (
        <Load q={eq}>
          {() => (
            // Scores may fail on their own. The dates are still worth showing then.
            <Load q={mine.error && !mine.data ? { data: [] } : mine}>{(all) => <Exams list={list} now={now} finals={finals} courses={all} />}</Load>
          )}
        </Load>
      ) : (
        <Load q={q} rows={6}>
          {() => (slots.length ? <Week days={days} tree={tree} hue={hue} now={now} /> : <p class="empty panel">{t('noTimetable')}</p>)}
        </Load>
      )}
    </Shell>
  );
}
