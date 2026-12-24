// The exam season: a countdown, and what each course's final has to bring.
import { useQuery } from '../api.js';
import { courses } from '../queries.js';
import { clock } from '../domain.js';
import { fmtDate, fmtNum, monthShort, t } from '../i18n.js';
import { Leaf, Ruler, useHues } from '../ui.jsx';
import { Count } from '../motion.jsx';
import { A } from '../router.jsx';
import { outlookText } from './scores.jsx';

const mins = (d) => d.getHours() * 60 + d.getMinutes();

export function Countdown({ next, href }) {
  const list = useQuery(courses).data;
  const { days, exam, start } = next;
  const name = exam && (list?.find((c) => c.id === exam.enrollId)?.name ?? exam.name);
  const soon = exam ? ['examToday', 'examTomorrow'][days] : days <= 1 && 'finalsTomorrow';
  const body = (
    <>
      {!soon && (
        <b>
          <Count value={days} />
        </b>
      )}
      <span>
        <strong>{t(soon || (exam ? 'daysToExam' : 'daysToFinals'))}</strong>
        <span>{exam ? `${name}, ${fmtDate(exam.at)}, ${clock(mins(exam.at))}` : fmtDate(start)}</span>
      </span>
    </>
  );
  return href ? (
    <A class="countdown bar-link" href={href}>
      {body}
    </A>
  ) : (
    <div class="countdown">{body}</div>
  );
}

export function ExamPlace({ e }) {
  const seat = [e.where.sector && t('sector', { n: e.where.sector }), e.seat && t('seat', { n: e.seat })].filter(Boolean).join(', ');
  return (
    <div>
      <span>{e.remote || e.where.text || t('noRoomYet')}</span>
      {seat && <small>{seat}</small>}
    </div>
  );
}

function need(r, openClass) {
  if (r.need === 0) return t('alreadyThere');
  if (r.possible) return t('onFinal', { n: fmtNum(r.need), max: fmtNum(r.outOf) });
  if (r.need <= r.outOf + openClass) return t('finalNotEnough', { n: fmtNum(r.need), max: fmtNum(r.outOf) });
  return t('outOfReach');
}

function Needs({ course, needs, taken }) {
  if (needs.state === 'none') return <p>{t('notScored')}</p>;
  if (taken) return <p>{t('examTaken')}</p>;
  if (needs.state === 'noFinal') return <p>{t('noFinalPart')}</p>;
  if (needs.state === 'done') return <p>{outlookText(course)}</p>;
  if (needs.barred) return <p class="gate">{t('barred21')}</p>;
  const { pass, target, openClass, short } = needs;
  return (
    <>
      {short > 0 && <p class="gate">{t('shortOf21', { n: fmtNum(short) })}</p>}
      <dl>
        <div>
          <dt>{t('toPass')}</dt>
          <dd>{need(pass, openClass)}</dd>
        </div>
        {target && (
          <div>
            <dt>{t('toGoal', { n: target.goal })}</dt>
            <dd>{need(target, openClass)}</dd>
          </div>
        )}
      </dl>
      {openClass > 0 && (pass.need > 0 || target?.need > 0) && <small>{t('classStillOpen', { n: fmtNum(openClass) })}</small>}
    </>
  );
}

function why(first) {
  const when = first.days == null ? t('whyNoDate') : first.days === 0 ? t('whyToday') : first.days === 1 ? t('whyTomorrow') : t('whyDays', { n: first.days });
  return `${when}, ${first.goal ? t('whyGoal', { n: fmtNum(first.need), g: first.goal }) : t('whyPass', { n: fmtNum(first.need) })}`;
}

export function Season({ rows, first }) {
  const hue = useHues();
  return (
    <ol class="season">
      {rows.map(({ id, name, course, exam, later, needs, taken }, i) => (
        <li key={id} class={'hue' + (first?.id === id ? ' first-up' : '')} style={{ '--h': hue(course?.id ?? exam.enrollId), '--i': i }}>
          {first?.id === id && (
            <p class="prepare">
              <strong>{t('prepareFirst')}</strong> <span>{why(first)}</span>
            </p>
          )}
          {exam ? <Leaf date={exam.at} month={monthShort(exam.at)} /> : <span class="leaf none" aria-hidden="true" />}
          <div class="what">
            {course ? <A href={'/card?course=' + id}>{name}</A> : <strong>{name}</strong>}
            {exam ? (
              <>
                <small>
                  {clock(exam.start)}, {exam.type}
                </small>
                <ExamPlace e={exam} />
              </>
            ) : (
              !taken && needs.state !== 'done' && needs.state !== 'noFinal' && <small>{t('noDateYet')}</small>
            )}
            {later.map((e) => (
              <small key={e.id}>
                {fmtDate(e.at)}, {clock(e.start)}, {e.type}
              </small>
            ))}
          </div>
          {course && (
            <div class="needs">
              <Ruler course={course} goal={needs.target?.goal} />
              <small>{t('pointsNow', { n: fmtNum(needs.earned) })}</small>
              <Needs course={course} needs={needs} taken={taken} />
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}
