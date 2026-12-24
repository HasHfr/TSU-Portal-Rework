// The first thing a new student sees: language, look and alerts, over the living sky.
// Each choice is saved at once, and the step too, because a new language reloads the page.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Alerts } from './alerts.jsx';
import { switchLanguage } from './api.js';
import { finishWelcome, intro, STOPS } from './guide.jsx';
import { langId, t } from './i18n.js';
import { transition } from './motion.jsx';
import { Colours, LANGUAGES, LanguageFailed, Motion, Theme } from './settings.jsx';
import { currentUser, write } from './store.js';

const STEPS = ['language', 'look', 'alerts', 'ready'];
const TITLES = [['hello', 'welcomeLede'], ['welcomeLook', 'welcomeLookLede'], ['welcomeAlerts', 'welcomeAlertsLede'], ['welcomeReady', 'welcomeReadyLede']];

export function Welcome() {
  const [i, setI] = useState(() => Math.min(intro()?.step ?? 0, STEPS.length - 1));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(null);
  const box = useRef();
  const h1 = useRef();
  const step = STEPS[i];
  const to = (n) => {
    write('intro', { step: n });
    transition(() => setI(n), n > i ? 'forward' : 'back');
  };
  useEffect(() => {
    if (!intro()) write('intro', { step: 0 });
    document.title = 'TSU';
  }, []);
  const first = useRef(true);
  useEffect(() => {
    if (!first.current) h1.current.focus({ preventScroll: true });
    first.current = false;
    scrollTo(0, 0);
  }, [i]);
  // Here the sky fills the whole screen. The first page then sets its own height.
  useLayoutEffect(() => {
    const fit = () => document.documentElement.style.setProperty('--hero-h', box.current.offsetHeight + 'px');
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const choose = (id) => {
    if (id === langId()) return to(1);
    setBusy(true);
    setFailed(null);
    write('intro', { step: 1 });
    switchLanguage(id).catch((e) => {
      write('intro', { step: 0 });
      setBusy(false);
      setFailed(e.message);
    });
  };
  const [title, lede] = TITLES[i];
  return (
    <div class="welcome" ref={box} role="main">
      <header class="hero-in">
        <h1 ref={h1} tabIndex={-1}>
          {t(title, { name: currentUser().firstName })}
        </h1>
        <p class="lede">{t(lede, { n: STOPS.length })}</p>
      </header>
      <div class="welcome-panel" data-step={step}>
        {step === 'language' && (
          <>
            <h2>
              <span lang="ka">აირჩიე ენა</span> <span lang="en">Choose your language</span>
            </h2>
            <div class="choices">
              {LANGUAGES.map(([id, name, more]) => (
                <button key={id} type="button" disabled={busy} aria-current={id === langId() ? 'true' : undefined} onClick={() => choose(id)} {...more}>
                  <strong>{name}</strong>
                </button>
              ))}
            </div>
            {failed && <LanguageFailed why={failed} />}
          </>
        )}
        {step === 'look' && (
          <div class="settings">
            <Theme />
            <Colours />
            <Motion />
          </div>
        )}
        {step === 'alerts' && <Alerts />}
        {step === 'ready' && (
          <div class="ends">
            <button type="button" class="btn main" onClick={() => finishWelcome(true)}>
              {t('tourStart')}
            </button>
            <button type="button" class="btn" onClick={() => finishWelcome(false)}>
              {t('toPortal')}
            </button>
          </div>
        )}
        <div class="welcome-end">
          <div class="steps" role="img" aria-label={t('stepOf', { i: i + 1, n: STEPS.length })}>
            {STEPS.map((s, n) => (
              <i key={s} class={n <= i ? 'on' : ''} />
            ))}
          </div>
          {i > 0 && (
            <button type="button" class="btn" onClick={() => to(i - 1)}>
              {t('back')}
            </button>
          )}
          {step === 'language' && (
            <button type="button" class="link" onClick={() => finishWelcome(false)}>
              {t('skipSetup')}
            </button>
          )}
          {(step === 'look' || step === 'alerts') && (
            <button type="button" class="btn main" onClick={() => to(i + 1)}>
              {t('next')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
