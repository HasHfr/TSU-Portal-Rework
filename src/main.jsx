import { render } from 'preact';
import css from './styles.css';
import loginCss from './login.css';
import { boot } from './boot.js';
import { langId, t } from './i18n.js';
import { useRoute } from './router.jsx';
import { Sky } from './sky.jsx';
import { applyLook, useLook } from './look.js';
import { startWatch } from './watch.js';
import { applyTheme } from './settings.jsx';
import { Guide, useGuide } from './guide.jsx';
import { Viewer } from './viewer.jsx';
import { Welcome } from './welcome.jsx';
import { Today } from './pages/today.jsx';
import { Schedule } from './pages/schedule.jsx';
import { Scores } from './pages/scores.jsx';
import { Course } from './pages/course.jsx';
import { Programme } from './pages/programme.jsx';
import { MailPage } from './pages/mail.jsx';
import { Finance } from './pages/finance.jsx';
import { Notices, Profile, Services } from './pages/rest.jsx';

function Page() {
  const { path, query } = useRoute();
  if (path === '/schedule') return <Schedule />;
  if (path === '/card') return query.course ? <Course id={query.course} /> : <Scores />;
  if (path === '/program') return <Programme key={query.q} />;
  if (path === '/mail') return <MailPage />;
  if (path === '/finance') return <Finance />;
  if (path === '/profile') return <Profile />;
  if (['/notice', '/registration', '/mobility', '/quiz', '/regS'].includes(path)) return <Services />;
  if (query.view === 'notices') return <Notices />;
  return <Today />;
}

function App() {
  const at = useGuide();
  useLook(); // course colours follow the chosen one, so a change redraws the page
  return (
    <>
      <Sky />
      {at === 'welcome' ? <Welcome /> : <Page />}
      <Guide />
      <Viewer />
    </>
  );
}

boot({
  css,
  loginCss,
  look: applyLook,
  watch: startWatch,
  returnLabel: () => t('newPortal'),
  mount(el) {
    document.documentElement.lang = langId() === 1 ? 'ka' : 'en';
    applyLook();
    applyTheme();
    render(<App />, el);
  },
});
