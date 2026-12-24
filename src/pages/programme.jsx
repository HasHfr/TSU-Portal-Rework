import { useMemo, useState } from 'preact/hooks';
import { useQuery } from '../api.js';
import { courses, fileUrl, programme, syllabus } from '../queries.js';
import { load } from '../api.js';
import { t } from '../i18n.js';
import { Classic, Fail, Load } from '../ui.jsx';
import { Shell } from '../shell.jsx';
import { useRoute } from '../router.jsx';
import { currentUser } from '../store.js';

const subjectsOf = (m) => m.children.flatMap((c) => (c.subject ? [c] : subjectsOf(c)));
const same = (a, b) => a.toLowerCase().replace(/\s+/g, '') === b.toLowerCase().replace(/\s+/g, '');

function SyllabusButton({ id }) {
  const [state, set] = useState(null);
  const open = () => load(syllabus(id)).then(set, (error) => set({ error }));
  if (state?.error) return <Fail q={{ key: 'syllabus', error: state.error, refresh: open }} />;
  if (state?.length) return state.map((d) => <a key={d.id} href={fileUrl(d.id)} target="_blank" rel="noopener">{d.name}</a>);
  if (state) return <small>{t('noSyllabus')}</small>;
  return (
    <button type="button" class="link" onClick={open}>
      {t('syllabus')}
    </button>
  );
}

// One spine per five credits: filled when done, lit when being taken now.
function Shelf({ m, taking }) {
  const n = Math.max(1, Math.round((m.credits || 5) / 5));
  const done = Math.round(m.doneCredits / 5);
  const now = subjectsOf(m).filter((s) => !s.done && taking.some((c) => same(c.name, s.name))).reduce((k, s) => k + Math.max(1, Math.round((s.credits || 5) / 5)), 0);
  return (
    <span class="shelf" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <i key={i} class={i < done ? 'done' : i < done + now ? 'now' : ''} style={{ '--i': i, '--tall': 66 + ((i * 37 + n * 11) % 5) * 8 + '%' }} />
      ))}
    </span>
  );
}

function Module({ m, match, taking, open }) {
  const all = subjectsOf(m);
  const hits = all.filter(match);
  if (open && !hits.length) return null;
  return (
    <details class="module" open={open || undefined}>
      <summary>
        <span class="mod-name">
          {m.name}
          <small>
            {t('creditsDone', { a: m.doneCredits, b: m.credits })}, {t('subjectsN', { n: open ? hits.length : all.length })}
          </small>
        </span>
        <Shelf m={m} taking={taking} />
      </summary>
      {m.oneOf && <p class="hint">{t('oneOf')}</p>}
      <ul class="subjects">
        {hits.map((s) => {
          const now = taking.some((c) => same(c.name, s.name));
          return (
            <li key={s.id} class={s.done ? 'done' : now ? 'taking' : ''}>
              <span>{s.name}</span>
              {(s.done || now) && <em>{t(s.done ? 'doneSubject' : 'takingNow')}</em>}
              <small>{[t('creditsN', { n: s.credits }), s.semester && t('recommended', { n: s.semester }), s.season].filter(Boolean).join(', ')}</small>
              {s.syllabusId && <SyllabusButton id={s.syllabusId} />}
            </li>
          );
        })}
      </ul>
    </details>
  );
}

export function Programme() {
  const { query } = useRoute();
  const q = useQuery(programme(true));
  const hasMinor = currentUser()?.student?.secondaryStudyProgramID != null;
  const minor = useQuery(hasMinor ? programme(false) : null);
  const mine = useQuery(courses);
  const taking = (mine.data ?? []).filter((c) => c.current);
  const [text, setText] = useState(query.q ?? '');
  const [sem, setSem] = useState('');
  const modules = q.data?.modules ?? [];
  const need = modules.reduce((s, m) => s + (m.credits || 0), 0);
  const done = modules.reduce((s, m) => s + Math.min(m.doneCredits, m.credits || 0), 0);
  const semesters = useMemo(() => [...new Set(modules.flatMap(subjectsOf).map((s) => s.semester).filter(Boolean))].sort((a, b) => a - b), [q.data]);
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const match = (s) => words.every((w) => s.name.toLowerCase().includes(w)) && (!sem || String(s.semester) === sem);
  const filtering = words.length > 0 || !!sem;
  const none = filtering && !modules.some((m) => subjectsOf(m).some(match));
  return (
    <Shell
      title={q.data?.name || t('program')}
      relies={[mine]}
      lede={need ? `${t('creditsDone', { a: done, b: need })}. ${t('creditsLeft', { n: need - done })}.` : null}
      band={
        need > 0 && (
          <div class="degree" aria-hidden="true">
            {modules.map((m) => (
              <div key={m.id} style={{ flexGrow: m.credits || 1 }}>
                <i>
                  <i style={{ width: Math.min(100, (m.doneCredits / (m.credits || 1)) * 100) + '%' }} />
                </i>
                <span>{m.name}</span>
              </div>
            ))}
          </div>
        )
      }
    >
      <Load q={q} rows={5}>
        {() => (
          <>
            <section class="panel">
            <div class="filters">
              <input type="search" value={text} aria-label={t('findSubject')} placeholder={t('findSubject')} onInput={(e) => setText(e.currentTarget.value)} />
              {semesters.length > 1 && (
                <select aria-label={t('semester')} value={sem} onChange={(e) => setSem(e.currentTarget.value)}>
                  <option value="">{t('allSemesters')}</option>
                  {semesters.map((s) => (
                    <option key={s} value={s}>
                      {t('onlySemester', { n: s })}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {none && <p class="empty">{t('noMatches')}</p>}
            {modules.map((m) => (
              <Module key={m.id + (filtering ? 'f' : '')} m={m} match={match} taking={taking} open={filtering} />
            ))}
            </section>
          </>
        )}
      </Load>
      <section class="panel">
        <h2>{t('minor')}</h2>
        {hasMinor ? (
          <Load q={minor}>{(p) => p.modules.map((m) => <Module key={m.id} m={m} match={() => true} taking={taking} />)}</Load>
        ) : (
          <div class="service">
            <p>{t('minorNone')}</p>
            <Classic path="/program">{t('minorChoose')}</Classic>
          </div>
        )}
      </section>
    </Shell>
  );
}
