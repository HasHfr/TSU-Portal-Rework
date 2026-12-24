import { useEffect, useState, useCallback } from 'preact/hooks';
import { currentUser } from './store.js';
import { isClassic } from './boot.js';
import { mismatch } from './shape.js';

const CACHE = 'tp-cache:';
const memory = new Map();
const inflight = new Map();
const listeners = new Map();
let ended = false; // set on sign-out, so late responses can't refill the cache

// The message is one of: offline, expired, server, shape.
export class ApiError extends Error {}

// The portal answered, but not in the form we know. Showing it could be wrong or
// look empty, so pages show a message with a link to the classic portal instead.
export function unexpected(path, what) {
  console.warn(`TSU portal rework: unexpected answer from ${path}. ${what}`);
  return new ApiError('shape');
}

export function clearCache() {
  memory.clear();
  for (const k of Object.keys(localStorage)) if (k.startsWith(CACHE)) localStorage.removeItem(k);
}

export function endSession() {
  ended = true;
  clearCache();
  localStorage.removeItem('currentUser');
  location.replace('/login');
}

// Every call this file makes is a read, except signOut and switchLanguage below.
export async function post(path, body = {}) {
  let res;
  try {
    res = await fetch('/api/' + path, {
      method: 'POST',
      redirect: 'manual',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + (currentUser()?.token ?? ''),
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError('offline');
  }
  if (res.status === 401 || res.status === 403 || res.type === 'opaqueredirect') {
    // In the classic portal this only runs for alerts, and must not interrupt what the student is typing.
    if (!isClassic()) endSession();
    throw new ApiError('expired');
  }
  if (!res.ok) throw new ApiError('server');
  if (res.status === 204) return null;
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw unexpected(path, 'It is not JSON');
  }
}

// The portal's own file addresses, read as bytes instead of saved to disk.
export async function getFile(url, signal) {
  let res;
  try {
    res = await fetch(url, { redirect: 'manual', signal, headers: { Authorization: 'Bearer ' + (currentUser()?.token ?? '') } });
  } catch {
    throw new ApiError('offline');
  }
  // A web page here is an error or sign-in page, not a file.
  if (!res.ok || /^text\/html/i.test(res.headers.get('content-type') ?? '')) throw new ApiError('server');
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!bytes.length) throw new ApiError('server');
  return bytes;
}

// Reads something and makes sure it has the shape we rely on (see shape.js).
export async function ask(path, body, shape) {
  const value = await post(path, body);
  const what = mismatch(value, shape);
  if (what) throw unexpected(path, what);
  return value;
}

export async function signOut() {
  try {
    await post('Auth/Logout', null);
  } finally {
    ended = true;
    clearCache();
    localStorage.clear();
    location.replace('/login');
  }
}

// Same steps as the portal's own language switch.
export async function switchLanguage(id) {
  const user = await post('Auth/GetUserData', id);
  if (!user?.student) throw new ApiError('server');
  ended = true;
  clearCache();
  localStorage.clear();
  localStorage.setItem('currentUser', JSON.stringify(user));
  localStorage.setItem('language', String(user.student.studyLanguageId));
  location.reload();
}

const cacheKey = (key) => `${CACHE}${currentUser()?.student?.studentId}:${localStorage.getItem('language')}:${key}`;

function peek(key) {
  const k = cacheKey(key);
  if (memory.has(k)) return memory.get(k);
  try {
    const hit = JSON.parse(localStorage.getItem(k));
    if (hit) memory.set(k, hit);
    return hit;
  } catch {
    return null;
  }
}

// When the data now in the cache was fetched.
export const fetchedAt = (query) => peek(query.key)?.at;

export function load(query, force = false) {
  const k = cacheKey(query.key);
  const hit = peek(query.key);
  if (!force && hit && Date.now() - hit.at < query.ttl) return Promise.resolve(hit.value);
  if (inflight.has(k)) return inflight.get(k);
  const job = query
    .fetch()
    .then((value) => {
      if (ended) return value;
      const entry = { at: Date.now(), value };
      memory.set(k, entry);
      if (!query.volatile) {
        try {
          localStorage.setItem(k, JSON.stringify(entry));
        } catch {
          // Storage full: memory still has it for this visit.
        }
      }
      listeners.get(k)?.forEach((fn) => fn(value));
      return value;
    })
    .finally(() => inflight.delete(k));
  inflight.set(k, job);
  return job;
}

// Shows the last known data at once, then refreshes it if it is stale.
export function useQuery(query) {
  const key = query?.key;
  const [state, set] = useState({ key: null });
  const run = useCallback(
    (force) => {
      if (!query) return;
      load(query, force).then(
        (data) => set({ key, data }),
        (error) => set((s) => ({ key, data: s.key === key ? s.data ?? peek(key)?.value : peek(key)?.value, error })),
      );
    },
    [key],
  );
  useEffect(() => {
    if (!query) return;
    const k = cacheKey(key);
    const fn = (data) => set({ key, data });
    if (!listeners.has(k)) listeners.set(k, new Set());
    listeners.get(k).add(fn);
    run(false);
    return () => listeners.get(k)?.delete(fn);
  }, [key]);
  const data = state.key === key && state.data !== undefined ? state.data : key ? peek(key)?.value : undefined;
  const error = state.key === key ? state.error : undefined;
  return { key, data, error, at: query ? fetchedAt(query) : undefined, loading: data === undefined && !error, refresh: () => run(true) };
}
