import { useEffect, useState } from 'preact/hooks';
import { useQuery } from '../api.js';
import { breakdownOf, courses, exams, fileUrl, materialFile, materials, place, rooms, syllabus, timetable } from '../queries.js';
import { clock, neededOnFinal, standing } from '../domain.js';
import { dayName, fmtDate, fmtNum, t } from '../i18n.js';
import { showFile } from '../viewer.jsx';
import { Fail, FileLink, Load, Ruler, useHues } from '../ui.jsx';
import { Count, Segment } from '../motion.jsx';
import { safeUrl } from '../html.js';
import { Shell } from '../shell.jsx';
import { A } from '../router.jsx';
import { seeCourse } from '../watch.js';
import { outlookText } from './scores.jsx';
import { Archive } from '../archive.jsx';

function Parts({ course, seenBefore }) {
  const rows = course.comps.filter((k) => ['class', 'midterm', 'final'].includes(k.kind) || k.mark != null);
  return (
    <ul class="parts">
      {rows.map((k, i) => (
        <li key={k.id} class={k.mark == null ? 'blank' : ''} style={{ '--i': i }}>
          <span>
            {k.name}
            {seenBefore.has(k.id) && <em class="new-dot"> {t('newScore')}</em>}
          </span>
          <i class="cell" aria-hidden="true" style={{ width: k.max * 2 + '%' }}>
            <i style={{ width: k.mark == null ? 0 : (k.mark / k.max) * 100 + '%' }} />
          </i>
          <b>{k.mark == null ? <small>{t('maxMark', { n: k.max })}</small> : <>{fmtNum(k.mark)} <small>/ {k.max}</small></>}</b>
        </li>
      ))}
    </ul>
  );
}

function FinalCalculator({ course }) {
  const s = standing(course);
  const [goal, setGoal] = useState(() => [51, 61, 71, 81, 91].find((g) => g > s.earned) ?? 91);
  const [extra, setExtra] = useState(Math.round(s.openClass * 0.7));
  if (!s.openFinal) return null;
  const r = neededOnFinal(course, goal, extra);
  return (
    <section aria-labelledby="calc-h" class="panel calc">
      <h2 id="calc-h">{t('finalCalc')}</h2>
      <fieldset>
        <legend>{t('goal')}</legend>
        <Segment
          label={t('goal')}
          value={goal}
          onChange={setGoal}
          options={[[51, 'E'], [61, 'D'], [71, 'C'], [81, 'B'], [91, 'A']].map(([g, l]) => [
            g,
            <>
              {g} <small>{l}</small>
            </>,
            { disabled: g > s.max },
          ])}
        />
      </fieldset>
      {s.openClass > 0 && (
        <label>
          {t('expectClass', { n: extra, max: fmtNum(s.openClass) })}
          <input type="range" min={0} max={Math.floor(s.openClass)} value={extra} onInput={(e) => setExtra(Number(e.currentTarget.value))} />
        </label>
      )}
      <output class={r.possible && r.admitted ? '' : 'bad'}>
        {!r.admitted
          ? t('notAdmitted', { n: fmtNum(r.before) })
          : r.need === 0
            ? t('needNothing')
            : r.possible
              ? t('needFinal', { n: fmtNum(r.need), max: fmtNum(r.outOf) })
              : t('needImpossible', { n: fmtNum(r.need), max: fmtNum(r.outOf) })}
      </output>
    </section>
  );
}

