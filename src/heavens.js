// Where the sun and moon are over Tbilisi. No DOM.
const RAD = Math.PI / 180;
const LAT = 41.71 * RAD;
const LON = 44.78;
const sin = (d) => Math.sin(d * RAD);
const cos = (d) => Math.cos(d * RAD);
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;

// Low-precision solar position (good to about a hundredth of a degree).
export function sun(date) {
  const d = date.getTime() / 864e5 - 10957.5;
  const g = 357.529 + 0.98560028 * d;
  const l = 280.459 + 0.98564736 * d + 1.915 * sin(g) + 0.02 * sin(2 * g);
  const tilt = 23.439;
  const ra = Math.atan2(cos(tilt) * sin(l), cos(l)) / RAD;
  const dec = Math.asin(sin(tilt) * sin(l));
  const hour = wrap((18.697374558 + 24.06570982441908 * d) * 15 + LON - ra);
  const altitude = Math.asin(Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * cos(hour)) / RAD;
  // Half the daylight arc, in degrees of hour angle.
  const half = Math.acos((sin(-0.833) - Math.sin(LAT) * Math.sin(dec)) / (Math.cos(LAT) * Math.cos(dec))) / RAD;
  const up = Math.abs(hour) < half;
  return {
    altitude,
    up,
    rising: hour < 0,
    // 0 at rise, 1 at set: of the sun by day, of the night otherwise.
    along: up ? (hour + half) / (2 * half) : ((hour > 0 ? hour : hour + 360) - half) / (360 - 2 * half),
  };
}

// 0 new, 0.5 full, 1 new again.
export const moonPhase = (date) => {
  const p = ((date.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 864e5 / 29.530588853) % 1;
  return p < 0 ? p + 1 : p;
};

export const season = (date) => ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'][date.getMonth()];
