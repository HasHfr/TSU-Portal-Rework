// What each version changed, newest first, as [Georgian, English]. Shown once after
// an update. Every release needs an entry here; a test checks it.
export const NEWS = [
  ['2.8.0', [
    ['GPA პროგნოზი ქულების გვერდზე: სად მიდიხარ და რომელ საგნებში გჭირდება მეტი', 'A GPA forecast on the Scores page: where you are heading and which courses need more'],
    ['PDF ფაილები, მაგალითად სილაბუსი, პორტალშივე იხსნება', 'PDF files, such as a syllabus, open inside the portal'],
  ]],
  ['2.7.0', [
    ['ახალი მისასალმებელი გვერდი: ენა, თემა, ფერი და შეტყობინებები ერთ ადგილას', 'A welcome screen for choosing language, theme, colour and alerts'],
    ['მოკლე ტური ახალ პორტალში. ნებისმიერ დროს შეგიძლია მენიუდან გაუშვა', 'A short tour of the portal, which you can start from the menu any time'],
    ['მენიუში ჩანს ვერსია და არის თუ არა ახალი', 'The menu shows your version and whether a newer one is out'],
    ['ყოველი განახლების შემდეგ ნახავ, რა შეიცვალა', 'After each update you see what changed'],
  ]],
  ['2.6.0', [
    ['პორტალი თავისით ახლდება GitHub-იდან', 'The portal updates itself from GitHub'],
  ]],
  ['2.5.0', [
    ['თუ პორტალი მოულოდნელ მონაცემებს დააბრუნებს, ცარიელი ან მცდარი ინფორმაციის ნაცვლად ახსნას ნახავ', 'If the portal sends unexpected data, you get an explanation instead of empty or wrong information'],
  ]],
  ['2.4.0', [
    ['კვირის ცხრილის შენახვა სურათად, ტელეფონისთვის ან ეკრანისთვის', 'Save your week as a picture, sized for a phone or a wide screen'],
  ]],
];

export function compare(a, b) {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

// What to open when the portal loads. `intro` is what was saved, `known` says
// whether this student used a version from before the welcome screen.
export function due(intro, known, version) {
  if (intro?.seen) return compare(version, intro.seen) > 0 ? 'news' : null;
  return known && !intro ? 'news' : 'welcome';
}

// Everything since the version last seen. Without one, only the newest entry.
export const newsSince = (seen, news = NEWS) => (seen ? news.filter(([v]) => compare(v, seen) > 0) : news.slice(0, 1));
