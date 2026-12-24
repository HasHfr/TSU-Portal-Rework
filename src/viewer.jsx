// Opens files on top of the page. The portal sends everything as a download, so the
// file is fetched first and its real type is read from its first bytes, never from its name.
import { useEffect, useState } from 'preact/hooks';
import { getFile } from './api.js';
import { t } from './i18n.js';
import { Dialog } from './ui.jsx';

let current = null;
const subs = new Set();
export function showFile(file) {
  current = file;
  subs.forEach((fn) => fn(file));
}

const KINDS = [
  ['application/pdf', 'pdf', [0x25, 0x50, 0x44, 0x46]],
  ['image/png', 'png', [0x89, 0x50, 0x4e, 0x47]],
  ['image/jpeg', 'jpg', [0xff, 0xd8, 0xff]],
];
// Anything else, web pages included, is only offered as a download.
export function kindOf(bytes) {
  const hit = KINDS.find(([, , magic]) => magic.every((b, i) => bytes[i] === b));
  return hit ? { type: hit[0], ext: hit[1] } : { type: 'application/octet-stream', ext: null };
}

function save(href, name) {
  const a = Object.assign(document.createElement('a'), { href, download: name });
  a.click();
}

export function Viewer() {
  const [file, setFile] = useState(current);
  useEffect(() => {
    subs.add(setFile);
    const shut = () => showFile(null); // going back closes the file, too
    addEventListener('popstate', shut);
    return () => {
      subs.delete(setFile);
      removeEventListener('popstate', shut);
    };
  }, []);
  return file && <Open key={file.url} {...file} />;
}

function Open({ url, name }) {
  const [state, set] = useState({ wait: true });
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let href;
    let kept = false;
    const stop = new AbortController();
    set({ wait: true });
    getFile(url, stop.signal).then(
      (bytes) => {
        if (stop.signal.aborted) return;
        const { type, ext } = kindOf(bytes);
        href = URL.createObjectURL(new Blob([bytes], { type }));
        const full = ext && !new RegExp(`\\.${ext === 'jpg' ? 'jpe?g' : ext}$`, 'i').test(name) ? `${name}.${ext}` : name;
        set({ href, ext, name: full, keep: () => (kept = true) });
      },
      (error) => stop.signal.aborted || set({ error }),
    );
    return () => {
      stop.abort();
      if (href && !kept) URL.revokeObjectURL(href);
    };
  }, [url, tries]);
  const { href, ext, error } = state;
  // Some phone browsers have no PDF viewer of their own.
  const shown = href && (ext === 'pdf' ? navigator.pdfViewerEnabled !== false : ext);
  const close = () => showFile(null);
  return (
    <Dialog onClose={close} label={name} class={'viewer' + (href && !shown ? ' small' : '')}>
      <header>
        <h2>{name}</h2>
        <div>
          {shown && (
            <button
              type="button"
              class="btn small"
              onClick={() => {
                state.keep(); // the new tab still needs it after this one closes
                window.open(href, '_blank', 'noopener');
              }}
            >
              {t('newTab')}
            </button>
          )}
          {href && (
            <button type="button" class={'btn small' + (shown ? '' : ' main')} onClick={() => save(href, state.name)}>
              {t('download')}
            </button>
          )}
          <button type="button" class="btn small" autofocus onClick={close}>
            {t('close')}
          </button>
        </div>
      </header>
      {state.wait && (
        <div class="wait" role="status" aria-label={t('fileLoading')}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <i key={i} style={{ '--i': i }} />
          ))}
        </div>
      )}
      {error && (
        <div class="viewer-note" role="alert">
          <p>{t(error.message === 'offline' ? 'errOffline' : 'fileMissing')}</p>
          <button type="button" class="btn" onClick={() => setTries(tries + 1)}>
            {t('retry')}
          </button>
        </div>
      )}
      {href && !shown && <p class="viewer-note">{t(ext === 'pdf' ? 'filePdfNo' : 'fileOther')}</p>}
      {shown && (ext === 'pdf' ? <iframe src={href} title={name} /> : <div class="viewer-image"><img src={href} alt={name} /></div>)}
    </Dialog>
  );
}
