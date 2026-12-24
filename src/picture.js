// Draws the whole weekly timetable as one PNG: as a week grid with the free time
// showing, 9:16 or 16:9, or as a tall list of cards.
import { clock, lanes } from './domain.js';
import { dayName, dayShort, fmtDate, fmtSpan, t } from './i18n.js';

const W = 1080;
const PAD = 56;
const SANS = '"TSU Go", "Noto Sans Georgian", sans-serif';
const SERIF = '"TSU Serif", "Noto Serif Georgian", serif';
const font = (size, family = SANS, weight = 400) => `${weight} ${size}px ${family}`;

// The page's own colours, so the picture follows the chosen colour and the light or dark theme.
function palette() {
  const probe = document.createElement('i');
  probe.className = 'hue';
  probe.style.cssText = 'position:absolute;visibility:hidden;transition:none!important'; // minimal motion fades colours, and a fade would be read half-way
  document.body.append(probe);
  const get = (value, hue) => {
    if (hue != null) probe.style.setProperty('--h', hue);
    probe.style.color = value;
    return getComputedStyle(probe).color;
  };
  const deep = 'oklch(0.42 calc(0.125 * var(--tc)) var(--td))';
  const out = { top: get('var(--deep)'), low: get(deep), ground: get('var(--ground)'), ink: get('var(--ink)'), soft: get('var(--soft)'), line: get('var(--line)'), paper: get('var(--paper)') };
  out.card = (hue) => [get('var(--c)', hue), get('var(--c-deep)', hue)];
  return { ...out, done: () => probe.remove() };
}

function wrap(g, text, width) {
  const lines = [];
  for (const word of text.split(' ')) {
    const last = lines.length - 1;
    if (last >= 0 && g.measureText(`${lines[last]} ${word}`).width <= width) lines[last] += ' ' + word;
    else lines.push(word);
  }
  return lines;
}

const fonts = () => {
  const sample = 'აA1';
  return Promise.all([font(40), font(40, SANS, 600), font(40, SERIF)].map((f) => document.fonts.load(f, sample).catch(() => {})));
};
const finish = (canvas) => new Promise((ok, fail) => canvas.toBlob((blob) => (blob ? ok(blob) : fail(new Error('no picture'))), 'image/png'));

// The coloured band behind the title, with a curved lower edge.
function band(g, colours, w, h, bottom) {
  g.textBaseline = 'top';
  g.fillStyle = colours.ground;
  g.fillRect(0, 0, w, h);
  const sky = g.createLinearGradient(0, 0, 0, bottom);
  sky.addColorStop(0, colours.top);
  sky.addColorStop(1, colours.low);
  g.fillStyle = sky;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(w, 0);
  g.lineTo(w, bottom * 0.88);
  g.bezierCurveTo(w * 0.7, bottom * 1.08, w * 0.35, bottom * 0.75, 0, bottom);
  g.fill();
  g.fillStyle = '#fff';
}
const dates = (term) => `${fmtDate(term.start)} – ${fmtDate(term.end)}`;

/* Week grid */

// Both shapes are exact, so the picture fills the screen it is meant for.
const SHAPES = {
  tall: { w: 1440, h: 2560, band: 208, title: 84, date: 38, name: 38 },
  wide: { w: 2560, h: 1440, band: 152, title: 68, date: 36, name: 42 },
};
const HOURS = 124; // room for the hour labels
const EDGE = 28;
const FREE = 30; // minutes; shorter breaks are left unlabelled

// Wraps text, in a smaller size if one of its words is wider than the column.
function fit(g, text, width, size, weight) {
  const widest = () => Math.max(0, ...text.split(' ').map((x) => g.measureText(x).width));
  for (g.font = font(size, SANS, weight); size > 14 && widest() > width; g.font = font(size, SANS, weight)) size -= 1;
  return { lines: text ? wrap(g, text, width) : [], font: g.font, step: Math.round(size * 1.2) };
}
const tall = (x) => x.lines.length * x.step;

