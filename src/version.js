// The installed version, and the newest one on GitHub. The request carries nothing
// about the student: no cookies, no referrer. It is made only while the menu is open.
import { compare } from './news.js';
import { read, write } from './store.js';

export const VERSION = __VERSION__;
export const HOME = 'https://github.com/HasHfr/TSU-Portal-Rework';
const RAW = 'https://raw.githubusercontent.com/HasHfr/TSU-Portal-Rework/main/';
export const INSTALL = RAW + 'dist/tsu-portal.user.js';
const HOUR = 3600e3;

export async function newest(again) {
  const saved = read('newest', null);
  const age = Date.now() - saved?.at;
  if (!again && age >= 0 && age < HOUR) return saved.version;
  const res = await fetch(RAW + 'package.json', { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
  const { version } = await res.json();
  if (!res.ok || !/^\d+\.\d+\.\d+$/.test(version)) throw new Error('version');
  write('newest', { version, at: Date.now() });
  return version;
}
export const isNewer = (v) => compare(v, VERSION) > 0;
