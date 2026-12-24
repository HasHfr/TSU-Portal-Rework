// npm run site: redraws the portal pictures on the install page (docs/index.html).
// Everything in them is invented: the student, the courses, the marks and the timetable.
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { launch, open } from './harness.mjs';
import { api } from './fixtures.mjs';

const out = new URL('../docs/install/', import.meta.url);
await mkdir(out, { recursive: true });
for (const f of ['firago-400', 'firago-600', 'serif-georgian', 'serif-latin']) await copyFile(new URL(`../src/fonts/${f}.woff2`, import.meta.url), new URL(f + '.woff2', out));

// The imitation portal answers partly in Georgian, so the English pictures get their own words.
const english = { 'ლაბორატორიული': 'Lab', 'პრაქტიკული': 'Practice', 'ლექცია': 'Lecture', 'სამუშაო ჯგუფი': 'Study group', 'I კორპუსი': 'Building I', '2 სართული': 'Floor 2', 'სავალდებულო': 'Required', 'არჩევითი': 'Elective',
  'გეოგრაფიის საწყისები': 'Geography Basics', 'ბიოლოგიის საფუძვლები': 'Biology Basics', 'ზოგადი ქიმია': 'General Chemistry', 'სტატისტიკა': 'Statistics', 'ფილოსოფიის შესავალი': 'Introduction to Philosophy', 'ევროპის თანამედროვე ისტორია. წყაროები და მეთოდები': 'Modern History of Europe' };
const say = (v) => (typeof v === 'string' ? (english[v] ?? v) : Array.isArray(v) ? v.map(say) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, say(x)])) : v);
const translated = Object.fromEntries(Object.entries(api).map(([k, fn]) => [k, (b) => say(fn(b))]));

const browser = await launch();
const jobs = [];
for (const lang of [1, 2])
  for (const [name, path, more] of [['today', '/'], ['week', '/schedule'], ['scores', '/card'], ['welcome', '/', { fresh: true, settings: { intro: { step: 1 } } }]]) jobs.push([`${name}-${lang === 1 ? 'ka' : 'en'}`, path, { lang, width: 1200, height: 750, settings: { colour: 'blue' }, ...more, ...(lang === 2 && { override: translated }) }]);
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let job; (job = jobs.shift()); ) {
      const [name, path, opts] = job;
      const { page, context } = await open(browser, path, opts);
      await page.waitForSelector(name.startsWith('welcome') ? '.welcome' : '.course, .week .block, .covers');
      await page.waitForTimeout(800);
      await page.clock.runFor(1500);
      await page.waitForTimeout(800);
      const png = (await page.screenshot({ scale: 'css' })).toString('base64');
      const webp = await page.evaluate(async (src) => {
        const img = Object.assign(new Image(), { src: 'data:image/png;base64,' + src });
        await img.decode();
        const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
        c.getContext('2d').drawImage(img, 0, 0);
        return c.toDataURL('image/webp', 0.86).split(',')[1];
      }, png);
      await writeFile(new URL(name + '.webp', out), Buffer.from(webp, 'base64'));
      await context.close();
    }
  }),
);
await browser.close();
