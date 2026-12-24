// The student's own look: colour and amount of motion. Saved with the other settings.
import { useEffect, useState } from 'preact/hooks';
import { currentUser, read, write } from './store.js';

export const COLOURS = {
  blue: '#1f6fd6',
  teal: '#0d8a8a',
  green: '#2f8a3e',
  orange: '#e07016',
  red: '#cf3030',
  pink: '#d13a86',
  violet: '#7a4fd0',
  graphite: '#6b6f76',
};
// The portal's own colour for each faculty.
const FACULTY = { 11: '#5d9029', 12: '#feaf1b', 13: '#f37a21', 14: '#5c8989', 15: '#c72e31', 16: '#4d8fff', 17: '#3a5795' };
export const facultyColour = () => FACULTY[currentUser()?.student?.facultyId] ?? '#0066b1';

const HEX = /^#[0-9a-f]{6}$/i;
export const hexOf = (id) => COLOURS[id] ?? (HEX.test(id) ? id : facultyColour());

// Hue in degrees and strength from 0 to 1. Lightness is ours, so text stays readable on any choice.
export function tone(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const hue = Math.round((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  // Dark yellow turns to mud and dark lime to olive, so their shades lean to orange and green.
  return { hue, deep: hue > 62 && hue < 112 ? 58 : hue >= 112 && hue < 146 ? 146 : hue, strength: Math.min(1, Math.round(Math.hypot(x, y) * 1000) / 110) };
}

// Course colours that sit well with the chosen one, nearest first. Olive and brown are left out.
const SAFE = [146, 172, 200, 228, 255, 282, 310, 340, 12, 38];
const apart = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
export const courseHues = (hue) => [...SAFE].sort((a, b) => apart(a, hue) - apart(b, hue) || a - b);

const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const look = { colour: 'faculty', motion: 'lively', hue: 255 };
const subs = new Set();

export function applyLook() {
  look.colour = read('colour', 'faculty');
  // An explicit choice wins over the system setting.
  look.motion = read('motion', null) ?? (calm.matches ? 'minimal' : 'lively');
  const { hue, deep, strength } = tone(hexOf(look.colour));
  look.hue = hue;
  const root = document.documentElement;
  root.style.setProperty('--th', hue);
  root.style.setProperty('--td', deep);
  root.style.setProperty('--tc', strength);
  root.dataset.motion = look.motion;
  subs.forEach((fn) => fn());
}
calm.addEventListener('change', applyLook);

export function setLook(key, value) {
  write(key, value);
  applyLook();
}

export function useLook() {
  const [, bump] = useState(0);
  useEffect(() => {
    const fn = () => bump((n) => n + 1);
    subs.add(fn);
    return () => subs.delete(fn);
  }, []);
  return look;
}