// Fits a class into its block. Time, name and room always show, the type only if there is space.
function blockText(g, s, place, width, height, big) {
  const time = `${clock(s.start)}\u00a0–\u00a0${clock(s.end)}`;
  // In a wide column the time and the room share a line.
  g.font = font(30);
  const joined = g.measureText(`${time}, ${place}`).width <= width;
  const small = Math.min(30, Math.floor(height / (joined ? 2.6 : 3.9)));
  const first = fit(g, joined ? `${time}, ${place}` : time, width, small, 400);
  const room = joined ? null : fit(g, place, width, small, 600);
  const type = fit(g, [s.date && fmtDate(new Date(s.date + 'T00:00')), s.type].filter(Boolean).join(', '), width, small, 400);
  const free = height - tall(first) - 4 - (room ? tall(room) + 4 : 0);
  const least = Math.min(24, small);
  const largest = (space) => {
    for (let size = big; size >= least; size--) {
      const name = fit(g, s.name, width, size, 600);
      if (tall(name) <= space) return name;
    }
  };
  const withType = largest(free - tall(type) - 4);
  const name = withType ?? largest(free) ?? fit(g, s.name, width, least, 600);
  const most = Math.max(1, Math.floor(free / name.step));
  if (name.lines.length > most) {
    let last = name.lines[most - 1];
    g.font = name.font;
    while (last && g.measureText(last + '…').width > width) last = last.slice(0, -1);
    name.lines = [...name.lines.slice(0, most - 1), last.replace(/[\s.,]+$/, '') + '…'];
  }
  return [first, name, room, withType && type].filter(Boolean);
}

// days: from weekPlan. where(slot) and hue(slot) come from the page.
export async function weekPicture({ days, term, where, hue, shape = 'tall' }) {
  await fonts();
  const all = days.flatMap((d) => d.items);
  const size = SHAPES[shape];
  const from = Math.min(18 * 60, Math.floor(Math.min(...all.map((s) => s.start)) / 60) * 60);
  const to = Math.max(from + 6 * 60, Math.ceil(Math.max(...all.map((s) => s.end)) / 60) * 60); // a short week isn't stretched to fill the picture
  const top = size.band + 96;
  const hour = (size.h - top - 40) / ((to - from) / 60);
  const y = (m) => top + ((m - from) / 60) * hour;
  const canvas = document.createElement('canvas');
  canvas.width = size.w;
  canvas.height = size.h;
  const g = canvas.getContext('2d');
  const colours = palette();
  band(g, colours, size.w, size.h, size.band);
  const middle = size.band * 0.42;
  g.textBaseline = 'middle';
  g.font = font(size.title, SERIF);
  g.fillText(t('schedule'), PAD, middle);
  if (term) {
    g.textAlign = 'right';
    g.font = font(size.date);
    g.fillText(dates(term), size.w - PAD, middle);
  }
  g.textBaseline = 'top';
  // On the tall picture a day without classes gives half its width to the others.
  const share = days.map((d) => (shape === 'tall' && !d.items.length ? 0.5 : 1));
  const unit = (size.w - HOURS - EDGE) / share.reduce((a, b) => a + b, 0);
  let next = HOURS;

  for (let m = from; m <= to; m += 60) {
    g.fillStyle = colours.line;
    g.fillRect(HOURS, y(m) - 1, size.w - HOURS - EDGE, 2);
    g.fillStyle = colours.soft;
    g.font = font(30);
    g.textAlign = 'right';
    g.fillText(clock(m), HOURS - 16, y(m) - 16);
  }
  days.forEach((d, i) => {
    const x = next;
    const col = unit * share[i];
    next += col;
    g.textAlign = 'center';
    g.fillStyle = colours.ink;
    g.font = font(42, SERIF);
    const full = dayName(d.n);
    g.fillText(g.measureText(full).width < col - 12 ? full : dayShort(d.n), x + col / 2, top - 68);
    g.fillStyle = colours.line;
    if (i) g.fillRect(x - 1, top, 2, y(to) - top);

    // Free time between two classes, with how long it lasts.
    let end = null;
    for (const s of d.items) {
      if (end != null && s.start - end >= FREE) {
        const [a, b] = [y(end) + 6, y(s.start) - 6];
        g.fillStyle = colours.paper;
        g.strokeStyle = colours.soft;
        g.lineWidth = 2;
        g.setLineDash([8, 8]);
        g.beginPath();
        g.roundRect(x + 10, a, col - 20, b - a, 20);
        g.fill();
        g.stroke();
        g.setLineDash([]);
        g.fillStyle = colours.soft;
        g.font = font(28);
        const label = [t('free'), fmtSpan(s.start - end)];
        const rows = b - a < 84 ? [label.join(', ')] : label;
        rows.forEach((row, n) => g.fillText(row, x + col / 2, (a + b) / 2 - 15 + (n - (rows.length - 1) / 2) * 38));
      }
      end = Math.max(end ?? 0, s.end);
    }
    g.textAlign = 'left';
    for (const s of lanes(d.items)) {
      const w = (col - 12) / s.lanes;
      const left = x + 6 + s.lane * w;
      const [a, h] = [y(s.start) + 2, y(s.end) - y(s.start) - 4];
      const [light, dark] = colours.card(hue(s));
      const fill = g.createLinearGradient(left, a, left + w, a + h);
      fill.addColorStop(0, light);
      fill.addColorStop(1, dark);
      g.save();
      g.fillStyle = fill;
      g.beginPath();
      g.roundRect(left, a, w - (s.lanes > 1 ? 4 : 0), h, 20);
      g.fill();
      g.clip();
      g.fillStyle = '#fff';
      const inset = Math.min(12, h / 12);
      let line = a + inset;
      for (const part of blockText(g, s, where(s), w - 28, h - inset * 2, size.name)) {
        g.font = part.font;
        for (const row of part.lines) g.fillText(row, left + 14, line), (line += part.step);
        line += 4;
      }
      g.restore();
    }
  });
  colours.done();
  return finish(canvas);
}

