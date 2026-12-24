import { useEffect, useState } from 'preact/hooks';
import { Paperclip } from 'lucide-preact';
import { load, useQuery } from '../api.js';
import { mailbox, message, PAGE, unread } from '../queries.js';
import { hasText } from '../html.js';
import { fmtDate, fmtDay, t } from '../i18n.js';
import { Classic, Fail, FileLink, Html, Load } from '../ui.jsx';
import { Segment } from '../motion.jsx';
import { Shell } from '../shell.jsx';
import { A, go, useRoute } from '../router.jsx';

// Same person, same colour.
const hueOf = (s) => [...s].reduce((h, c) => (h * 31 + c.codePointAt(0)) % 360, 7);
const Face = ({ who }) => (
  <span class="face hue" style={{ '--h': hueOf(who) }} aria-hidden="true">
    {who.trim().slice(0, 1)}
  </span>
);

function Reader({ m, sent }) {
  const q = useQuery(message(m));
  useEffect(() => {
    if (q.data && !m.read) load(unread, true).catch(() => {});
  }, [!!q.data]);
  return (
    <article class="panel letter" aria-labelledby="letter-h">
      <A class="btn small only-narrow" href={sent ? '/mail?box=sent' : '/mail'} keepScroll>
        {t('back')}
      </A>
      <h2 id="letter-h">{m.subject || t('noSubject')}</h2>
      <div class="sender">
      <Face who={m.who} />
      <p class="from">
        <strong>{m.who}</strong>
        {m.role && <span>{m.role}</span>}
        {m.course && <span>{m.course}</span>}
        <time dateTime={m.date}>{fmtDay(new Date(m.date))}</time>
      </p>
      </div>
      <Load q={q}>
        {(d) => (
          <>
            {hasText(d.html) ? <Html html={d.html} /> : <p class="empty">{t('noText')}</p>}
            {d.files.length > 0 && (
              <>
                <h3>{t('attachments')}</h3>
                <ul class="plain">
                  {d.files.map((f, i) => (
                    <li key={f.id}>
                      <FileLink id={f.id} name={f.name || t('file', { n: i + 1 })} />
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </Load>
      {!sent && <Classic path="/mail">{t('replyClassic')}</Classic>}
    </article>
  );
}

export function MailPage() {
  const { query } = useRoute();
  const sent = query.box === 'sent';
  const dir = sent ? 2 : 1;
  const [type, setType] = useState('');
  const [text, setText] = useState('');
  const [more, setMore] = useState([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(null);
  const first = useQuery(mailbox(dir, 0, Number(type) || null));
  const all = useQuery(mailbox(dir, 0));
  useEffect(() => {
    setMore([]);
    setFailed(null);
  }, [dir, type]);
  useEffect(() => setType(''), [dir]);
  const items = [...(first.data?.items ?? []), ...more];
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = items.filter((m) => {
    const s = `${m.subject} ${m.who} ${m.course} ${m.type}`.toLowerCase();
    return words.every((w) => s.includes(w));
  });
  const current = items.find((m) => String(m.dataId) === query.m);
  const base = sent ? '/mail?box=sent' : '/mail?box=in';
  const loadMore = () => {
    setBusy(true);
    setFailed(null);
    load(mailbox(dir, items.length / PAGE, Number(type) || null))
      .then((r) => setMore((x) => [...x, ...r.items]), setFailed)
      .finally(() => setBusy(false));
  };
  return (
    <Shell
      title={t('mail')}
      tools={
        <>
          <Segment
            label={t('mail')}
            value={sent ? 'sent' : 'in'}
            options={[['in', t('inbox')], ['sent', t('sent')]]}
            onChange={(v) => go(v === 'in' ? '/mail' : '/mail?box=sent')}
          />
          <Classic path="/mail">{t('writeClassic')}</Classic>
        </>
      }
    >
      <div class={'mail' + (current ? ' reading' : '')}>
        <div class="panel letters">
          <div class="filters">
            <input type="search" value={text} placeholder={t('searchMail')} aria-label={t('searchMail')} onInput={(e) => setText(e.currentTarget.value)} />
            {all.data?.types.length > 1 && (
              <select aria-label={t('allTypes')} value={type} onChange={(e) => setType(e.currentTarget.value)}>
                <option value="">{t('allTypes')}</option>
                {all.data.types.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.count})
                  </option>
                ))}
              </select>
            )}
          </div>
          <Load q={first} rows={8}>
            {(d) => (
              <>
                {shown.length ? (
                  <ul>
                    {shown.map((m, i) => (
                      <li key={m.dataId + '-' + m.id} style={{ '--i': Math.min(i, 9) }}>
                        <A href={`${base}&m=${m.dataId}`} keepScroll class={m.read ? '' : 'new'} aria-current={m === current ? 'true' : undefined}>
                          <Face who={m.who} />
                          <span class="who">{m.who}</span>
                          <time dateTime={m.date}>{fmtDate(new Date(m.date))}</time>
                          <strong>{m.subject || t('noSubject')}</strong>
                          <small>
                            {m.important && <em>{t('important')}</em>}
                            {m.course || m.type}
                            {m.files && <Paperclip size={14} aria-label={t('attachments')} />}
                          </small>
                        </A>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p class="empty">{t('noMail')}</p>
                )}
                {failed && <Fail q={{ key: 'mail', error: failed, refresh: loadMore }} />}
                {!failed && items.length < d.count && (
                  <button type="button" class="btn" disabled={busy} onClick={loadMore}>
                    {t('loadMore')}
                  </button>
                )}
              </>
            )}
          </Load>
        </div>
        {current ? <Reader key={current.dataId} m={current} sent={sent} /> : <div class="pick">
            <p class="empty">{t('pickMessage')}</p>
          </div>}
      </div>
    </Shell>
  );
}
