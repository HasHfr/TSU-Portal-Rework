// Compares a portal answer with the shape we rely on. No browser needed.
//
// A shape is a type name, [shape] for a list of rows, or { field: shape }.
// "?" after a type name allows null. The field itself must still be there: the
// portal sends every field, empty or not, so a missing one was renamed or removed.
const TYPES = {
  id: (v) => Number.isFinite(v) || (typeof v === 'string' && v !== ''),
  number: Number.isFinite,
  text: (v) => typeof v === 'string',
  flag: (v) => typeof v === 'boolean',
  list: Array.isArray,
  object: (v) => typeof v === 'object' && v !== null && !Array.isArray(v),
  date: (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v)),
  time: (v) => typeof v === 'string' && /^([01]?\d|2[0-4]):[0-5]\d/.test(v),
  weekday: (v) => Number.isInteger(v) && v >= 1 && v <= 7,
};
const typeOf = (v) => (v === undefined ? 'nothing' : v === null ? 'null' : Array.isArray(v) ? 'a list' : typeof v);

// Says what is wrong, or returns null. Names fields and types only, never values,
// because the text goes to the console and values can be personal.
export function mismatch(value, shape, at = 'answer') {
  if (typeof shape === 'string') {
    const type = shape.replace('?', '');
    if ((value === null && shape !== type) || TYPES[type](value)) return null;
    return `${at}: expected ${type}, got ${typeOf(value)}`;
  }
  if (Array.isArray(shape)) {
    if (!Array.isArray(value)) return `${at}: expected list, got ${typeOf(value)}`;
    for (let i = 0; i < value.length; i++) {
      const bad = mismatch(value[i], shape[0], `${at}[${i}]`);
      if (bad) return bad;
    }
    return null;
  }
  if (!TYPES.object(value)) return `${at}: expected object, got ${typeOf(value)}`;
  for (const key in shape) {
    const bad = mismatch(value[key], shape[key], `${at}.${key}`);
    if (bad) return bad;
  }
  return null;
}
