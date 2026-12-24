// Settings live in Violentmonkey's storage. The portal wipes localStorage on
// every sign-in and language change, so anything we want to keep can't go there.
const gm = typeof GM_getValue === 'function' && typeof GM_setValue === 'function';

export function read(key, fallback) {
  try {
    const raw = gm ? GM_getValue(key, null) : localStorage.getItem('tp-set:' + key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function write(key, value) {
  const raw = JSON.stringify(value);
  if (gm) GM_setValue(key, raw);
  else localStorage.setItem('tp-set:' + key, raw);
}

export function currentUser() {
  try {
    return JSON.parse(localStorage.getItem('currentUser'));
  } catch {
    return null;
  }
}

// Scoped to one student, so two people sharing a computer don't mix goals or tasks.
export const studentKey = (name) => `${currentUser()?.student?.studentId ?? 'anon'}:${name}`;
