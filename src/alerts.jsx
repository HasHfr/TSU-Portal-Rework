// The alert switches in the menu.
import { useEffect, useState } from 'preact/hooks';
import { t } from './i18n.js';
import { ALERTS, alertSettings, permission, setAlert, turnOn } from './watch.js';

const Switch = ({ label, on, onChange }) => (
  <label class="switch">
    <span>{label}</span>
    <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.currentTarget.checked, e.currentTarget)} />
  </label>
);

export function Alerts() {
  const [saved, setSaved] = useState(alertSettings);
  const [allowed, setAllowed] = useState(permission);
  const [asked, setAsked] = useState(false);
  // Follows a change made in the browser's own settings while the menu is open.
  useEffect(() => {
    let status;
    const on = () => setAllowed(permission());
    navigator.permissions?.query({ name: 'notifications' }).then((s) => (status = s).addEventListener('change', on), () => {});
    return () => status?.removeEventListener('change', on);
  }, []);
  const on = saved.on && allowed === 'granted';
  const main = async (want, box) => {
    if (want) {
      box.checked = false; // stays off until the browser agrees
      setAllowed(await turnOn());
      setAsked(true);
    } else setAlert('on', false);
    setSaved(alertSettings());
  };
  const problem = allowed === 'denied' ? 'alertsBlocked' : allowed === 'unsupported' ? 'alertsUnsupported' : allowed === 'default' && (asked || saved.on) ? 'alertsUnanswered' : null;
  return (
    <fieldset class="alerts">
      <legend>{t('alerts')}</legend>
      <Switch key={'on' + on} label={t('alertsOn')} on={on} onChange={main} />
      {problem && <p role="status">{t(problem)}</p>}
      {on && (
        <>
          {ALERTS.map((k) => (
            <Switch
              key={k}
              label={t('alert_' + k)}
              on={saved[k]}
              onChange={(v) => {
                setAlert(k, v);
                setSaved(alertSettings());
              }}
            />
          ))}
          <small>{t('alertsHint')}</small>
        </>
      )}
    </fieldset>
  );
}
