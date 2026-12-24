import { useEffect, useRef, useState } from 'preact/hooks';
import { useQuery } from '../api.js';
import { deadlines, imageUrl, notice, notices, profile, services } from '../queries.js';
import { hasText, safeUrl } from '../html.js';
import { fmtDate, monthShort, t } from '../i18n.js';
import { Classic, Fail, FileLink, Html, Leaf, Load } from '../ui.jsx';
import { still } from '../motion.jsx';
import { Shell } from '../shell.jsx';
import { useRoute } from '../router.jsx';
import { Archive, useArchive } from '../archive.jsx';

/* Notices */

function NoticeItem({ n, focus, archive }) {
  const [open, setOpen] = useState(focus);
  const full = useQuery(open ? notice(n.id) : null);
  const ref = useRef();
  useEffect(() => {
    if (focus) ref.current.scrollIntoView({ block: 'center' });
  }, []);
  const rich = full.data && hasText(full.data.html);
  return (
    <li ref={ref} class={'post' + (focus ? ' focus' : '') + (n.kind === 'guide' ? ' guide' : '')}>
      {n.kind === 'news' && <Leaf date={new Date(n.date)} month={monthShort(new Date(n.date))} />}
      <div>
        <h3>{n.title}</h3>
        {rich ? <Html html={full.data.html} /> : n.text && <Html html={n.text.replace(/&/g, '&amp;').replace(/</g, '&lt;')} />}
        {full.error && !full.data && <Fail q={full} />}
        <div class="row">
          {!open && (
            <button type="button" class="link" onClick={() => setOpen(true)}>
              {t('readMore')}
            </button>
          )}
          {n.link && safeUrl(n.link) && (
            <a href={safeUrl(n.link)} target="_blank" rel="noopener noreferrer">
              {t('openLink')}
            </a>
          )}
          {n.files.map((f) => (
            <FileLink key={f.id} {...f} />
          ))}
          <button type="button" class="link put" onClick={() => archive.put(n, !archive.has(n))}>
            {t(archive.has(n) ? 'fromArchive' : 'toArchive')}
          </button>
        </div>
      </div>
    </li>
  );
}

export function Notices() {
  const q = useQuery(notices);
  const { query } = useRoute();
  const archive = useArchive();
  const Posts = ({ list }) => (
    <ul class="posts">
      {list.map((n) => (
        <NoticeItem key={n.id} n={n} focus={String(n.id) === query.id} archive={archive} />
      ))}
    </ul>
  );
  return (
    <Shell title={t('notices')}>
      <Load q={q} rows={6}>
        {(data) => {
          const all = [...data].sort((a, b) => b.date.localeCompare(a.date));
          const old = all.filter(archive.has);
          const of = (kind) => all.filter((n) => n.kind === kind && !old.includes(n));
          return (
            <>
              <section class="panel">
                <h2>{t('noticeNews')}</h2>
                {of('news').length ? Posts({ list: of('news') }) : <p class="empty">{t('noNews')}</p>}
              </section>
              {of('guide').length > 0 && (
                <section class="panel">
                  <h2>{t('noticeGuide')}</h2>
                  {Posts({ list: of('guide') })}
                </section>
              )}
              <Archive count={old.length} open={old.some((n) => String(n.id) === query.id)}>
                {() => (
                  <>
                    <p class="hint">{t('archiveHint')}</p>
                    {Posts({ list: old })}
                  </>
                )}
              </Archive>
            </>
          );
        }}
      </Load>
    </Shell>
  );
}

/* Services: things you start rarely, with their current state */

export function Services() {
  const q = useQuery(services);
  const dq = useQuery(deadlines);
  const procs = dq.data;
  const reg = procs?.find((p) => p.type === 1);
  const now = new Date();
  const regText = (open) =>
    open ? t('regOpen') : !reg ? t('regClosed') : new Date(reg.start) > now ? t('regOpens', { date: fmtDate(new Date(reg.start)) }) : new Date(reg.end) < now ? t('regClosedSince', { date: fmtDate(new Date(reg.end)) }) : t('regClosed');
  const Item = ([key, text, on, path, action]) => (
    <li key={key} class="service">
      <div>
        <h2>{t(key)}</h2>
        <p>{text}</p>
      </div>
      <Classic path={path} class={on ? 'btn main' : 'btn'}>
        {on && action ? t(action) : undefined}
      </Classic>
    </li>
  );
  return (
    <Shell title={t('services')} relies={[dq]}>
      <Load q={q} rows={4}>
        {(s) => {
          const soon = reg && new Date(reg.start) > now;
          const rows = [
            ['registration', regText(s.registration), s.registration, '/registration', 'chooseCourses', soon],
            ['certificates', t(s.certificates ? 'certSome' : 'certNone'), s.certificates > 0, '/notice'],
            ['mobility', t(s.mobility ? 'mobOpen' : 'mobClosed'), s.mobility, '/mobility'],
            ['quizzes', t(s.quizzes ? 'quizWaiting' : 'quizNone'), s.quizzes > 0, '/quiz'],
          ];
          const live = rows.filter((x) => x[2] || x[5]);
          const shut = rows.filter((x) => !live.includes(x));
          return (
            <>
              <ul class="panel services">{[...live, ['password', t('passwordNote'), false, '/']].map(Item)}</ul>
              <Archive count={shut.length} title={t('notNow')}>
                {() => <ul class="services">{shut.map(Item)}</ul>}
              </Archive>
            </>
          );
        }}
      </Load>
    </Shell>
  );
}

