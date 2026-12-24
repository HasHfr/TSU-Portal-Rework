import { useQuery } from '../api.js';
import { finance, payments } from '../queries.js';
import { fmtDate, fmtMoney, t } from '../i18n.js';
import { Classic, Load } from '../ui.jsx';
import { Count } from '../motion.jsx';
import { Shell } from '../shell.jsx';
import { Archive } from '../archive.jsx';

function Session({ s }) {
  const q = useQuery(payments(s.id));
  const pct = (n) => (s.charge ? Math.min(100, (n / s.charge) * 100) : 0) + '%';
  return (
    <article class="panel bill">
      <header>
        <h2>
          {s.year} {s.semester}
          <small>{s.type}</small>
        </h2>
        <b>
          <Count value={s.charge} format={(n) => fmtMoney(n, s.currency)} />
        </b>
      </header>
      <div class="money-bar" aria-hidden="true">
        <i class="grant" style={{ width: pct(s.grant) }} />
        <i class="paid" style={{ width: pct(s.paid) }} />
      </div>
      <dl>
        <div class="k-grant">
          <dt>{t('coveredBy')}</dt>
          <dd>{fmtMoney(s.grant, s.currency)}</dd>
        </div>
        <div class="k-paid">
          <dt>{t('paidBy')}</dt>
          <dd>{fmtMoney(s.paid, s.currency)}</dd>
        </div>
        <div>
          <dt>{t('left')}</dt>
          <dd class={s.left > 0 ? 'due' : ''}>{fmtMoney(s.left, s.currency)}</dd>
        </div>
      </dl>
      <Load q={q} rows={1}>
        {(p) => (
          <>
            {p.plan && (
              <p class="hint">
                {t('installments')} <Classic path="/finance" class="link" />
              </p>
            )}
            {p.list.length > 0 && (
              <>
                <h3>{t('payments')}</h3>
                <ul class="plain">
                  {p.list.map((x) => (
                    <li key={x.id} class="money">
                      <span>
                        {x.from}
                        <small>{fmtDate(new Date(x.date))}</small>
                      </span>
                      <b>{fmtMoney(x.amount, x.currency)}</b>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </Load>
    </article>
  );
}

// Earlier semesters with nothing left to pay. The newest one always stays in view.
const settled = (d, s) => s.left <= 0 && s.id !== Math.max(...d.sessions.map((x) => x.id));

export function Finance() {
  const q = useQuery(finance);
  return (
    <Shell title={t('finance')} lede={q.data && (q.data.debt > 0 ? t('owed', { n: fmtMoney(q.data.debt) }) : t('paidUp'))}>
      <Load q={q}>
        {(d) => (
          <div class="split">
            <div class="stack">
              {d.sessions.length ? d.sessions.filter((s) => !settled(d, s)).map((s) => <Session key={s.id} s={s} />) : <p class="empty panel">{t('noCharges')}</p>}
              <Archive count={d.sessions.filter((s) => settled(d, s)).length} title={t('paidBills')}>
                {() => d.sessions.filter((s) => settled(d, s)).map((s) => <Session key={s.id} s={s} />)}
              </Archive>
            </div>
            <section class="aside panel" aria-labelledby="g-h">
              <h2 id="g-h">{t('grants')}</h2>
              {d.grants.length ? (
                <ul class="plain">
                  {d.grants.map((g) => (
                    <li key={g.id}>
                      <strong>{g.name}</strong>
                      <span>
                        {fmtMoney(g.amount, g.currency)} {t('perSemester')}
                      </span>
                      <small>{[g.status, g.total && t('semestersLeft', { a: g.left, b: g.total })].filter(Boolean).join(', ')}</small>
                    </li>
                  ))}
                </ul>
              ) : (
                <p class="empty">{t('noGrants')}</p>
              )}
            </section>
          </div>
        )}
      </Load>
    </Shell>
  );
}
