import { useState } from 'preact/hooks';
import { useQuery } from '../api.js';
import { courses } from '../queries.js';
import { average, gradeOf, outlook, PASS } from '../domain.js';
import { fmtNum, t } from '../i18n.js';
import { Forecast } from './forecast.jsx';
import { FileLink, Legend, Load, Ruler, Swatch, useHues } from '../ui.jsx';
import { Count, still } from '../motion.jsx';
import { Shell } from '../shell.jsx';
import { A } from '../router.jsx';
import { read, studentKey, write } from '../store.js';

export function outlookText(c) {
  const o = outlook(c);
  if (o.state === 'none') return t('notScored');
  if (o.state === 'passed') return t('passed');
  if (o.state === 'retake') return t('onlyRetake');
  if (o.state === 'failing') return t('failing');
  return t('needMore', { n: fmtNum(o.need), open: fmtNum(o.open) });
}

// Home page: one cover per course, in its own colour.
export function Covers({ list }) {
  const hue = useHues();
  if (!list.length) return <p class="empty">{t('noCourses')}</p>;
  return (
    <ul class="covers">
      {list.map((c, i) => {
        const o = outlook(c);
        return (
          <li key={c.id} class={'course cover hue s-' + o.state} style={{ '--h': hue(c.id), '--vt': 'c-' + c.id, '--i': i }}>
            <A href={'/card?course=' + c.id}>{c.name}</A>
            <b class="score">
              <Count value={o.earned} />
            </b>
            <Ruler course={c} />
            <small>{outlookText(c)}</small>
          </li>
        );
      })}
    </ul>
  );
}