/* Profile */

const Row = ({ k, children }) =>
  children ? (
    <div>
      <dt>{t(k)}</dt>
      <dd>{children}</dd>
    </div>
  ) : null;

function Secret({ value }) {
  const [on, set] = useState(false);
  return (
    <>
      {on ? value : '•'.repeat(Math.max(0, value.length - 3)) + value.slice(-3)}{' '}
      <button type="button" class="link" onClick={() => set(!on)}>
        {t(on ? 'hide' : 'show')}
      </button>
    </>
  );
}

// The student card tips towards the pointer, like the real thing in your hand.
function IdCard({ p, s }) {
  const ref = useRef();
  const tip = (e) => {
    if (e.pointerType !== 'mouse' || still()) return;
    const r = ref.current.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    ref.current.style.cssText = `--rx:${(0.5 - y) * 14}deg;--ry:${(x - 0.5) * 18}deg;--gx:${x * 100}%;--gy:${y * 100}%`;
  };
  return (
    <div class="id-wrap" onPointerMove={tip} onPointerLeave={() => (ref.current.style.cssText = '')}>
      <div class="id-card" ref={ref}>
        <header>
          <img src="/Logo_ge.png" alt="" width="36" height="36" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
          <span>{t('tsu')}</span>
        </header>
        {p.profileImageId ? <img class="face-photo" src={imageUrl(p.profileImageId)} alt="" /> : <span class="face-photo">{p.defaultFirstName?.slice(0, 1)}</span>}
        <div>
          <strong>
            {p.defaultFirstName} {p.defaultLastName}
          </strong>
          <span>{s.primaryStudyProgramName}</span>
          <span>{s.fakulty}</span>
        </div>
        <footer>
          <span>{s.studyLevel}</span>
          <b>{s.studentCode || s.studId}</b>
        </footer>
      </div>
    </div>
  );
}

export function Profile() {
  const q = useQuery(profile);
  const p = q.data?.person;
  const s = q.data?.student;
  const extra = p?.personEditionData;
  return (
    <Shell
      title={p ? `${p.defaultFirstName} ${p.defaultLastName}` : t('profile')}
      lede={s && [s.primaryStudyProgramName, s.fakulty].filter(Boolean).join('. ')}
      tools={<Classic path="/profile">{t('editClassic')}</Classic>}
    >
      <Load q={q} rows={8}>
        {(d) => (
          <div class="profile">
            <IdCard p={p} s={s} />
            <div class="stack">
              <section class="panel">
                <h2>{t('studies')}</h2>
                <dl class="rows">
                  <Row k="studentId">{s.studentCode || s.studId}</Row>
                  <Row k="faculty">{s.fakulty}</Row>
                  <Row k="level">{s.studyLevel}</Row>
                  <Row k="mainProgram">{s.primaryStudyProgramName}</Row>
                  <Row k="minor">{s.secondaryStudyProgramName}</Row>
                  <Row k="semester">{s.semester}</Row>
                  <Row k="status">{s.studyStatus}</Row>
                </dl>
              </section>
              <section class="panel">
                <h2>{t('contacts')}</h2>
                <dl class="rows">
                  <Row k="email">{p.email}</Row>
                  <Row k="uniEmail">{p.schoolEmail}</Row>
                  <Row k="phone">{p.phone}</Row>
                  <Row k="address">{extra?.realAddress}</Row>
                  <Row k="legalAddress">{extra?.passportAddress}</Row>
                </dl>
              </section>
              <section class="panel">
                <h2>{t('personal')}</h2>
                <dl class="rows">
                  <Row k="latinName">{[p.firstNameEn, p.lastNameEn].filter(Boolean).join(' ')}</Row>
                  <Row k="birthday">{p.birthDay && fmtDate(new Date(p.birthDay))}</Row>
                  <Row k="personalNo">{p.personNumber && <Secret value={p.personNumber} />}</Row>
                </dl>
              </section>
              <Archive count={d.personOrders?.length} title={t('orders')}>
                {() => (
                  <ul class="plain">
                    {d.personOrders.map((o) => (
                      <li key={o.id}>
                        <strong>{o.orderCategoryName}</strong>
                        <small>
                          {[o.orderNumber && t('orderNo', { n: o.orderNumber }), o.orderDate && fmtDate(new Date(o.orderDate))].filter(Boolean).join(', ')}
                        </small>
                      </li>
                    ))}
                  </ul>
                )}
              </Archive>
            </div>
          </div>
        )}
      </Load>
    </Shell>
  );
}
