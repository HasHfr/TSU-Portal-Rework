# TSU Portal Rework

A full redesign of the TSU student portal (uni.tsu.ge), shipped as one Violentmonkey userscript.

## Install

Step-by-step guide with pictures, in Georgian and English: https://hashfr.github.io/TSU-Portal-Rework/

In short:

1. Install [Violentmonkey](https://violentmonkey.github.io/).
2. In Chrome and Edge, open the extension's details and turn on Allow User Scripts.
3. Open [tsu-portal.user.js](https://raw.githubusercontent.com/HasHfr/TSU-Portal-Rework/main/dist/tsu-portal.user.js). Violentmonkey shows its install page. Press Install.
4. Open https://uni.tsu.ge.

## Update

Violentmonkey looks for a new version by itself and installs it. To check right away, open the Violentmonkey dashboard and press the update button on TSU Portal Rework. Reload the portal afterwards.

Versions before 2.6.0, and copies installed from `npm start`, may not know this address. Install once from the link above, over the old copy. Your tasks, targets, colour and alert settings stay, as long as you don't remove the script first.

## How it works

- At `document-start` the script stops the old Angular app and draws its own pages from the same `/api` calls.
- The sign-in form is still the portal's own, only restyled. The script never handles passwords.
- Anything that changes data on the server (choosing courses, sending mail, editing the profile) opens in the classic portal. A button there brings you back.
- Tasks, target grades, the copy of what you last saw, alert settings, archived notices and the look are stored in Violentmonkey, on this computer only.
- Portal data is cached in the browser and cleared on sign-out or when the session expires. Profile details and message text are never written to disk.

## Work on it

| Command | What it does |
|---|---|
| `npm install` | Gets the build tools |
| `npm run build` | Writes `dist/tsu-portal.user.js` |
| `npm test` | Builds, then runs logic and browser tests against an imitation portal with invented data |
| `npm run site` | Redraws the portal pictures on the install page, with invented data |
| `npm run preview -- <folder>` | Saves a screenshot of every page |

`npm start` offers the local build at http://127.0.0.1:8791/tsu-portal.user.js for trying it out before a release.

To release, raise `version` in `package.json`, describe the changes in `src/news.js` in both languages, run `npm test`, and push `main` with the new `dist/tsu-portal.user.js`. Violentmonkey only updates when the version is higher. GitHub can take about five minutes to serve the new file. The API is documented in `docs/portal-map.md`.

| File | Contents |
|---|---|
| `docs/index.html`, `docs/install/` | The install page, served by GitHub Pages from `docs/` |
| `src/boot.js` | Taking over the page, sign-in styling, classic mode |
| `src/queries.js` | Every portal call and how its data is cleaned up |
| `src/shape.js` | Checks that a portal answer has the fields and types the pages rely on. No browser needed |
| `src/domain.js` | Scores, timetable, holidays, exam season, calendar export |
| `src/changes.js` | Compares portal data with a saved copy, and decides which reminders are due. No browser needed |
| `src/picture.js` | Draws the weekly timetable as a PNG for a phone |
| `src/describe.js` | Puts changes and reminders into words |
| `src/watch.js`, `src/alerts.jsx` | The saved copies, the background check and the alert switches |
| `src/pages/` | One file per page |
| `src/welcome.jsx`, `src/guide.jsx` | The welcome screen; the tour, update message, thank-you letter and version status |
| `src/news.js`, `src/version.js` | What each version changed, and which version is newest |
| `src/settings.jsx` | Colour, language, theme and animation controls |
| `src/pages/forecast.jsx`, `src/viewer.jsx` | The GPA forecast; files opened on top of the page |
| `src/look.js` | The chosen colour and animation level, and every shade made from them |
| `src/archive.jsx` | What counts as outdated, and the folds it goes into |
| `src/sky.jsx`, `src/heavens.js` | The header scene: Tbilisi's sun, moon and season in the chosen colour |
| `src/motion.jsx`, `src/router.jsx` | Page transitions, counting numbers, sliding switches |
| `src/i18n.js` | All text, Georgian and English |

Colour and animation are set in the menu under the photo and saved in Violentmonkey. Animation starts as minimal when the system asks for reduced motion, and the scene pauses when it is off screen.

### Welcome, tour and updates

- A new student first chooses language, theme, colour, animation and alerts, then can take a tour with seven stops. Leaving halfway comes back to the same step.
- After an update, a message lists what changed in every version since the last one seen. It shows once.
- The bottom of the menu has the version, the tour, the list of changes and the thank-you letter.
- Opening the menu asks GitHub for the newest version number, at most once an hour. The request has no cookies, referrer or student data, but GitHub sees the IP address, as with any request.

### Timetable picture

Schedule, "Save as picture" downloads a PNG with every class of the regular week. "Week grid" puts the days side by side against the hours and labels free time of 30 minutes or more; it comes as 9:16 (1440 by 2560) or 16:9 (2560 by 1440). "Cards" lists the days one under another in larger text. It uses the chosen colour and theme, is drawn in the browser, and has no student name on it. Exams and holidays are not included.

### What changed and alerts

- Today lists new marks, exam changes, class changes and new materials since you last pressed "Mark as seen". The first run only saves a copy. Opening a course marks its scores as seen.
- A class or exam counts as removed only when two checks in a row, at least two minutes apart, don't find it. The portal sometimes returns nothing when it fails.
- Alerts are off until you turn them on in the menu. They use the browser's own notifications, so the browser asks for permission once.
- While any portal tab is open, one tab checks about every 10 minutes. It holds a browser lock (Web Locks), and when it closes another tab takes over. What was alerted is saved before the alert is shown, so an alert can't repeat.
- For mail only the unread count is read. If you read one message and another arrives between two checks, the count stays the same and there is no alert.
- Class reminders come 15 minutes before the start. Exam reminders come the day before, from 09:00, or later if no tab was open then.

### Unexpected portal data

Every read in `src/queries.js` states the shape it relies on. If the portal changes a field, sends another type or sends no list where one belongs, the page says so and links to the matching classic page, and nothing from that answer is shown, saved or alerted. Data saved earlier stays visible with a note. An empty list or an empty field is still a normal answer. The browser console names the field that didn't fit, never its value.

### GPA forecast

Scores shows the GPA this semester is heading for, using the portal's own grade scale. The pace assumes you earn the same share of the remaining points as of those already graded. For the GPA you want, it tries every combination of grades and shows the one that needs the fewest points above that pace. It is an estimate: it doesn't know about retakes or the 21 points needed to sit a final. "All semesters" adds the courses you have already passed.

### Files

The portal sends every file as a download. The script fetches it, checks the first bytes, and shows PDFs and pictures in the browser's own viewer. Other files, such as Word, get a download button. Nothing is sent anywhere else.

### Exam season

Schedule, Exams lists every current course by exam date. "Prepare first" is the course with the most points still needed for the days left (`points / (days + 3)`). Courses you still have to pass come before targets, and courses whose final can't be sat or can't lead to a pass are skipped. The countdown on Today starts three weeks before the finals date the portal gives.

News older than 30 days, past exams, closed services and settled bills move into archive folds. This only changes what this script shows, never the portal.

Fonts: FiraGO and Noto Serif Georgian, both under the SIL Open Font License.