export function CourseList({ list, plan }) {
  const hue = useHues();
  if (!list.length) return <p class="empty">{t('noCourses')}</p>;
  return (
    <div class="courses">
      <div class="courses-key">
        <Legend />
        <div class="scale-key" aria-hidden="true">
          <span style={{ left: '21%' }}>{t('gateShort')}</span>
          <span style={{ left: '51%' }}>{t('passShort')}</span>
        </div>
      </div>
      <ul>
        {list.map((c, i) => {
          const o = outlook(c);
          const goal = plan?.goals[c.id];
          return (
            <li key={c.id} class={'course hue s-' + o.state} style={{ '--h': hue(c.id), '--i': i }}>
              <Swatch course={c} />
              <div class="name">
                <A href={'/card?course=' + c.id}>{c.name}</A>
                <small>{outlookText(c)}</small>
              </div>
              <div class="meter">
                <Ruler course={c} goal={goal} />
                {plan && (
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={goal}
                    aria-label={t('targetFor', { name: c.name })}
                    aria-valuetext={`${goal}, ${gradeOf(goal).letter}`}
                    onInput={(e) => {
                      const v = Math.min(Math.max(Number(e.currentTarget.value), Math.ceil(o.earned)), Math.floor(o.max));
                      e.currentTarget.value = v;
                      plan.set(c.id, v);
                    }}
                  />
                )}
              </div>
              <b class="score">
                {plan ? goal : <Count value={o.earned} />}
                {plan && <small>{gradeOf(goal).letter}</small>}
              </b>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function usePlan(list) {
  const key = studentKey('goals');
  const [saved, setSaved] = useState(() => read(key, {}));
  const goals = {};
  for (const c of list) {
    const o = outlook(c);
    const want = saved[c.id] ?? Math.max(71, PASS);
    goals[c.id] = Math.min(Math.max(want, Math.ceil(o.earned)), Math.floor(o.max));
  }
  return {
    goals,
    set(id, v) {
      this.setAll({ [id]: v });
    },
    setAll: (more) => {
      const next = { ...saved, ...more };
      write(key, next);
      setSaved(next);
    },
  };
}

function Past({ list }) {
  const hue = useHues();
  const groups = [];
  for (const c of list) {
    let g = groups.find((x) => x.name === c.semester);
    if (!g) groups.push((g = { name: c.semester, rows: [] }));
    g.rows.push(c);
  }
  return groups.map((g) => {
    const avg = average(g.rows.filter((r) => r.score >= PASS));
    return (
      <section key={g.name} class="panel">
        <div class="sec-head">
          <h2>{g.name}</h2>
          {avg && (
            <span>
              GPA {avg.gpa.toFixed(2)}, {t('creditsN', { n: avg.credits })}
            </span>
          )}
        </div>
        <ul class="past">
          {g.rows.map((c, i) => (
            <li key={c.id} class="hue" style={{ '--h': hue(c.id), '--i': i }}>
              <Swatch course={c} />
              <A href={'/card?course=' + c.id}>{c.name}</A>
              <small>{t('creditsN', { n: c.credit })}</small>
              <Ruler course={c} />
              <b class="score">
                {fmtNum(c.score)} <small>{gradeOf(c.score ?? 0).letter}</small>
              </b>
            </li>
          ))}
        </ul>
      </section>
    );
  });
}

export function Scores() {
  const q = useQuery(courses);
  const all = q.data ?? [];
  const now = all.filter((c) => c.current);
  const past = all.filter((c) => !c.current);
  const [planning, setPlanning] = useState(false);
  const plan = usePlan(now);
  const passed = past.filter((c) => c.score >= PASS);
  const total = average(passed);
  const target = planning ? average(now.map((c) => ({ credit: c.credit, score: plan.goals[c.id] }))) : null;
  const graded = now.flatMap((c) => c.comps ?? []).filter((k) => k.mark != null && ['class', 'midterm', 'final'].includes(k.kind));
  const shown = target ?? total;
  return (
    <Shell
      title={t('scores')}
      lede={planning ? t('planIntro') : graded.length ? t('earnedSoFar', { a: fmtNum(graded.reduce((s, k) => s + k.mark, 0)), b: fmtNum(graded.reduce((s, k) => s + k.max, 0)) }) : null}
      tools={
        <>
          {now.length > 0 && (
            <button type="button" class="btn lamp" aria-pressed={planning} onClick={() => setPlanning(!planning)}>
              {t(planning ? 'planOn' : 'planGrades')}
            </button>
          )}
          <FileLink class="btn" url="/api/Card/StudentCardPrint" name={t('transcript')} label={t('semesterCard')} />
        </>
      }
      band={
        shown && (
          <dl class="facts" aria-live="polite">
            {target && <div class="note">{t('ifTargets')}</div>}
            <div>
              <dt>GPA</dt>
              <dd>
                <Count value={shown.gpa} digits={2} />
              </dd>
            </div>
            <div>
              <dt>{t('avgScore')}</dt>
              <dd>
                <Count value={shown.score} digits={1} />
              </dd>
            </div>
            <div>
              <dt>{t('credits')}</dt>
              <dd>
                <Count value={shown.credits} />
              </dd>
            </div>
            {target && total && (
              <div>
                <dt>{t('gpaAll')}</dt>
                <dd>
                  <Count value={average([...passed, ...now.map((c) => ({ credit: c.credit, score: plan.goals[c.id] }))]).gpa} digits={2} />
                </dd>
              </div>
            )}
          </dl>
        )
      }
    >
      <Load q={q} rows={6}>
        {() => (
          <>
            <section class="panel" aria-labelledby="now-h">
              <div class="sec-head">
                <h2 id="now-h">{now[0]?.semester || t('semesterNow')}</h2>
                {now.length > 0 && <span>{t('creditsN', { n: now.reduce((s, c) => s + (c.credit || 0), 0) })}</span>}
              </div>
              <CourseList list={now} plan={planning ? plan : null} />
            </section>
            {now.length > 0 && (
              <Forecast
                now={now}
                past={passed}
                onPlan={(goals) => {
                  plan.setAll(goals);
                  setPlanning(true);
                  scrollTo({ top: 0, behavior: still() ? 'auto' : 'smooth' });
                }}
              />
            )}
            <Past list={past} />
          </>
        )}
      </Load>
    </Shell>
  );
}
