// The scene behind every page title, drawn in the student's colour. The sun, moon
// and season are Tbilisi's own. It stays mounted between pages.
import { useEffect, useRef } from 'preact/hooks';
import { moonPhase, season, sun } from './heavens.js';
import { useLook } from './look.js';
import { useNow } from './ui.jsx';

const range = (n) => Array.from({ length: n }, (_, i) => i);
// Repeatable scatter, so the sky looks the same on every render.
const scatter = (i, k) => ((Math.sin(i * 127.1 + k * 311.7) * 43758.5453) % 1 + 1) % 1;

const STARS = range(46).map((i) => ({ x: scatter(i, 1) * 100, y: scatter(i, 2) * 70, r: 1 + scatter(i, 3) * 1.4, d: scatter(i, 4) * 6 }));
const FLAKES = range(22).map((i) => ({ x: scatter(i, 5) * 100, s: 3 + scatter(i, 6) * 4, t: 11 + scatter(i, 7) * 12, d: scatter(i, 8) * 22, w: 14 + scatter(i, 9) * 36 }));
// Hills repeat every 1440 units, so sliding by half their width never shows a seam.
const HILLS = [
  'M0 70q180-62 360 0t360 0 360 0 360 0 360 0 360 0 360 0 360 0V160H0Z',
  'M0 96q240-58 480 0t480 0 480 0 480 0 480 0 480 0V160H0Z',
  'M0 122q360-46 720 0t720 0 720 0 720 0V160H0Z',
];

function Moon({ phase }) {
  // The lit limb is a half circle, the terminator an ellipse.
  const k = Math.cos(phase * 2 * Math.PI);
  const wax = phase < 0.5;
  const d = `M0-20A20 20 0 0 ${wax ? 1 : 0} 0 20A${Math.abs(k) * 20} 20 0 0 ${k > 0 === wax ? 0 : 1} 0-20Z`;
  return (
    <svg viewBox="-24 -24 48 48">
      <circle r="20" fill="#fff" opacity="0.1" />
      <path d={d} fill="#f4efdc" />
    </svg>
  );
}

const Cloud = ({ n }) => (
  <svg class={'cloud c' + n} viewBox="0 0 200 60" aria-hidden="true">
    <path d="M20 56a18 18 0 0 1 4-35 26 26 0 0 1 48-7 20 20 0 0 1 32 6 24 24 0 0 1 42 6 15 15 0 0 1 32 14 9 9 0 0 1-2 16Z" />
  </svg>
);

export function Sky() {
  const now = useNow(60000);
  const lively = useLook().motion === 'lively';
  const ref = useRef();
  const s = sun(now);
  const night = Math.min(1, Math.max(0, (2 - s.altitude) / 11));
  const time = season(now);
  const style = {
    '--night': night,
    '--x': s.along * 100 + '%',
    '--y': (1 - Math.sin(Math.PI * s.along)) * 100 + '%',
  };
  // Nothing moves while the scene is scrolled out of view.
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => ref.current?.classList.toggle('still', !e.isIntersecting));
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  return (
    <div class={'sky ' + time} ref={ref} style={style} aria-hidden="true">
      {night > 0 && (
        <div class="stars">
          {STARS.map((x, i) => (
            <i key={i} style={{ left: x.x + '%', top: x.y + '%', width: x.r + 'px', height: x.r + 'px', animationDelay: -x.d + 's' }} />
          ))}
        </div>
      )}
      <div class="arc">
        <div class={s.up ? 'orb sun' : 'orb moon'}>{!s.up && <Moon phase={moonPhase(now)} />}</div>
      </div>
      {lively && [1, 2, 3].map((n) => <Cloud key={n} n={n} />)}
      <div class="scrim" />
      {HILLS.map((d, i) => (
        <svg key={i} class={'hill h' + i} viewBox="0 0 2880 160" preserveAspectRatio="none">
          <path d={d} />
        </svg>
      ))}
      {lively && time !== 'summer' && (
        <div class="fall">
          {FLAKES.slice(0, time === 'winter' ? 22 : 10).map((x, i) => (
            <i key={i} style={{ left: x.x + '%', '--s': x.s + 'px', '--t': x.t + 's', '--d': -x.d + 's', '--w': x.w + 'px' }} />
          ))}
        </div>
      )}
    </div>
  );
}
