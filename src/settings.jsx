// Colour, language, theme and animation. Used in the menu and on the welcome screen.
import { useState } from 'preact/hooks';
import { switchLanguage } from './api.js';
import { langId, t } from './i18n.js';
import { COLOURS, facultyColour, hexOf, setLook, useLook } from './look.js';
import { Segment, transition } from './motion.jsx';
import { read, write } from './store.js';

export const LANGUAGES = [[1, 'ქართული', { lang: 'ka' }], [2, 'English', { lang: 'en' }]];

export function applyTheme(mode = read('theme', 'auto')) {
  if (mode === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = mode;
}

// Reveals a new look in a circle from where it was picked.
function reveal(e, update) {
  const box = e.currentTarget.getBoundingClientRect();
  const root = document.documentElement.style;
  root.setProperty('--at-x', (e.clientX || box.left + box.width / 2) + 'px');
  root.setProperty('--at-y', (e.clientY || box.top + box.height / 2) + 'px');
  transition(update, 'theme');
}

export function Colours() {
  const { colour } = useLook();
  const own = !COLOURS[colour] && colour !== 'faculty';
  const name = own ? t('colourOwn') : t('colour_' + colour);
  return (
    <fieldset>
      <legend>
        {t('colour')}: {name}
      </legend>
      <div class="colours">
        {['faculty', ...Object.keys(COLOURS)].map((id) => (
          <button
            key={id}
            type="button"
            aria-label={t('colour_' + id)}
            title={t('colour_' + id)}
            aria-pressed={colour === id}
            style={{ '--dot': id === 'faculty' ? facultyColour() : COLOURS[id] }}
            onClick={(e) => reveal(e, () => setLook('colour', id))}
          />
        ))}
        <label class={own ? 'own on' : 'own'} style={own ? { '--dot': colour } : undefined} title={t('colourOwn')}>
          <input type="color" aria-label={t('colourOwn')} value={hexOf(colour)} onInput={(e) => setLook('colour', e.currentTarget.value)} />
        </label>
      </div>
    </fieldset>
  );
}

export function Language() {
  const [failed, setFailed] = useState(null);
  const lang = langId();
  return (
    <fieldset>
      <legend>{t('language')}</legend>
      <Segment
        label={t('language')}
        value={lang}
        options={LANGUAGES}
        onChange={(id) => switchLanguage(id).catch((e) => setFailed(e.message))}
      />
      {failed && <LanguageFailed why={failed} />}
    </fieldset>
  );
}
export const LanguageFailed = ({ why }) => <p role="alert">{t(why === 'offline' ? 'errOffline' : 'errServer')}</p>;

export function Theme() {
  const [theme, setTheme] = useState(read('theme', 'auto'));
  return (
    <fieldset>
      <legend>{t('theme')}</legend>
      <Segment
        label={t('theme')}
        value={theme}
        options={[['auto', t('themeAuto')], ['light', t('themeLight')], ['dark', t('themeDark')]]}
        onChange={(id, e) => {
          write('theme', id);
          reveal(e, () => {
            setTheme(id);
            applyTheme(id);
          });
        }}
      />
    </fieldset>
  );
}

export function Motion() {
  const { motion } = useLook();
  return (
    <fieldset>
      <legend>{t('motion')}</legend>
      <Segment label={t('motion')} value={motion} options={[['lively', t('motionLively')], ['minimal', t('motionMinimal')]]} onChange={(id) => setLook('motion', id)} />
      <small>{t('motionHint')}</small>
    </fieldset>
  );
}

export const Settings = () => (
  <div class="settings">
    <Colours />
    <Language />
    <Theme />
    <Motion />
  </div>
);