function Materials({ course }) {
  const q = useQuery(materials(course));
  const [bad, setBad] = useState(null);
  const open = async (m) => {
    let tab;
    try {
      const f = await materialFile(m.id);
      const link = f?.fileId ? null : safeUrl(f?.fileLink ?? '');
      if (!f?.fileId && !link) throw new Error();
      setBad(null);
      if (f.fileId) return showFile({ url: fileUrl(f.fileId), name: m.name || m.type });
      tab = window.open('', '_blank');
      tab.opener = null;
      tab.location.replace(link);
    } catch {
      tab?.close();
      setBad(m.id);
    }
  };
  return (
    <section class="panel" aria-labelledby="m-h">
      <h2 id="m-h">{t('materials')}</h2>
      <Load q={q}>
        {(list) =>
          list.length ? (
            <ul class="plain">
              {list.map((m) => {
                const file = m.fileId?.length > 10;
                const direct = !file && m.link?.length > 10 ? safeUrl(m.link) : null;
                return (
                  <li key={m.id}>
                    {file ? (
                      <FileLink id={m.fileId} name={m.name || m.type || t('openLink')} class={null} />
                    ) : direct ? (
                      <a href={direct} target="_blank" rel="noopener noreferrer">
                        {m.link?.includes('e-learning.tsu.ge') ? 'Moodle' : m.name || t('openLink')}
                      </a>
                    ) : (
                      <button type="button" class="link" onClick={() => open(m)}>
                        {m.name || m.type}
                      </button>
                    )}
                    <small>{[m.type, m.from, m.week].filter(Boolean).join(', ')}</small>
                    {bad === m.id && <small role="alert">{t('fileMissing')}</small>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p class="empty">{t('noMaterials')}</p>
          )
        }
      </Load>
    </section>
  );
}

function Syllabus({ id }) {
  const q = useQuery(syllabus(id));
  return (
    <section class="panel" aria-labelledby="s-h">
      <h2 id="s-h">{t('syllabus')}</h2>
      <Load q={q} rows={1}>
        {(docs) =>
          docs.length ? (
            <ul class="plain">
              {docs.map((d) => (
                <li key={d.id}>
                  <FileLink id={d.id} name={d.name} />
                </li>
              ))}
            </ul>
          ) : (
            <p class="empty">{t('noSyllabus')}</p>
          )
        }
      </Load>
    </section>
  );
}

const ExamList = ({ list, tree }) => (
  <ul class="plain">
    {list.map((e) => {
      const at = new Date(e.at);
      return (
        <li key={e.id}>
          <strong>
            {fmtDate(at)}, {clock(at.getHours() * 60 + at.getMinutes())}
          </strong>
          <small>
            {[e.type, e.remote || place(tree, e.roomId).short].filter(Boolean).join(', ')}
          </small>
        </li>
      );
    })}
  </ul>
);

function Detail({ base, q }) {
  const lazy = useQuery(base.comps ? null : breakdownOf(base));
  const course = base.comps ? base : { ...base, comps: lazy.data ?? [] };
  const [tq, eq, rq] = [useQuery(timetable), useQuery(exams), useQuery(rooms)];
  const slots = (tq.data ?? []).filter((s) => s.enrollId === course.id).sort((a, b) => a.day - b.day || a.start - b.start);
  const ex = (eq.data ?? []).filter((e) => e.enrollId === course.id).sort((a, b) => a.at.localeCompare(b.at));
  const next = ex.filter((e) => new Date(e.at) >= new Date());
  const gone = ex.filter((e) => !next.includes(e)).reverse();
  const tree = rq.data;
  const hue = useHues()(course.id);
  const [fresh, setFresh] = useState(new Set());
  useEffect(() => {
    // Opening the course counts as having seen its scores.
    if (base.comps?.length) setFresh(new Set(seeCourse(base, q.at).map((x) => x.comp)));
  }, [base.id]);
  return (
    <Shell
      title={course.name}
      relies={[q, tq, eq, rq]}
      cover={{ hue, vt: 'c-' + course.id }}
      lede={[course.lecturers.join(', '), t('creditsN', { n: course.credit }), course.type].filter(Boolean).join('. ')}
      tools={<A class="btn" href="/card">{t('allScores')}</A>}
      band={
        <div class="big-score">
          <b>
            <Count value={standing(course).earned} />
          </b>
          <div>
            <Ruler course={course} big />
            <p>{course.current ? outlookText(course) : course.status}</p>
          </div>
        </div>
      }
    >
      <div class="split hue" style={{ '--h': hue }}>
        <div>
          {lazy.error && !lazy.data && <Fail q={lazy} />}
          {course.comps.length > 0 && (
            <section class="panel" aria-labelledby="p-h">
              <h2 id="p-h">{t('parts')}</h2>
              <Parts course={course} seenBefore={fresh} />
            </section>
          )}
          {course.current && <FinalCalculator key={course.id} course={course} />}
        </div>
        <div class="aside">
          {slots.length > 0 && (
            <section class="panel" aria-labelledby="t-h">
              <h2 id="t-h">{t('classTimes')}</h2>
              <ul class="plain">
                {slots.map((s) => (
                  <li key={s.id}>
                    <strong>
                      {dayName(s.day)}, {clock(s.start)} – {clock(s.end)}
                    </strong>
                    <small>
                      {[s.type, s.remote || place(tree, s.roomId).text].filter(Boolean).join(', ')}
                    </small>
                    <small>{s.lecturer}</small>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {next.length > 0 && (
            <section class="panel" aria-labelledby="e-h">
              <h2 id="e-h">{t('exams')}</h2>
              <ExamList list={next} tree={tree} />
            </section>
          )}
          <Materials course={course} />
          {course.syllabusId && <Syllabus id={course.syllabusId} />}
          <Archive count={gone.length} title={t('pastExams')}>
            {() => <ExamList list={gone} tree={tree} />}
          </Archive>
        </div>
      </div>
    </Shell>
  );
}

export function Course({ id }) {
  const q = useQuery(courses);
  const course = q.data?.find((c) => String(c.id) === String(id));
  if (course) return <Detail key={course.id} base={course} q={q} />;
  return (
    <Shell title={t('scores')}>
      <Load q={q}>
        {() => (
          <p class="empty panel">
            {t('courseMissing')} <A href="/card">{t('allScores')}</A>
          </p>
        )}
      </Load>
    </Shell>
  );
}
