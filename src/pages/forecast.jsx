// Where the GPA is heading, and the smallest change that reaches the one you want.
import { useState } from 'preact/hooks';
import { gpaForecast, gpaPlan } from '../domain.js';
import { fmtNum, t } from '../i18n.js';
import { Count, Segment } from '../motion.jsx';
import { read, studentKey, write } from '../store.js';

const STEP = 0.05;
const down = (n) => Math.floor(n / STEP + 1e-6) * STEP;

export function Forecast({ now, past, onPlan }) {
  const key = studentKey('gpaGoal');
  const [all, setAll] = useState(false);
  const [saved, setSaved] = useState(() => read(key, null));
  const before = all ? past : [];
  const f = gpaForecast(now, before);
  if (!f)
    return (
      <section class="panel" aria-labelledby="f-h">
        <h2 id="f-h">{t('forecast')}</h2>
        <p class="empty">{t('forecastLater')}</p>
      </section>
    );
  const top = down(f.high);
  // Without a choice of their own, the student starts a quarter point above the current pace.
  const goal = Math.min(top, saved ?? down(f.pace + 0.25));
  const plan = gpaPlan(f, goal) ?? [];
  const raised = plan.filter((p) => p.extra > 0);
  const at = (n) => (n / 4) * 100 + '%';
  return (
    <section class="panel forecast" aria-labelledby="f-h">
      <div class="sec-head">
        <h2 id="f-h">{t('forecast')}</h2>
        {past.length > 0 && <Segment label={t('forecast')} value={all} options={[[false, t('forecastNow')], [true, t('forecastAll')]]} onChange={setAll} />}
      </div>
      <div class="forecast-in">
        <div class="pace">
          <b>
            <Count value={f.pace} digits={2} />
          </b>
          <p>{t('forecastPace')}</p>
          <small>{t('forecastRange', { a: f.low.toFixed(2), b: f.high.toFixed(2) })}</small>
        </div>
        <div>
          <label class="gpa-goal">
            <span>
              {t('forecastGoal')} <strong>{goal.toFixed(2)}</strong>
            </span>
            <span class="gpa-scale" aria-hidden="true">
              <i class="can" style={{ left: at(f.low), right: `calc(100% - ${at(f.high)})` }} />
              <i class="at" style={{ left: at(f.pace) }} />
              <i class="want" style={{ left: at(goal) }} />
            </span>
            <input
              type="range"
              min={0}
              max={4}
              step={STEP}
              value={goal}
              aria-valuetext={goal.toFixed(2)}
              onInput={(e) => {
                const v = Math.min(top, Number(e.currentTarget.value));
                e.currentTarget.value = v;
                write(key, v);
                setSaved(v);
              }}
            />
            <span class="gpa-ticks" aria-hidden="true">
              {[0, 1, 2, 3, 4].map((n) => (
                <i key={n}>{n}</i>
              ))}
            </span>
          </label>
        </div>
      </div>
      <div class="way" aria-live="polite">
        {raised.length ? (
          <>
            <h3>{t('forecastWay')}</h3>
            <ul class="plain">
              {raised.map((p) => (
                <li key={p.id}>
                  <strong>{p.name}</strong>
                  <span>
                    {t('forecastRaise', { a: fmtNum(Math.round(p.projected)), b: p.to, letter: p.letter })}
                  </span>
                </li>
              ))}
            </ul>
            <button type="button" class="btn main" onClick={() => onPlan(Object.fromEntries(plan.map((p) => [p.id, p.to])))}>
              {t('forecastUse')}
            </button>
          </>
        ) : (
          <p>{t('forecastEnough')}</p>
        )}
      </div>
      <small>{t(f.guessed ? 'forecastHowSome' : 'forecastHow')}</small>
    </section>
  );
}