/* Cards, one day under another */

export async function cardsPicture({ days, term, where, hue }) {
  await fonts();
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  const colours = palette();
  const TEXT = PAD + 212;
  const width = W - TEXT - PAD - 32;

  // Lay everything out first: the height depends on how the names wrap.
  let y = 344;
  const plan = days.map((d) => {
    const top = y;
    y += d.items.length ? 84 : 68;
    const cards = d.items.map((s) => {
      g.font = font(42, SANS, 600);
      const name = wrap(g, s.name, width);
      g.font = font(34);
      const kind = [s.date && fmtDate(new Date(s.date + 'T00:00')), s.type].filter(Boolean).join(', ');
      const whole = [kind, where(s)].filter(Boolean).join(', ');
      // Too long for one line: the place gets its own, so a room number never stands alone.
      const note = g.measureText(whole).width <= width ? [whole] : [kind, where(s)].filter(Boolean).flatMap((x) => wrap(g, x, width));
      const card = { s, name, note, y };
      card.h = Math.max(136, 56 + name.length * 50 + card.note.length * 44);
      y += card.h + 16;
      return card;
    });
    y += 32;
    return { d, top, cards };
  });
  canvas.width = W;
  canvas.height = y + 24;
  band(g, colours, W, canvas.height, 288);
  g.font = font(88, SERIF);
  g.fillText(t('schedule'), PAD, 56);
  if (term) {
    g.font = font(36);
    g.fillText(dates(term), PAD, 168);
  }

  for (const { d, top, cards } of plan) {
    g.fillStyle = colours.ink;
    g.font = font(48, SERIF);
    g.fillText(dayName(d.n), PAD, top);
    if (!cards.length) {
      const at = PAD + g.measureText(dayName(d.n)).width + 24;
      g.fillStyle = colours.soft;
      g.font = font(34);
      g.fillText(t('noClassesDay'), at, top + 11);
    }
    for (const c of cards) {
      const [light, dark] = colours.card(hue(c.s));
      const fill = g.createLinearGradient(PAD, c.y, W - PAD, c.y + c.h);
      fill.addColorStop(0, light);
      fill.addColorStop(1, dark);
      g.fillStyle = fill;
      g.beginPath();
      g.roundRect(PAD, c.y, W - PAD * 2, c.h, 28);
      g.fill();
      g.fillStyle = '#fff';
      g.font = font(48, SERIF);
      g.fillText(clock(c.s.start), PAD + 32, c.y + 28);
      g.font = font(34);
      g.fillText(clock(c.s.end), PAD + 32, c.y + 84);
      let line = c.y + 28;
      g.font = font(42, SANS, 600);
      for (const text of c.name) g.fillText(text, TEXT, line), (line += 50);
      g.font = font(34);
      for (const text of c.note) g.fillText(text, TEXT, line + 4), (line += 44);
    }
  }
  colours.done();
  return finish(canvas);
}
